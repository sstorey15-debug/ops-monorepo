/**
 * Retell adapter for owner/dispatch-batch.mjs (the default; pass --adapter for another vendor).
 *
 * One call per dial(), via POST https://api.retellai.com/v2/create-phone-call (Retell API reference, Nov 2026):
 *  - idempotency_key = the dispatcher's correlation id, so a retry within an hour can't place a second call;
 *  - honor_internal_dnc = true, so Retell also refuses numbers on its own do-not-call list;
 *  - override_agent_id / override_agent_version pin the agent version you approved (never "latest");
 *  - metadata carries correlation_id, contact_id and purpose, so audit-calls.mjs can match every call to a batch.
 *
 * The key is your dialing key (a Retell key with Call = Edit). It is read ONLY from RETELL_DIAL_KEY in the
 * environment of the one dispatch command (e.g. `op run -- node owner/dispatch-batch.mjs ...`), never from a file
 * and never from a shell profile, so agent sessions don't inherit it. Settings come from voice-config.json:
 * "retell": { "from_number": "+1…", "agent_id": "…", "agent_version": 7 }.
 */
import { prospectVariables } from './prospect-context.mjs';
export const RETELL_API = "https://api.retellai.com";
export const KEY_ENV = "RETELL_DIAL_KEY";

export function checkSettings(s = {}) {
  for (const k of ["from_number", "agent_id", "agent_version"]) if (s[k] === undefined || s[k] === "") throw new Error(`voice-config.json needs retell.${k}`);
  if (typeof s.agent_version === "string" && /latest/.test(s.agent_version)) throw new Error("pin agent_version to the number you approved, not latest");
  return s;
}

export function buildRequest({ phone, contact_id, purpose, script_id, correlation_id, prospect }, s) {
  return {
    from_number: s.from_number,
    to_number: phone,
    override_agent_id: s.agent_id,
    override_agent_version: s.agent_version,
    idempotency_key: `kit-${correlation_id}`,
    honor_internal_dnc: true,
    metadata: { correlation_id, contact_id, purpose, script_id, source: "agent-team-kit/dispatch-batch" },
    retell_llm_dynamic_variables: prospectVariables(prospect, s, contact_id),
  };
}

export async function dial(args, { fetchImpl = fetch } = {}) {
  const key = (args.env ?? process.env)[KEY_ENV];
  if (!key) throw new Error(`${KEY_ENV} is not set`);
  const s = checkSettings(args.settings);
  const res = await fetchImpl(`${RETELL_API}/v2/create-phone-call`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(buildRequest(args, s)),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { error: `Retell ${res.status}: ${body.message ?? "error"}` };
  return { call_id: body.call_id, call_status: body.call_status, agent_version: body.agent_version };
}
