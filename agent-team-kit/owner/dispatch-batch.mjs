#!/usr/bin/env node
/**
 * dispatch-batch: your dialer. Run it in your own terminal, never inside an agent session.
 *
 *   op run -- node agent-team-kit/owner/dispatch-batch.mjs --root . --batch B-007          (dry run)
 *   op run -- node agent-team-kit/owner/dispatch-batch.mjs --root . --batch B-007 --live   (asks y/N, then dials)
 * Exit 0 = finished (dry run or live); 1 = refused; 2 = bad input. Zero dependencies (Node 18+).
 */
import { readFileSync, existsSync, appendFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { checkBatch, loadInputs, provenanceReport, floorProblems, sha256, InputError, readList } from "../skills/voice-call-staging/scripts/check-call-batch.mjs";
import { checkGates } from "../skills/voice-call-staging/scripts/check-launch-gates.mjs";

import { syncSuppression } from "./suppression-sync.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ADAPTER = join(HERE, "..", "skills", "voice-call-staging", "assets", "retell-adapter.mjs");

/** Environment variables that indicate an agent session. [UNVERIFIED for Codex: check `env` inside a Codex
 * session and add what you see.] */
export const AGENT_ENV_MARKERS = ["CLAUDECODE", "CLAUDE_CODE_ENTRYPOINT", "CODEX_SANDBOX", "CODEX_SANDBOX_NETWORK_DISABLED", "CODEX_THREAD_ID", "CODEX_CI"];
export const agentSession = (env = process.env) => AGENT_ENV_MARKERS.filter((k) => env[k] !== undefined && env[k] !== "");

export function defaultPaths(root, batchId) {
  const v = (p) => join(root, "voice", p);
  return {
    batchId,
    batch: v(`batches/${batchId}.csv`), ledger: v("consent-ledger.csv"), dnc: v("dnc.txt"), attempts: v("attempts.csv"),
    config: v("voice-config.json"), gates: v("launch-gates.json"), testNumbers: v("test-numbers.txt"),
  };
}
/** The dialer's own state, outside the repo: $VOICE_DIALER_HOME, else ~/.voice-dialer. */
export const stateDir = (env = process.env) => resolve(env.VOICE_DIALER_HOME || join(homedir(), ".voice-dialer"));
export const killSwitchOn = (root, state, env = process.env) => !!env.VOICE_KILL || existsSync(join(root, "voice", "KILL")) || existsSync(join(state, "KILL"));

/**
 * The typed y/N before a live run. Default No: only "y" or "yes" confirms. Without a terminal (a scheduled job),
 * only DIALER_CONFIRM=yes confirms, and nothing is read from stdin.
 */
export async function confirmLive({ isTTY, env = process.env, ask, rows, batchId }) {
  if (!isTTY) return env.DIALER_CONFIRM === "yes";
  const a = await ask(`Place ${rows ?? "the"} real call(s) from ${batchId ?? "this batch"} now? [y/N] `);
  return /^(y|yes)$/i.test(String(a ?? "").trim());
}

/**
 * The DNC list only grows: union the live list into an append-only copy in the state dir, and return the numbers
 * the copy has that the live list has lost (an agent that regenerates dnc.txt can drop someone who said stop).
 */
export function dncDropped(state, live) {
  const file = join(state, "dnc-seen.txt");
  const seen = existsSync(file) ? readList(readFileSync(file, "utf8")) : new Set();
  const added = [...live].filter((n) => !seen.has(n));
  if (added.length) { mkdirSync(state, { recursive: true }); appendFileSync(file, added.map((n) => `${n}\n`).join("")); }
  return [...seen].filter((n) => !live.has(n));
}

/** Ledger rows for the batch's phones and contact_ids. */
const consentRows = (ledger, batch) => ledger.filter((e) => batch.some((r) => r.phone === e.phone || (r.contact_id && r.contact_id === e.contact_id)));
/** Since the batch was prepared, its consent rows may only have gained revocations. */
export function consentChanged(current, prepared, batch) {
  const key = (e) => JSON.stringify([e.phone, e.contact_id, e.consent_type, e.covers_ai_voice, e.purposes, e.captured_at, e.source, e.evidence]);
  const snap = consentRows(prepared, batch), cur = consentRows(current, batch);
  const snapKeys = new Map(snap.map((e) => [key(e), e]));
  const out = [];
  for (const e of cur) {
    const s = snapKeys.get(key(e));
    if (!s) { if (!e.revoked_at) out.push(`consent row for ${e.contact_id || e.phone} was added or changed after the batch was prepared`); continue; }
    if (s.revoked_at && s.revoked_at !== e.revoked_at) out.push(`a revocation for ${e.contact_id || e.phone} was removed or changed after the batch was prepared`);
  }
  for (const s of snap) if (!cur.some((e) => key(e) === key(s))) out.push(`consent row for ${s.contact_id || s.phone} was removed after the batch was prepared`);
  return out;
}
/** The consent rows recorded the first time the dialer saw this exact batch (normally its dry run). */
function preparedConsent(state, batchId, batchHash, ledger, batch) {
  const file = join(state, "batches", `${batchId}-${batchHash.slice(0, 12)}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")).consent_rows;
  mkdirSync(dirname(file), { recursive: true });
  const rows = consentRows(ledger, batch);
  writeFileSync(file, JSON.stringify({ batch: batchId, batch_sha256: batchHash, consent_rows: rows }, null, 2) + "\n");
  return rows;
}

export function preflight({ paths, root, env = process.env, now = new Date(), suppressionVerified = false }) {
  const state = stateDir(env);
  const refuse = [];
  const markers = agentSession(env);
  if (markers.length) refuse.push(`agent session detected (${markers.join(", ")}): dispatch from your own terminal`);
  if (killSwitchOn(root, state, env)) refuse.push("kill switch is on (voice/KILL, <dialer state>/KILL or VOICE_KILL)");
  for (const k of ["batch", "ledger", "dnc", "attempts", "config", "gates"]) if (!existsSync(paths[k])) refuse.push(`missing ${k}: ${paths[k]}`);
  if (refuse.length) return { refuse };

  let loaded;
  try { loaded = loadInputs(paths); } catch (e) { if (e instanceof InputError) return { refuse: [e.message] }; throw e; }
  const { batchText, input } = loaded;
  if (input.config.suppression_sync !== undefined && !suppressionVerified) refuse.push("configured suppression synchronization has not been verified for this preflight");
  const batchHash = sha256(batchText);
  const dropped = dncDropped(state, input.dnc);
  if (dropped.length) refuse.push(`${dropped.length} number(s) were on the DNC list before and are missing now (${join(state, "dnc-seen.txt")}); restore them to voice/dnc.txt`);
  const prepared = preparedConsent(state, paths.batchId, batchHash, input.ledger, input.batch);
  refuse.push(...consentChanged(input.ledger, prepared, input.batch));
  if (refuse.length) return { refuse };
  const g = checkGates(JSON.parse(readFileSync(paths.gates, "utf8")), { root, configPath: "voice/voice-config.json", now });
  if (!g.ready) refuse.push(`launch gates not ready: ${g.results.filter((r) => r.required && !r.pass).map((r) => r.id).join(", ")}`);
  for (const f of floorProblems(input.config)) refuse.push(`config floor: ${f}`);
  const unconfirmed = provenanceReport(input.config).filter((p) => !p.confirmed);
  if (unconfirmed.length) refuse.push(`unconfirmed thresholds in force: ${unconfirmed.map((p) => p.key).join(", ")}`);
  const failing = checkBatch({ ...input, config: { ...input.config, now: now.toISOString() } }).filter((r) => !r.pass);
  if (failing.length) refuse.push(`${failing.length} row(s) fail validation now (rows ${failing.map((r) => r.row).join(", ")}); the batch must pass in full`);
  return { refuse, input, batchHash, state, prepared };
}

function alreadyDispatched(logPath) {
  if (!existsSync(logPath)) return new Set();
  return new Set(readFileSync(logPath, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { try { const j = JSON.parse(l); return `${j.batch_sha256}:${j.contact_id}`; } catch { return null; } }).filter(Boolean));
}

/**
 * @param confirm async (pre) => boolean — the typed y/N before a live run (see confirmLive).
 * @param loadAdapter async () => module exporting KEY_ENV and dial(); tests inject a stub.
 */
export async function dispatch({ paths, root, env = process.env, live = false, clock = () => new Date(), log = console.log, confirm = async () => false, loadAdapter = () => import(pathToFileURL(DEFAULT_ADAPTER).href), suppressionFetcher = fetch }) {
  // The optional integration is enabled only by explicit owner configuration.
  // A configured integration must succeed before preflight or loading an adapter.
  let suppressionConfig, initialSuppressionCheck;
  try {
    if (existsSync(paths.config)) suppressionConfig = JSON.parse(readFileSync(paths.config, "utf8")).suppression_sync;
    if (suppressionConfig !== undefined) initialSuppressionCheck = await syncSuppression({config:suppressionConfig,dncPath:paths.dnc,env,clock:()=>clock().getTime(),fetcher:suppressionFetcher});
  } catch { return { refused: ["configured suppression synchronization failed; nothing was dialed"], dialed: [], skipped: [] }; }
  const pre = preflight({ paths, root, env, now: clock(), suppressionVerified:suppressionConfig !== undefined });
  if (pre.refuse.length) return { refused: pre.refuse, dialed: [], skipped: [] };
  if (initialSuppressionCheck && clock().getTime() >= initialSuppressionCheck.expiresAt) return { refused: ["suppression check expired during preflight; nothing was dialed"], dialed: [], skipped: [] };
  let adapter = null;
  if (live) {
    adapter = await loadAdapter();
    if (typeof adapter?.dial !== "function") return { refused: ["the adapter must export async function dial()"], dialed: [], skipped: [] };
    const keyEnv = adapter.KEY_ENV ?? "RETELL_DIAL_KEY";
    if (!env[keyEnv]) return { refused: [`${keyEnv} is not set: the dialing key comes only from the environment of this one command, e.g. \`op run -- node owner/dispatch-batch.mjs ... --live\` (or launch the batch from Retell's batch UI)`], dialed: [], skipped: [] };
    if (!(await confirm(pre))) return { refused: ["live dispatch not confirmed (type y to dial)"], dialed: [], skipped: [] };
  }
  const maxDials = pre.input.config.dispatch?.max_dials_per_run ?? 25;
  const logPath = join(pre.state, "dispatch-log.jsonl");
  const done = alreadyDispatched(logPath);
  const dialed = [], skipped = [];

  for (const row of pre.input.batch) {
    let now = clock();
    if (killSwitchOn(root, pre.state, env)) { skipped.push({ contact_id: row.contact_id, why: "kill switch turned on mid-run; stopping" }); break; }
    if (dialed.length >= maxDials) { skipped.push({ contact_id: row.contact_id, why: `max_dials_per_run (${maxDials}) reached` }); continue; }
    if (done.has(`${pre.batchHash}:${row.contact_id}`)) { skipped.push({ contact_id: row.contact_id, why: "already dispatched from this batch" }); continue; }
    if (row.scheduled_at && new Date(row.scheduled_at) > now) { skipped.push({ contact_id: row.contact_id, why: "not due yet" }); continue; }
    let suppressionCheck;
    if (suppressionConfig !== undefined) {
      try { suppressionCheck = await syncSuppression({config:suppressionConfig,dncPath:paths.dnc,env,clock:()=>clock().getTime(),fetcher:suppressionFetcher}); }
      catch { skipped.push({ contact_id: row.contact_id, why: "suppression synchronization failed; stopping" }); break; }
      now = clock();
      if (killSwitchOn(root, pre.state, env)) { skipped.push({ contact_id: row.contact_id, why: "kill switch turned on during suppression check; stopping" }); break; }
    }
    let fresh;
    try { fresh = loadInputs(paths).input; } catch (e) { skipped.push({ contact_id: row.contact_id, why: `inputs unreadable mid-run (${e.message}); stopping` }); break; }
    if (suppressionConfig === undefined && fresh.config.suppression_sync !== undefined) { skipped.push({ contact_id: row.contact_id, why: "suppression synchronization enabled mid-run; restart required" }); break; }
    if (dncDropped(pre.state, fresh.dnc).length || consentChanged(fresh.ledger, pre.prepared, [row]).length) { skipped.push({ contact_id: row.contact_id, why: "DNC or consent ledger loosened mid-run; stopping" }); break; }
    // Re-check the row with the dial moment as "now", under the config loaded at the start of the run.
    const [r] = checkBatch({ ...fresh, config: { ...pre.input.config, now: now.toISOString() }, batch: [{ ...row, scheduled_at: now.toISOString() }] });
    if (!r.pass) { skipped.push({ contact_id: row.contact_id, why: r.fails.join("; ") }); continue; }
    if (suppressionCheck && clock().getTime() >= suppressionCheck.expiresAt) { skipped.push({ contact_id: row.contact_id, why: "suppression check expired during validation; stopping" }); break; }
    const correlation_id = createHash("sha256").update(`${pre.batchHash}:${row.contact_id}:${now.toISOString()}`).digest("hex").slice(0, 16);
    if (!live) { dialed.push({ contact_id: row.contact_id, correlation_id, dry_run: true }); log(`DRY RUN would dial ${row.contact_id} (${correlation_id})`); continue; }
    if (!existsSync(paths.attempts)) writeFileSync(paths.attempts, "phone,called_at,outcome\n");
    appendFileSync(paths.attempts, `${row.phone},${now.toISOString()},dispatched\n`); // reserve before dialing
    appendFileSync(logPath, JSON.stringify({ at: now.toISOString(), batch_sha256: pre.batchHash, contact_id: row.contact_id, correlation_id }) + "\n");
    if (suppressionCheck && clock().getTime() >= suppressionCheck.expiresAt) { skipped.push({ contact_id: row.contact_id, why: "suppression check expired after reservation; stopping without calling" }); break; }
    let outcome;
    try { outcome = await adapter.dial({ phone: row.phone, contact_id: row.contact_id, script_id: row.script_id, purpose: row.purpose, correlation_id, prospect: row, settings: pre.input.config.retell ?? {}, env }); }
    catch (e) { outcome = { error: e.message }; }
    dialed.push({ contact_id: row.contact_id, correlation_id, outcome });
    log(`dialed ${row.contact_id} (${correlation_id}): ${JSON.stringify(outcome)}`);
  }
  return { refused: [], dialed, skipped };
}

function arg(name) { const i = process.argv.indexOf(`--${name}`); return i > -1 ? process.argv[i + 1] : undefined; }

async function main() {
  const root = resolve(arg("root") ?? ".");
  const batchId = arg("batch");
  if (!batchId) { console.error("usage: dispatch-batch.mjs --root <repo> --batch <B-id> [--live] [--adapter <path>]"); process.exit(2); }
  const live = process.argv.includes("--live");
  const adapterPath = resolve(arg("adapter") ?? DEFAULT_ADAPTER);
  const confirm = (pre) => confirmLive({ isTTY: !!process.stdin.isTTY, env: process.env, ask: async (q) => {
    const { createInterface } = await import("node:readline/promises");
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try { return await rl.question(q); } finally { rl.close(); }
  }, rows: pre.input.batch.length, batchId });
  const out = await dispatch({ paths: defaultPaths(root, batchId), root, live, confirm, loadAdapter: () => import(pathToFileURL(adapterPath).href) });
  if (out.refused.length) { console.error("REFUSED, nothing was dialed:"); for (const r of out.refused) console.error(`  ✗ ${r}`); process.exit(1); }
  for (const s of out.skipped) console.log(`skipped ${s.contact_id}: ${s.why}`);
  console.log(`${live ? "LIVE" : "DRY RUN"}: ${out.dialed.length} dialed, ${out.skipped.length} skipped`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
