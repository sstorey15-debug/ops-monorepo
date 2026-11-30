import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importSnapshot, openStore, purgePrivateEvidence, readCallForEvaluation } from "./store.mjs";
import { reportFromStore } from "./report.mjs";
import { reportingPeriods } from "./periods.mjs";
import { qaReport } from "./qa-report.mjs";
import { interpretReport } from "../agents/analytics.mjs";
import { evaluateCall, pilotRubric, summarizeQuality } from "./qa.mjs";
import { assignProspect, summarizeExperiment } from "./experiments.mjs";
import { THRESHOLD_KEYS } from "../../agent-team-kit/skills/voice-call-staging/scripts/check-call-batch.mjs";
import { compileCloserDrafts, createScriptDrafts, sharedSources } from "../agents/closers.mjs";

const start = Date.parse("2026-11-29T16:00:00Z");
const period = {from: start, to: start + 60_000, asOf: start + 120_000};
const config = { approvedVersions: { "agent_fixture:1": "script-A-1" }, checkoutReferences: { fixture_ref: "call_paid" }, retainTranscripts: true };
const evidence = "I am an AI assistant.";
const call = (id, disposition, live, cost = 5) => ({
  call: { call_id: id, call_type: "phone_call", direction: "outbound", agent_id: "agent_fixture", agent_version: 1,
    start_timestamp: start, end_timestamp: start + 10_000, call_cost: {combined_cost: cost}, transcript: evidence,
    from_number: "+15125550101" },
  review: { disposition, liveInsuranceAgent: live, objections: live ? ["NO_TIME", "NO_TIME"] : [] },
});
const sale = (id, ref, { status = "succeeded", refunded = 0 } = {}) => ({
  charge: { id, object: "charge", livemode: false, currency: "usd", status, paid: status === "succeeded",
    captured: status === "succeeded", amount_captured: status === "succeeded" ? 4000 : 0, amount_refunded: refunded,
    balance_transaction: {currency: "usd", fee: 150}, created: start / 1000 + 3, payment_intent: `pi_${id}` },
  checkout: { object: "checkout.session", mode: "payment", payment_intent: `pi_${id}`, currency: "usd",
    livemode: false, payment_status: status === "succeeded" ? "paid" : "unpaid", amount_total: 4000,
    client_reference_id: ref, total_details: {amount_discount: 500, amount_tax: 0} },
});
const snapshot = (retell, stripe, observedAt = start + 20_000) => ({source: "synthetic", observedAt, retell, stripe});

test("verified captures, refunds, duplicate imports and separate conversion denominators", () => {
  using db = openStore(":memory:", "synthetic");
  const data = snapshot([call("call_paid", "INTERESTED", true), call("call_live", "INTERESTED", true),
    call("call_voicemail", "VOICEMAIL_NOT_LEFT", false)], [sale("ch_paid", "fixture_ref", {refunded: 500}),
    sale("ch_unattributed", "call_paid"), sale("ch_failed", null, {status: "failed"})]);
  assert.equal(importSnapshot(db, data, config), 6);
  assert.equal(importSnapshot(db, data, config), 0);
  const report = reportFromStore(db, period);
  assert.equal(report.executive.liveConversion, 1 / 2);
  assert.equal(report.executive.overallConversion, 1 / 3);
  assert.equal(report.executive.revenueCents, 3500);
  assert.equal(report.executive.directSubtotalMicros, 33_350_000);
  assert.equal(report.executive.contributionMicros, null);
  assert.equal(report.executive.discountCents, 500);
  assert.deepEqual(report.executive.objections[0], {code: "NO_TIME", frequency: 2, live: 2, sales: 1, liveConversion: 1 / 2});
  assert.equal(report.verifiedPayments, 2);
  assert.equal(report.unattributedSales, 1);
  assert.equal(report.failedPayments, 1);
  assert.equal(readCallForEvaluation(db, "call_paid").from_number, undefined);
});

test("newer refunds replace the old amount and duplicate references remain unattributed", () => {
  using db = openStore(":memory:", "synthetic");
  importSnapshot(db, snapshot([call("call_paid", "INTERESTED", true)], [sale("ch_paid", "fixture_ref")]), config);
  importSnapshot(db, snapshot([], [sale("ch_paid", "fixture_ref", {refunded: 900})], start + 30_000), config);
  assert.equal(importSnapshot(db, snapshot([], [sale("ch_paid", "fixture_ref")]), config), 0);
  assert.equal(reportFromStore(db, period).executive.refundCents, 900);
  importSnapshot(db, snapshot([], [sale("ch_duplicate", "fixture_ref")], start + 40_000), config);
  assert.equal(reportFromStore(db, period).executive.verifiedSales, 0);
  assert.equal(reportFromStore(db, period).unattributedSales, 2);
});

test("conflicts roll the import back and missing live classification or costs remain unavailable", () => {
  using db = openStore(":memory:", "synthetic");
  importSnapshot(db, snapshot([call("call_unknown", "UNKNOWN", null, null)], []), config);
  assert.throws(() => importSnapshot(db, snapshot([
    call("call_new", "VOICEMAIL_NOT_LEFT", false), call("call_unknown", "INTERESTED", true),
  ], []), config), /Conflicting/);
  const report = reportFromStore(db, period);
  assert.equal(report.executive.calls, 1);
  assert.equal(report.executive.liveConversion, null);
  assert.equal(report.executive.acquisitionCostMicros, null);
  assert.equal(report.executive.contributionMicros, null);
  assert.throws(() => importSnapshot(db, {...snapshot([], []), source: "actual"}, config), /source mismatch/);
});

test("QA enforces transcript evidence, independent input, later adjudication and evidence expiry", async () => {
  using db = openStore(":memory:", "synthetic");
  const data = snapshot([call("call_paid", "INTERESTED", true)], []);
  importSnapshot(db, data, config);
  const finding = (grade, quote = evidence) => [{criterion: "opening", grade, evidence: [quote]}];
  const rubric = {version: "qa-fixture-1", criteria: {opening: "compliance"}};
  await assert.rejects(evaluateCall(db, "call_paid", {rubric, primary: () => finding("pass", "invented"), adversarial: () => finding("pass")}), /original transcript/);
  const review = await evaluateCall(db, "call_paid", {
    rubric,
    primary: input => { input.rubric.criteria.opening = "sales"; return finding("pass"); },
    adversarial: input => {
      assert.equal(input.rubric.criteria.opening, "compliance");
      assert.deepEqual(Object.keys(input).sort(), ["agentId", "callId", "rubric", "scriptVersion", "transcript"]);
      return finding("fail");
    },
  });
  assert.equal(review.status, "needs_review");
  assert.deepEqual(review.disagreements, ["opening"]);
  const adjudicated = await evaluateCall(db, "call_paid", {
    rubric, adjudicate: input => {
      assert.equal(input.adversarial[0].grade, "fail");
      return finding("fail");
    },
  });
  assert.equal(adjudicated.status, "evaluated");
  assert.equal(adjudicated.final[0].category, "compliance");
  purgePrivateEvidence(db, start + 1);
  importSnapshot(db, {...data, observedAt: start + 40_000}, config);
  assert.deepEqual(await evaluateCall(db, "call_paid", {}), {callId: "call_paid", status: "missing_transcript"});
  assert.equal(db.prepare("SELECT count(*) AS total FROM evaluations").get().total, 0);
});

test("balanced A/B/C assignments persist, and suppression wins over an existing assignment", () => {
  const directory = mkdtempSync(join(tmpdir(), "bellview-test-"));
  const path = join(directory, "operations.sqlite");
  const experiment = {id: "test-1", closers: ["closer-1", "closer-2", "closer-3"], scripts: ["A1", "B1", "C1"]};
  const fixture = (n) => ({
    contact_id: `prospect-${n}`, phone: `+1512555010${n}`, purpose: "ce-sales", call_type: "marketing",
    timezone: "America/Chicago", scheduled_at: new Date(start).toISOString(),
  });
  const eligibility = {
    ledger: Array.from({length: 9}, (_, n) => ({...fixture(n), source: "fixture", evidence: "fixture",
      consent_type: "written", covers_ai_voice: "yes", captured_at: "2026-11-28T16:00:00Z", purposes: "ce-sales"})),
    dnc: new Set(), dncSynced: new Date(start - 86_400_000), attempts: [],
    config: { now: new Date(start).toISOString(), allowed_purposes: ["ce-sales"], approved_scripts: experiment.scripts,
      written_consent_required_for: ["marketing"],
      provenance: Object.fromEntries(THRESHOLD_KEYS.map(key => [key, {source: "counsel-confirmed", ref: "synthetic"}])) },
  };
  let assignments;
  try {
    {
      using db = openStore(path, "synthetic");
      assignments = Array.from({length: 9}, (_, n) => assignProspect(db, experiment, fixture(n), "pc-AM", eligibility, () => 0));
      assert.equal(new Set(assignments.map(row => `${row.closer}:${row.script}`)).size, 9);
      assert.equal(summarizeExperiment(db, experiment, [], 3).status, "insufficient_data");
      const results = assignments.map(({prospect}) => ({prospect, liveContact: true, verifiedSale: false}));
      assert.equal(summarizeExperiment(db, experiment, results, 3).status, "insufficient_data");
      assert.equal(summarizeExperiment(db, experiment, results, 3).candidateForReview, null);
      assert.throws(() => summarizeExperiment(db, experiment, [...results, results[0]], 3), /duplicate/);
    }
    {
      using db = openStore(path, "synthetic");
      assert.deepEqual(assignProspect(db, experiment, fixture(0), "pc-PM", eligibility), assignments[0]);
      assert.throws(() => assignProspect(db, experiment, fixture(0), "pc-PM", {...eligibility, dnc: new Set([fixture(0).phone])}), /not eligible/);
      assert.throws(() => assignProspect(db, experiment, fixture(0), "pc-PM", {...eligibility,
        attempts: [{phone: fixture(0).phone, called_at: new Date(start - 60_000).toISOString()}]}), /not eligible/);
    }
    assert.throws(() => openStore(path, "actual"), /source mismatch/);
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
});

test("closer drafts require source files and fixed openings, with three independent versions", () => {
  const config = {
    bindings: ["A", "B", "C"].map(variant => ({id: `closer-${variant}`, version: "1", variant, scriptVersion: `S-${variant}`, voiceId: "voice-demo"})),
    opening: {business_name: "Bellview Continuing Education", purpose_phrases: ["training options"],
      recording_mode: "transcribed", callback_number: "+15125550101"},
    retentionDays: 7,
    sources: Object.fromEntries([...sharedSources, "sales-script-a.md"].map(name => [name, "Synthetic training fixture"])),
    scripts: {},
  };
  assert.throws(() => compileCloserDrafts({...config, sources: {}}), /Missing knowledge source/);
  assert.throws(() => compileCloserDrafts(config), /versioned voice script/);
  const opening = [
    "Hi, I am an AI assistant with Bellview Continuing Education calling about training options.",
    "This call is transcribed. Say stop any time or ask for a person.",
    "Is it OK to continue with the call being transcribed?",
  ].join("\n");
  for (const {scriptVersion} of config.bindings) {
    config.scripts[scriptVersion] = ["\`\`\`opening", opening, "\`\`\`", `Synthetic ${scriptVersion} callback +15125550101`].join("\n");
  }
  const drafts = compileCloserDrafts(config);
  assert.equal(new Set(drafts.map(draft => draft.fingerprint)).size, 3);
  assert.equal(drafts[0].llm.begin_message, opening);
  assert.equal(drafts[0].llm.start_speaker, "user");
  assert.deepEqual(drafts[0].llm.general_tools.map(tool => tool.type), ["end_call"]);
});

test("order counts and paid-conversation rates use separate grains", () => {
  using db = openStore(":memory:", "synthetic");
  importSnapshot(db, snapshot([call("call_paid", "INTERESTED", true)], [
    sale("ch_first", "fixture_ref"), sale("ch_second", "separate_ref"),
  ]), {...config, checkoutReferences: {...config.checkoutReferences, separate_ref: "call_paid"}});
  const report = reportFromStore(db, period);
  assert.equal(report.executive.verifiedSales, 2);
  assert.equal(report.executive.paidConversations, 1);
  assert.equal(report.executive.liveConversion, 1);
});

test("as-of revisions preserve the available financial history", () => {
  using db = openStore(":memory:", "synthetic");
  importSnapshot(db, snapshot([call("call_paid", "INTERESTED", true)], [sale("ch_paid", "fixture_ref")]), config);
  importSnapshot(db, snapshot([], [sale("ch_paid", "fixture_ref", {refunded: 900})], start + 80_000), config);
  assert.equal(reportFromStore(db, {...period, asOf: start + 60_000}).executive.refundCents, 0);
  assert.equal(reportFromStore(db, period).executive.refundCents, 900);
});

test("Central calendar report windows handle daylight saving and a partial week", () => {
  const {daily, weekly, monthly} = reportingPeriods("2026-11-01", Date.parse("2026-11-02T06:00:00Z"));
  assert.equal(daily.to - daily.from, 25 * 3_600_000);
  assert.equal(new Date(weekly.from).toISOString(), "2026-10-26T05:00:00.000Z");
  assert.equal(monthly.elapsedPeriod, false);
  assert.equal(monthly.to, Date.parse("2026-11-02T06:00:00Z"));
});

test("QA weights exclude unobservable scores and surface compliance breaches independently", () => {
  const result = summarizeQuality(pilotRubric, [
    { criterion: "discovery", category: "sales", grade: "scored", rating: 3 },
    { criterion: "delivery", category: "sales", grade: "uncertain" },
    { criterion: "objections", category: "sales", grade: "not_applicable" },
    { criterion: "TX-08", category: "compliance", grade: "fail" },
  ], false);
  assert.equal(result.numeric, 75);
  assert.equal(result.applicableWeight, 35);
  assert.equal(result.evidenceCoverage, 25 / 35);
  assert.equal(result.criticalGate, "FAIL_CRITICAL");
  assert.equal(result.reviewRequired, true);
});

test("three stored closer candidates render the fixed disclosure and isolate their assigned change", () => {
  const opening = {business_name: "Bellview Continuing Education", purpose_phrases: ["our continuing education courses"],
    recording_mode: "recorded", callback_number: "+15125550101"};
  const scripts = createScriptDrafts(opening);
  assert.deepEqual(Object.keys(scripts), ["BV-A-1", "BV-B-1", "BV-C-1"]);
  for (const script of Object.values(scripts)) assert.match(script, /Is it OK to continue with the call being recorded and transcribed/);
  assert.match(scripts["BV-B-1"], /recap the one need/);
  assert.match(scripts["BV-C-1"], /stay on the phone/);
  assert.throws(() => createScriptDrafts({...opening, callback_number: ""}), /opening settings/);
});

test("QA reporting keeps only comparable, resolved ratings and one call per prospect", () => {
  const samples = ["intro", "discovery", "pitch", "close", "objections", "delivery"];
  const calls = ["p1", "p1", "p2", "p3"].map((prospectId, index) => ({
    id: `call_${index}`, prospectId, startedAt: start + index, live: true,
    agentId: "agent-fixture", agentVersion: 1, scriptVersion: "script-A-1",
  }));
  const evaluations = calls.map((call, index) => ({
    callId: call.id, agentId: call.agentId, agentVersion: call.agentVersion, scriptVersion: call.scriptVersion,
    evaluatedAt: new Date(start + 60_000).toISOString(), rubricVersion: pilotRubric.version,
    score: {criticalGate: "CLEAR"}, disagreements: [], status: "evaluated",
    final: samples.map(criterion => ({criterion, category: "sales", grade: "scored", rating: index > 1 ? 4 : 1})),
  }));
  const review = qaReport(calls, evaluations, new Map([["call_2", []], ["call_3", []]]), period.asOf);
  assert.equal(review.reviewed, 4);
  assert.equal(review.descriptiveComparisons[0].sampleSize, 3);
  assert.ok(Math.abs(review.descriptiveComparisons[0].correlation - 1) <= Number.EPSILON);
});

test("analytics suggestions require measured evidence and always require owner approval", async () => {
  const report = {executive: {calls: 2, unknownLive: 1, liveConversion: null}, source: "synthetic"};
  const draft = {hypothesis: "A classification gap is hiding the contact rate.", alternatives: "An incomplete export.",
    action: "Check the call outcome export.", testPlan: "Compare unknown outcomes with a reviewed export.",
    evidence: ["unknownLive"], successMetric: "liveContactRate"};
  const input = {report, approvedAnalyticsRules: "Synthetic test instructions", request: async data => {
    assert.equal(data.input.observed.calls, 2);
    assert.equal("liveConversion" in data.input.observed, false);
    return [draft];
  }};
  assert.equal((await interpretReport(input))[0].approvalRequired, true);
  await assert.rejects(interpretReport({...input, request: () => [{...draft, evidence: ["liveConversion"]}]}), /measured evidence/);
});


test("source-aware QA passes the private methodology only to the adversarial request", () => {
  const directory = mkdtempSync(join(tmpdir(), "bellview-methodology-test-"));
  try {
    const path = join(directory, "operations.sqlite");
    const training = join(directory, "training.txt");
    const model = join(directory, "model.mjs");
    const command = fileURLToPath(new URL("./run.mjs", import.meta.url));
    const methodology = "0:00 Synthetic methodology source.";
    {
      using db = openStore(path, "synthetic");
      importSnapshot(db, snapshot([call("call_paid", "INTERESTED", true)], []), config);
    }
    writeFileSync(training, methodology, { mode: 0o600 });
    writeFileSync(model, `
      import assert from "node:assert/strict";
      export const scriptByVersion = { "script-A-1": "Synthetic reviewer script." };
      export function request({ role, input }) {
        assert.equal(input.script, scriptByVersion["script-A-1"]);
        assert.equal(input.originalTraining, role === "adversarial" ? ${JSON.stringify(methodology)} : undefined);
        return Object.keys(input.rubric.criteria).map(criterion => ({
          criterion, grade: "uncertain", evidence: [], uncertainty: "Synthetic review."
        }));
      }
    `);
    const output = execFileSync(process.execPath, [command, "evaluate", "synthetic", path, "call_paid", model, training], { encoding: "utf8" });
    assert.deepEqual(JSON.parse(output), { status: "evaluated" });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
