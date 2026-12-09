import { createHash } from "node:crypto";
import { requireId } from "./ingest.mjs";
import { readCallForEvaluation, transaction } from "./store.mjs";

const grades = new Set(["pass", "fail", "scored", "uncertain", "not_applicable"]);
export const pilotRubric = Object.freeze({
  version: "bellview-qa-1",
  criteria: Object.freeze({
    authorization: "compliance", disclosure: "compliance", refusal: "compliance", sales_channel: "compliance",
    "TX-01": "compliance", "TX-02": "compliance", "TX-03": "compliance", "TX-04": "compliance",
    "TX-05": "compliance", "TX-06": "compliance", "TX-07": "compliance", "TX-08": "compliance",
    "TX-09": "compliance", "TX-10": "compliance", "TX-11": "compliance", "TX-12": "compliance",
    intro: "sales", discovery: "sales", pitch: "sales", close: "sales",
    objections: "sales", delivery: "sales", administration: "sales",
  }),
  majorCriteria: Object.freeze(["TX-02", "TX-03", "TX-05", "TX-06", "TX-09", "TX-10", "TX-11"]),
  weights: Object.freeze({ intro: 15, discovery: 25, pitch: 15, close: 15, objections: 15, delivery: 10, administration: 5 }),
});
const digest = text => createHash("sha256").update(text).digest("hex");

function validateFindings(findings, rubric, transcript) {
  if (!Array.isArray(findings) || findings.length !== Object.keys(rubric.criteria).length) {
    throw new Error("Each rubric criterion must be evaluated once");
  }
  const seen = new Set();
  return findings.map(finding => {
    const { criterion, grade, evidence, recommendation, uncertainty, rating, severity } = finding;
    if (!Object.hasOwn(rubric.criteria, criterion) || seen.has(criterion) ||
        !grades.has(grade) || !Array.isArray(evidence)) throw new Error("Invalid QA finding");
    const category = rubric.criteria[criterion];
    if (grade === "scored" && (category !== "sales" || !Number.isInteger(rating) || rating < 0 || rating > 4)) {
      throw new Error("Invalid QA rating");
    }
    if (rubric.weights?.[criterion] && ["pass", "fail"].includes(grade)) throw new Error("Sales score needs a 0–4 rating");
    if (grade !== "scored" && rating != null) throw new Error("Unscored QA findings cannot carry a rating");
    if (severity != null && (criterion !== "TX-03" || grade !== "fail" || !["major", "critical"].includes(severity))) {
      throw new Error("QA severity override must be supported by the rule");
    }
    seen.add(criterion);
    if (evidence.some(quote => typeof quote !== "string" || !quote.trim() || !transcript.includes(quote))) {
      throw new Error("QA evidence must quote the original transcript");
    }
    if (["pass", "fail", "scored"].includes(grade) && evidence.length === 0) throw new Error("Scored QA findings require evidence");
    if (grade === "uncertain" && (typeof uncertainty !== "string" || !uncertainty.trim())) throw new Error("Uncertain QA findings require an explanation");
    return { criterion, category, grade, rating: rating ?? null, severity: severity ?? null, evidence,
      recommendation: typeof recommendation === "string" ? recommendation : null,
      uncertainty: typeof uncertainty === "string" ? uncertainty : null };
  });
}

export async function evaluateCall(db, id, { rubric, primary, adversarial, adjudicate, clock = () => new Date() }) {
  const call = readCallForEvaluation(db, id);
  if (!call.transcript) return { callId: id, status: "missing_transcript" };
  requireId(rubric.version, "QA rubric version");
  const entries = Object.entries(rubric.criteria);
  if (!entries.length) throw new Error("QA rubric must have criteria");
  for (const [criterion, category] of entries) {
    requireId(criterion, "QA criterion");
    if (!["sales", "compliance"].includes(category)) throw new Error("Invalid QA criterion category");
  }
  const revision = digest(JSON.stringify([rubric, call.agentId, call.agentVersion, call.scriptVersion, call.transcript]));
  const lookup = db.prepare("SELECT payload FROM evaluations WHERE call_id=? AND revision=?");
  const saved = lookup.get(id, revision);
  const previous = saved && JSON.parse(saved.payload);
  if (previous && (previous.status === "evaluated" || !adjudicate)) return previous;
  const input = { callId: id, agentId: call.agentId, scriptVersion: call.scriptVersion, transcript: call.transcript, rubric };
  const evaluations = previous ? [previous.primary, previous.adversarial] :
    await Promise.all([primary(structuredClone(input)), adversarial(structuredClone(input))]);
  const primaryFindings = validateFindings(evaluations[0], rubric, call.transcript);
  const adversarialFindings = validateFindings(evaluations[1], rubric, call.transcript);
  const agreement = primaryFindings.filter(finding => adversarialFindings.some(other => other.criterion === finding.criterion && other.grade === finding.grade && other.rating === finding.rating && other.severity === finding.severity));
  const disagreements = primaryFindings.filter(finding => !agreement.includes(finding)).map(finding => finding.criterion);
  const save = (result) => transaction(db, () => {
    const latest = readCallForEvaluation(db, id);
    if (latest.transcript !== call.transcript || latest.agentId !== call.agentId ||
        latest.agentVersion !== call.agentVersion || latest.scriptVersion !== call.scriptVersion) {
      throw new Error("Call evidence changed during evaluation");
    }
    db.prepare(`INSERT INTO evaluations VALUES (?, ?, ?) ON CONFLICT(call_id, revision) DO UPDATE SET payload=excluded.payload
      WHERE json_extract(evaluations.payload, '$.status') = 'needs_review'
      AND json_extract(excluded.payload, '$.status') = 'evaluated'`).run(id, revision, JSON.stringify(result));
    return JSON.parse(lookup.get(id, revision).payload);
  });
  const buildResult = (resolved, firstPassAt) => {
    const final = [...agreement, ...resolved];
    const unresolved = disagreements.filter(criterion => !resolved.some(finding => finding.criterion === criterion));
    return {
      status: unresolved.length ? "needs_review" : "evaluated",
      callId: id, agentId: call.agentId, agentVersion: call.agentVersion, scriptVersion: call.scriptVersion,
      rubricVersion: rubric.version, evaluatedAt: clock().toISOString(), firstPassAt, primary: primaryFindings,
      adversarial: adversarialFindings, agreement: agreement.map(finding => finding.criterion), disagreements,
      final, score: summarizeQuality(rubric, final, unresolved.length > 0),
      remainingUncertainty: [...new Set([...final.filter(finding => finding.grade === "uncertain").map(finding => finding.criterion), ...unresolved])],
    };
  };
  const firstPass = previous ?? save(buildResult([], clock().toISOString()));
  if (firstPass.status === "evaluated" || !adjudicate) return firstPass;

  if (!previous && (JSON.stringify(firstPass.primary) !== JSON.stringify(primaryFindings) ||
      JSON.stringify(firstPass.adversarial) !== JSON.stringify(adversarialFindings))) {
    return evaluateCall(db, id, { rubric, primary, adversarial, adjudicate, clock });
  }

  const pending = firstPass.disagreements;
  const resolved = validateFindings(await adjudicate(structuredClone({
    ...input, primary: firstPass.primary, adversarial: firstPass.adversarial, disagreements: pending,
  })), {
    weights: rubric.weights,
    criteria: Object.fromEntries(pending.map(criterion => [criterion, rubric.criteria[criterion]])),
  }, call.transcript);
  return save(buildResult(resolved, firstPass.firstPassAt));
}

export function summarizeQuality(rubric, findings, unresolved) {
  const applicable = findings.filter(finding => finding.category === "sales" && finding.grade !== "not_applicable");
  const scored = applicable.filter(finding => finding.grade === "scored");
  const weight = (finding) => rubric.weights?.[finding.criterion] ?? 0;
  const applicableWeight = applicable.reduce((sum, finding) => sum + weight(finding), 0);
  const scoredWeight = scored.reduce((sum, finding) => sum + weight(finding), 0);
  const numeric = scoredWeight ? 100 * scored.reduce((sum, finding) => sum + weight(finding) * finding.rating / 4, 0) / scoredWeight : null;
  const evidenceCoverage = applicableWeight ? scoredWeight / applicableWeight : null;
  const critical = findings.filter(finding => finding.category === "compliance");
  const failures = critical.filter(finding => finding.grade === "fail");
  const criticalGate = failures.some(finding => finding.severity === "critical" || !rubric.majorCriteria?.includes(finding.criterion))
    ? "FAIL_CRITICAL"
    : failures.length > 0 ? "FAIL_MAJOR"
    : unresolved || critical.some(finding => finding.grade === "uncertain") ? "REVIEW_REQUIRED" : "CLEAR";
  return { numeric, applicableWeight, scoredWeight, evidenceCoverage, criticalGate,
    reviewRequired: criticalGate !== "CLEAR" || (evidenceCoverage !== null && evidenceCoverage < 0.8) };
}
