#!/usr/bin/env node
/**
 * Guided setup for your calling policies. Plain Node 18+, no dependencies.
 *   node agent-team-kit/scripts/setup.mjs [--root .]          walk every policy, review, save on a typed y
 *   node agent-team-kit/scripts/setup.mjs --answers '<json>'   same walk with answers given up front (tests, scripts)
 *                                         [--yes]              ...and save without the y prompt
 *   node agent-team-kit/scripts/setup.mjs --explain            print POLICIES.md (generated from policies/catalog.json)
 *   node agent-team-kit/scripts/setup.mjs --hash               print the sha256 of voice/voice-config.json
 * Every question, default, consequence and limit comes from policies/catalog.json. The limits are also checked with
 * check-call-batch.mjs floorProblems(), so setup can never save a config the validator would refuse.
 * Setup only makes rules stricter. It never writes a lawyer's confirmation and never touches ~/.codex.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { floorProblems, provenanceReport, THRESHOLD_KEYS, sha256 } from "../skills/voice-call-staging/scripts/check-call-batch.mjs";

const KIT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = join(KIT, "skills", "voice-call-staging", "assets");
const CATALOG = JSON.parse(readFileSync(join(KIT, "policies", "catalog.json"), "utf8"));
const GROUPS = Object.entries(CATALOG.groups);
const asset = (f) => readFileSync(join(ASSETS, f), "utf8");
const firstLine = (f) => asset(f).split("\n")[0] + "\n";
const comments = (f) => asset(f).split("\n").filter((l) => l.startsWith("#")).join("\n") + "\n";
/** Files setup creates when missing. Data files start empty (headers and comments only): no synthetic rows in his voice/. */
const NEW_FILES = [
  ["consent-ledger.csv", () => firstLine("consent-ledger.example.csv"), "header only: your source system adds consent records"],
  ["attempts.csv", () => firstLine("attempts.example.csv"), "header only: the dialer logs attempts here"],
  ["test-numbers.txt", () => comments("test-numbers.example.txt"), "no numbers: add phones you or your staff own"],
  ["dnc.txt", () => "# synced: NOT-SYNCED-YET (replace this file with your real do-not-call list and the date you synced it, like '# synced: 2026-12-01')\n# One E.164 number per line\n", "marked not synced: replace it with your real list"],
  ["launch-gates.json", () => asset("launch-gates.template.json"), "every gate pending: you check and sign each one"],
  ["counsel/review.md", () => asset("counsel-review.template.md"), "a template your lawyer's review fills in"],
];

// ── Catalog helpers ──────────────────────────────────────────────────────────────────────────────
/** A policy setup can change: asked, and stored in voice-config.json (not a file he keeps, not provenance). */
const isSetting = (p) => p.show === "ask" && !p.where && !p.key.startsWith("provenance");
const kindOf = (p) => p.key === "window" ? "window" : Array.isArray(p.default) ? "list"
  : typeof p.default === "number" ? "number" : p.allowed.type === "enum" ? "enum" : "text";
const isExample = (p, v, example) => !!p.example && same(v, getPath(example, p.key));
const getPath = (o, path) => path.split(".").reduce((v, k) => v?.[k], o);
function setPath(o, path, value) {
  const ks = path.split("."); const last = ks.pop();
  const parent = ks.reduce((v, k) => (v[k] ??= {}), o);
  parent[last] = value;
}
const show = (v) => v === undefined || v === null ? "off" : Array.isArray(v) ? v.join(", ")
  : typeof v === "object" && v.start ? `${v.start}-${v.end}` : String(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── Checking one answer ──────────────────────────────────────────────────────────────────────────
/** Returns { value } or { error }. Error text says what happened, why, and who the limit protects. */
export function checkAnswer(p, raw, config) {
  const a = p.allowed;
  const refuse = (why) => ({ error: `${why} Protects: ${p.protects}` });
  const stricterOnly = "Setup only makes rules stricter. To go further, get your lawyer's written confirmation, record it in provenance, then change the value in voice/voice-config.json yourself.";
  let value;
  switch (kindOf(p)) {
    case "number": {
      value = typeof raw === "number" ? raw : /^\s*\d+\s*$/.test(String(raw)) ? Number(raw) : NaN;
      if (!Number.isInteger(value)) return refuse(`Type a whole number, like ${a.min ?? 1}.${a.note ? ` ${a.note}` : ""}`);
      if (a.min !== undefined && value < a.min) return refuse(`${value} is below the lowest allowed value, ${a.min}.${a.note ? ` ${a.note}` : ""}`);
      if (a.max_without_counsel !== undefined && value > a.max_without_counsel) return refuse(`${value} is above ${a.max_without_counsel}. ${p.floor.rule} ${stricterOnly}`);
      break;
    }
    case "window": {
      const m = typeof raw === "object" ? raw : /^\s*(\d\d:\d\d)\s*-\s*(\d\d:\d\d)\s*$/.exec(String(raw))?.slice(1, 3);
      value = Array.isArray(m) ? { start: m[0], end: m[1] } : m;
      if (!value?.start || !/^\d\d:\d\d$/.test(value.start) || !/^\d\d:\d\d$/.test(value.end ?? "") || value.start >= value.end)
        return refuse(`Use HH:MM-HH:MM, start before end, like 09:00-20:00. ${a.note}`);
      const [hs, he] = a.hard_limits.split("-"), [ls, le] = a.limits_without_counsel.split("-");
      if (value.start < hs || value.end > he) return refuse(`${show(value)} is outside ${a.hard_limits}. ${p.floor.rule}`);
      if (value.start < ls || value.end > le) return refuse(`${show(value)} is wider than ${a.limits_without_counsel}. ${p.floor.rule} ${stricterOnly}`);
      break;
    }
    case "list": {
      value = (Array.isArray(raw) ? raw : String(raw).split(",")).map((s) => String(s).trim()).filter(Boolean);
      if (!value.length) return refuse("Give at least one value, separated by commas.");
      if (a.options && value.some((v) => !a.options.includes(v))) return refuse(`Pick from: ${a.options.join(", ")}.`);
      if (a.must_include && !value.includes(a.must_include)) return refuse(`'${a.must_include}' must stay on the list. ${p.floor.rule} ${stricterOnly}`);
      break;
    }
    case "enum":
      value = String(raw).trim().toLowerCase();
      value = a.aliases?.[value] ?? value;
      if (!a.options.includes(value)) return refuse(`Pick one of: ${a.options.join(", ")}.`);
      break;
    default:
      value = String(raw).trim();
      if (!value) return refuse("This can't be empty.");
      if (a.pattern && !new RegExp(a.pattern).test(value)) return refuse(`"${value}" doesn't look right. Type ${a.pattern_hint}.`);
  }
  // Backstop: the validator's own floor, as if no lawyer had confirmed anything. Never weaker than check-call-batch.
  const candidate = structuredClone(config);
  setPath(candidate, p.key, value);
  delete candidate.provenance;
  const problems = floorProblems(candidate).filter((f) => f.startsWith(p.key));
  if (problems.length) return refuse(`${problems.join("; ")}. ${stricterOnly}`);
  return { value };
}

/** Validates an --answers object. Returns { changes: [[policy, value]], errors: [text] }. */
export function checkAnswers(answers, config) {
  const changes = [], errors = [];
  for (const [key, raw] of Object.entries(answers)) {
    const p = CATALOG.policies.find((x) => x.key === key);
    if (key.startsWith("provenance")) { errors.push(`${key}: Setup never records a lawyer's confirmation. Only you do, by hand: in voice/voice-config.json set provenance.<rule> to {"source": "counsel-confirmed", "ref": "<letter and date>"}.`); continue; }
    if (!p || !isSetting(p)) { errors.push(`"${key}" is not a setting setup can change.${p?.where ? ` It lives in ${p.where}; you keep it yourself.` : ""} Settings: ${CATALOG.policies.filter(isSetting).map((x) => x.key).join(", ")}.`); continue; }
    const r = checkAnswer(p, raw, config);
    if (r.error) errors.push(`${key}: ${r.error}`); else changes.push([p, r.value]);
  }
  return { changes, errors };
}

// ── POLICIES.md ──────────────────────────────────────────────────────────────────────────────────
export function explain() {
  const out = [
    "# Your calling policies", "",
    "Generated from `agent-team-kit/policies/catalog.json` by `node agent-team-kit/scripts/setup.mjs --explain`. Do not edit by hand.",
    "", "To change a policy, run `node agent-team-kit/scripts/setup.mjs` and follow the prompts. Every policy starts at the safe default.",
    "Setup can make a rule stricter. Making one looser than its limit needs your lawyer's written confirmation.",
    "", "Nothing here is legal advice. Where a policy points to a law, confirm it with a lawyer.", "",
  ];
  const block = (p) => {
    out.push(`### \`${p.key}\``, "", `**${p.question}**`, "");
    const row = (label, v) => v && out.push(`- **${label}:** ${v}`);
    row("Safe default", `\`${show(p.default)}\``);
    row("Where", p.where);
    row("What it does", p.what_it_does);
    row("Over weeks", p.over_weeks);
    row("For your customers, reputation, legal exposure and trust", p.for_people_and_you);
    row("Why this default", p.why_this_default);
    row("Protects", p.protects);
    row("Limit", p.floor?.rule ?? "None in code. Turning it on only adds failures.");
    row("Note", p.allowed.note);
    row("Checked by", p.enforced_by);
    out.push("");
  };
  for (const [g, title] of GROUPS) {
    const ps = CATALOG.policies.filter((p) => p.group === g && p.show !== "advanced");
    out.push(`## ${title}`, "");
    for (const p of ps.filter((x) => x.show === "ask")) block(p);
    for (const p of ps.filter((x) => x.show === "fixed")) { out.push(p.you_do ? "*You do this (setup can't do it for you):*" : "*Set for you, not changeable:*", ""); block(p); }
  }
  out.push("## Advanced (setup does not ask)", "", "No current job needs these. Set them by hand in `voice/voice-config.json` only if a lawyer asks you to.", "");
  for (const p of CATALOG.policies.filter((x) => x.show === "advanced")) block(p);
  return out.join("\n");
}

// ── The walk ─────────────────────────────────────────────────────────────────────────────────────
const say = (s = "") => process.stdout.write(s + "\n");
const indent = (label, text) => text && say(`   ${label.padEnd(11)} ${text}`);

/** Which files are missing. Nothing is written here: the plan is shown in the review and written only after y. */
function planVoice(root) {
  const plan = [];
  for (const [rel, text, note] of NEW_FILES) {
    if (existsSync(join(root, "voice", rel))) say(`   kept your voice/${rel}`);
    else plan.push({ rel, text: text(), note });
  }
  return plan;
}

function denySnippet() {
  const toml = readFileSync(join(KIT, "adapters", "codex", "config.toml.example"), "utf8");
  const section = toml.split("Send tools are off")[1].split("── Voice platform")[0];
  const lines = section.split("\n").filter((l) => /^# (\[mcp_servers|[a-z_]+ = )/.test(l) || l === "").map((l) => l.replace(/^# /, ""));
  say("   What gets sent: your agent drafts, you send. Add these lines to ~/.codex/config.toml, your own Codex config.");
  say("   Setup does not change that file. Use your server names and URLs; keep every disabled_tools line, because");
  say("   that line is what stops your agent from sending.");
  for (const l of lines.join("\n").trim().split("\n")) say(`     ${l}`);
  say("   If you rename a server, keep its disabled_tools list. To see a server's tool names, run /mcp in Codex.");
  say("   Then check it: node agent-team-kit/scripts/check-tool-gates.mjs --gates tools/gates.json --codex ~/.codex/config.toml");
  say();
}

async function main() {
  const argv = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(`--${n}`); return i > -1 ? argv[i + 1] : undefined; };
  if (argv.includes("--help")) {
    say("Usage: node agent-team-kit/scripts/setup.mjs [--root DIR] [--answers JSON_OR_FILE] [--yes]");
    say("       --explain prints the policy catalog. --hash prints the current policy fingerprint.");
    return;
  }
  if (argv.includes("--explain")) return process.stdout.write(explain());
  const root = resolve(opt("root") ?? ".");
  const cfgPath = join(root, "voice", "voice-config.json");
  if (argv.includes("--hash")) { if (!existsSync(cfgPath)) { console.error("No voice/voice-config.json yet. Run setup first."); process.exit(2); } return say(sha256(readFileSync(cfgPath, "utf8"))); }
  const answersArg = opt("answers");
  let answers = null;
  if (answersArg !== undefined) {
    try { answers = JSON.parse(answersArg.trim().startsWith("{") ? answersArg : readFileSync(answersArg, "utf8")); }
    catch (e) { console.error(`--answers must be a JSON object or a file holding one: ${e.message}`); process.exit(2); }
  }

  const lines = createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  const ask = async (q) => { process.stdout.write(q); const r = await lines.next(); if (r.done) say(); return r.done ? null : r.value; };

  say("Calling policy setup");
  say("This sets who your agent calls, when, with what consent, what it says, and what needs your approval.");
  say("Every value starts at the safe default. Press Enter to keep it. Nothing is saved until you review your changes and type y.");
  say("Setup can make a rule stricter. It can't make one looser than its limit: that needs your lawyer's written confirmation.");
  say("This is not legal advice.");
  say();
  say("Your voice/ folder:");
  const plan = planVoice(root);
  const newConfig = !existsSync(cfgPath);
  if (newConfig) say("   voice/voice-config.json is missing: setup starts from the safe defaults");
  say();

  let config;
  try { config = JSON.parse(newConfig ? asset("voice-config.example.json") : readFileSync(cfgPath, "utf8")); }
  catch (e) { console.error(`voice/voice-config.json is not valid JSON (${e.message}). Fix it or move it away, then run setup again.`); process.exit(2); }
  const example = JSON.parse(asset("voice-config.example.json"));

  const pre = answers ? checkAnswers(answers, config) : { changes: [], errors: [] };
  const given = new Map(pre.changes.map(([p, v]) => [p.key, v]));
  const next = structuredClone(config);
  const steps = GROUPS.length + 1;

  for (const [n, [g, title]] of GROUPS.entries()) {
    say(`Step ${n + 1} of ${steps} · ${title}`);
    say();
    for (const p of CATALOG.policies.filter((x) => x.group === g && x.show === "ask")) {
      say(` ${p.question}`);
      const setting = isSetting(p);
      const now = setting ? getPath(next, p.key) : undefined;
      if (setting) say(`   Now:        ${show(now)}${isExample(p, now, example) ? "  (this is the example value: replace it with yours)" : ""}`);
      else if (p.where) indent("Where:", p.where);
      indent("Does:", p.what_it_does);
      indent("Over weeks:", p.over_weeks);
      indent("For you:", p.for_people_and_you);
      indent("Protects:", p.protects);
      if (p.floor?.rule) indent("Limit:", p.floor.rule);
      if (p.allowed.note) indent("Note:", p.allowed.note);
      if (p.key.startsWith("provenance")) {
        for (const r of provenanceReport(next)) say(`     ${r.confirmed ? "confirmed" : "not confirmed yet"}: ${r.key}${r.ref && r.confirmed ? ` (${r.ref})` : ""}`);
        say(`   To record a confirmation, edit voice/voice-config.json yourself: provenance.<rule> = {"source": "counsel-confirmed", "ref": "<letter and date>"}.`);
      }
      if (answers) { if (given.has(p.key)) { say(`   > ${show(given.get(p.key))}`); setPath(next, p.key, given.get(p.key)); } say(); continue; }
      if (!setting) { await ask("   Press Enter to continue. "); say(); continue; }
      for (;;) {
        const raw = await ask("   > ");
        if (raw === null || raw.trim() === "") break;
        const r = checkAnswer(p, raw, next);
        if (r.value !== undefined) { setPath(next, p.key, r.value); break; }
        say(`   Not allowed: ${r.error}`);
        say(`   Try again, or press Enter to keep ${show(now)}.`);
      }
      say();
    }
    for (const p of CATALOG.policies.filter((x) => x.group === g && x.show === "fixed")) {
      say(` ${p.you_do ? "You do this:" : "Set for you:"} ${p.question}`);
      indent("Does:", p.what_it_does);
      indent("Why:", p.why_this_default);
      indent("Protects:", p.protects);
      say();
    }
    if (g === "content") denySnippet();
  }

  say(`Step ${steps} of ${steps} · Review`);
  if (pre.errors.length) {
    say("Not saved. These answers were refused:");
    for (const e of pre.errors) say(`   - ${e}`);
    process.exitCode = 1;
    return;
  }
  const changed = CATALOG.policies.filter(isSetting).filter((p) => !same(getPath(config, p.key), getPath(next, p.key)));
  if (!changed.length && !plan.length && !newConfig) { say("No changes. voice/voice-config.json is as it was, so your lawyer's review (if any) still holds."); return; }
  for (const p of changed) {
    say(` ${p.key}: ${show(getPath(config, p.key))} → ${show(getPath(next, p.key))}`);
    indent("Does:", p.what_it_does);
  }
  const stillExample = CATALOG.policies.filter(isSetting).filter((p) => isExample(p, getPath(next, p.key), example));
  if (stillExample.length) say(` Still the example value (replace before real calls): ${stillExample.map((p) => p.key).join(", ")}`);
  if (plan.length || newConfig) {
    say(" Will create:");
    for (const f of plan) say(`   + voice/${f.rel}  (${f.note})`);
    if (newConfig) say("   + voice/voice-config.json  (your answers above)");
  }
  say();
  if (changed.length) {
    say("Changing a rule changes this file's fingerprint (sha256). A lawyer's review covers one exact fingerprint, so a lawyer");
    say("must confirm the new rules before any real call. Until then the dialer refuses, and changed rules are marked 'owner-set'.");
  }
  const ok = argv.includes("--yes") || /^y(es)?$/i.test((await ask("Save? Type y to write these files, anything else to cancel: ")) ?? "");
  if (!ok) { say("Not saved. Nothing was written."); return; }

  const today = new Date().toISOString().slice(0, 10);
  for (const p of changed) {
    if (!THRESHOLD_KEYS.includes(p.key)) continue;
    const prev = next.provenance?.[p.key];
    next.provenance ??= {};
    next.provenance[p.key] = { source: "owner-set", ref: `changed with setup.mjs on ${today}; a lawyer has not confirmed this value`, ...(prev ? { previous: prev } : {}) };
  }
  for (const f of plan) { mkdirSync(dirname(join(root, "voice", f.rel)), { recursive: true }); writeFileSync(join(root, "voice", f.rel), f.text); }
  const text = JSON.stringify(next, null, 2) + "\n";
  if (changed.length || newConfig) writeFileSync(cfgPath, text);
  say(`Saved. voice/voice-config.json sha256: ${sha256(readFileSync(cfgPath, "utf8"))}`);
  say("Next steps toward READY:");
  say("   1. Replace the empty voice/dnc.txt, consent-ledger.csv and test-numbers.txt with your real data, and any example values above.");
  say("   2. Put each approved script at voice/scripts/<id>.md (one per id in approved_scripts). The opening check reads them.");
  say("   3. Ask Codex to draft each gate's evidence file in voice/evidence/. Read every draft yourself and fix what is wrong.");
  say("   4. Place test calls to your own numbers from Retell's dashboard: say \"stop calling\" on one, and check what Retell");
  say("      records or transcribes. Note what happened in the matching evidence files.");
  say("   5. In voice/launch-gates.json, for each gate you checked: set status to pass, and fill in signed_by (your name) and");
  say("      signed_at (the date, like 2026-12-01).");
  say("   6. Your lawyer confirms your rules in writing. Record each one yourself, as the last edit to voice/voice-config.json:");
  say("      provenance.<rule> = {\"source\": \"counsel-confirmed\", \"ref\": \"<letter and date>\"}. Show your lawyer that final file, then");
  say("      fill in voice/counsel/review.md with their details and its fingerprint (node agent-team-kit/scripts/setup.mjs --hash).");
  say("   7. Run: node agent-team-kit/skills/voice-call-staging/scripts/check-launch-gates.mjs --gates voice/launch-gates.json");
  say("      It must print READY before the dialer will place a real call. Any later edit to voice-config.json means a new review.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
