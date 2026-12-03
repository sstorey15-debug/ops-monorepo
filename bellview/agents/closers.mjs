import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { lintOpenings } from "../../agent-team-kit/skills/voice-call-staging/scripts/check-launch-gates.mjs";
import { requireId } from "../operations/ingest.mjs";

export const sharedSources = [
  "bellview_voice_closer_sales_training.md", "product-knowledge.md", "compliance.md",
  "objection-handling.md", "checkout-process.md", "call-dispositions.md",
];

const sharedRuntime = readFileSync(new URL("runtime-knowledge.md", import.meta.url), "utf8");
const draftCatalog = JSON.parse(readFileSync(new URL("closer-drafts.json", import.meta.url), "utf8"));


export function createScriptDrafts(opening) {
  const purpose = opening?.purpose_phrases?.[0];
  if (opening?.business_name !== "Bellview Continuing Education" ||
      typeof purpose !== "string" || !purpose.trim() || /[\r\n`]/.test(purpose) ||
      !/^\+[1-9]\d{7,14}$/.test(opening.callback_number ?? "") || opening.recording_mode !== "recorded") {
    throw new Error("Draft generation requires reviewed Bellview opening settings for recording and transcription");
  }
  const fixedOpening = [
    `Hi, this is an AI assistant calling for Bellview Continuing Education about ${purpose}.`,
    "This call is recorded and transcribed.",
    "You can say stop at any time or ask for a person.",
    "Is it OK to continue with the call being recorded and transcribed?",
  ];
  const control = draftCatalog.templates.find(template => template.variant === "A").script;
  return Object.fromEntries(draftCatalog.templates.map(template => [
    template.scriptVersion,
    [
      "# Bellview script " + template.scriptVersion,
      "```opening",
      ...fixedOpening,
      "```",
      "",
      "# Control",
      control,
      "",
      "# Assigned change",
      template.variant === "A" ? "Use the control as written." : template.script,
      "",
      "When ending a live conversation, give the approved human support number " + opening.callback_number + ".",
      "For a machine, hang up without speaking. Never promise a callback unless the handoff is confirmed.",
    ].join("\n"),
  ]));
}

export function compileCloserDrafts({ bindings, sources, scripts, opening, retentionDays }) {
  if (bindings.length !== 3 || new Set(bindings.map(binding => binding.id)).size !== 3 ||
      new Set(bindings.map(binding => binding.variant)).size !== 3) throw new Error("Three independent A/B/C closer bindings are required");
  const knowledge = [...sharedSources, "sales-script-a.md"].map(name => {
    if (typeof sources[name] !== "string" || !sources[name].trim()) throw new Error(`Missing knowledge source ${name}`);
    return sources[name];
  });
  const sourceFingerprint = createHash("sha256").update(JSON.stringify(knowledge)).digest("hex");
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1 || retentionDays > 730 || !opening?.callback_number ||
      !["off", "recorded", "transcribed"].includes(opening.recording_mode)) throw new Error("Missing reviewed call opening or Retell retention settings");
  return bindings.map(({ id, version, variant, scriptVersion, voiceId }) => {
    for (const value of [id, version, scriptVersion, voiceId]) requireId(value, "draft configuration identity");
    if (!["A", "B", "C"].includes(variant)) throw new Error("Unknown sales script variant");
    const draft = draftCatalog.templates.find(template => template.variant === variant && template.scriptVersion === scriptVersion);
    const script = scripts[scriptVersion];
    if (typeof script !== "string") throw new Error("Missing versioned voice script");
    const problems = lintOpenings({ opening, approved_scripts: [scriptVersion] }, () => script);
    if (problems.length) throw new Error("Voice opening did not pass the kit lint");
    const beginMessage = /\`\`\`opening\s*\r?\n([\s\S]*?)\`\`\`/.exec(script)[1].trim();
    const prompt = [
      "# Role and Objective",
      "You are a Bellview Continuing Education AI assistant. Use the approved CE sales flow after the fixed disclosure and a clear yes.",
      "# Honesty Rules",
      "Use approved product facts only. Guide the prospect to BellviewCE.com so they can complete their own checkout. Never request payment card data, send a purchase link, or start a payment. A customer's report of payment is unverified.",
      "# Conversation Flow",
      "Use the assigned script below. Speak briefly. Ask one question at a time. If the person asks for a human, give the approved human callback path and end politely.",
      "# Opt-out and Safety",
      "Honor stop requests immediately, including during the opening. End without persuasion. If the person declines processing, the recipient is wrong, audio stays unclear, or a machine answers, close per the approved script.",
      "# Assigned Script",
      script,
      "# Bellview Knowledge",
      sharedRuntime,
    ].join("\n\n");
    const llm = {
      start_speaker: "user", begin_message: beginMessage, general_prompt: prompt,
      general_tools: [{ type: "end_call", name: "end_call", description: "End after the approved closing or an immediate stop request." }],
    };
    return {
      id, version, variant, scriptVersion, status: "draft", sourceFingerprint, hypothesis: draft?.hypothesis ?? null,
      fingerprint: createHash("sha256").update(JSON.stringify([id, version, scriptVersion, llm, voiceId, retentionDays, sourceFingerprint])).digest("hex"),
      llm,
      agent: { agent_name: id, voice_id: voiceId, response_engine: { type: "retell-llm" },
        voicemail_option: { action: { type: "hangup" } }, data_storage_setting: opening.recording_mode === "off" ? "basic_attributes_only" : "everything_except_pii",
        data_storage_retention_days: retentionDays, enable_signed_url: true },
    };
  });
}
