# Bellview repository audit

Baseline: fork main at `5df6dfe50756ae36ce71725119918aae576a170a`, identical to upstream main at inspection. Development branch: `bellview/integration`. Origin is the Bellview owner's fork. Upstream was fetched for reference. GitHub verified public fork and push permission. The repository rulesets endpoint returned an empty list. Branch-protection, Actions policy, workflow permissions and secret-count endpoints returned HTTP 403 with the current integration credential.

| Requirement | Classification | Evidence and consequence |
| --- | --- | --- |
| Agent coordination, charters and role configuration | REUSABLE | `AGENTS.md:31` scopes Codex work. `agent-team-kit/README.md:34` describes optional lanes. No Bellview lanes are active. `agent-team-kit/adapters/codex/agents/` configures coding roles. A second coordination framework would be DUPLICATION. |
| Runtime prompt and script approval | REUSABLE | `agent-team-kit/skills/voice-agent-prompt/references/runtime-prompt-template.md:9` defines the prompt structure. `agent-team-kit/skills/voice-call-staging/scripts/check-launch-gates.mjs:73` requires fixed openings in approved script files. |
| Bellview knowledge, scripts, policies and rules | REUSABLE | All eleven supplied Markdown documents are integrated, including the owner-confirmed analytics revision. The original training transcript was supplied and staged privately for adversarial QA. See the manifest for product and compliance conflicts. |
| Sales purpose and consent | CONFLICT | `README.md:3` frames reminders and requested callbacks. `agent-team-kit/policies/catalog.json:32` lists the default purposes. `agent-team-kit/skills/voice-call-staging/scripts/check-call-batch.mjs:164` checks purpose and script allowlists and line 180 checks written consent by call type. A CE sales purpose needs marketing classification and purpose-specific, provable written AI-voice consent. A licensing export supplies prospect context. |
| Calling windows, attempt limits, state, revocations and DNC | EXISTING | `agent-team-kit/skills/voice-call-staging/scripts/check-call-batch.mjs:104` defines the floors and the row validator enforces local hours, matching evidence, revocations and DNC. Exact Bellview policy and supporting evidence are UNVERIFIED. |
| Owner dispatch, pinning and kill switch | EXISTING | `agent-team-kit/owner/dispatch-batch.mjs:35` checks emergency stop and line 122 enforces dispatch flow. Line 38 documents a noninteractive confirmation path. Do not use that path for Bellview. `agent-team-kit/skills/voice-call-staging/assets/retell-adapter.mjs:24` pins one agent/version per config, with script identity in metadata. |
| A/B/C routing | EXTENSION REQUIRED | The configured agent/version applies to every row even if script IDs differ. Production rotation requires a validated script-to-agent-version binding, with counsel/config attestation, gate checks and dispatch-time enforcement. Synthetic assignment can proceed independently. |
| Verdict review | REUSABLE | `agent-team-kit/skills/lane-debate/SKILL.md:11` describes independent first-pass findings and later rebuttal. Runtime QA scoring and reconciliation are MISSING in the baseline. |
| Retell operational ingestion | EXTENSION REQUIRED | `app/server/integrations/retell-read/index.ts:17` exposes three agent/LLM reads. The console currently has no call-data reader. The kit audit accepts a local Retell export. |
| Stripe and LearnWorlds | UNVERIFIED | The repository has no live fulfillment integration to inspect. A separate read-only importer can verify captures and refunds. Checkout correlation and the existing account flow require inspection. |
| Analytics, experiments and improvement loop | MISSING | No baseline deterministic sales reporting, experiment assignments, QA evidence pipeline or improvement approval records. |
| Owner UI | REUSABLE | `app/src/App.tsx:31` lists six existing views. `app/server/index.ts:18` begins the thin read-only Express routes. Keep app standalone exports and preserve these routes. Authentication for actual data is MISSING in the baseline. |
| Operational persistence | MISSING | `voice/.gitignore:1` protects call artifacts. A private single-host store is the initial ASSUMPTION. Hosting and retention are UNVERIFIED. |
| Tool boundaries and CI | EXISTING | `tools/app-boundary.json` and `.github/workflows/guards.yml:9` enforce app restrictions. The workflow itself declares read-only contents. User-level settings and live scopes need owner-environment verification. |

## Baseline checks

Node 24.22.3, npm 11.19.1, Git 2.56.1. README and app CI require Node 24. Kit CI separately uses Node 20.

| Command | Baseline outcome |
| --- | --- |
| `node --test tools/tests/*.test.mjs` | 46 passed |
| `node --test "app/server/**/*.test.ts"` | 31 passed |
| `node tools/check-app-boundary.mjs .` | Passed |
| `bash agent-team-kit/scripts/selftest.sh` | Failed before Bellview changes. The placeholder-agent error omitted the expected agent ID hint. |
| `npm ci --prefix app` | First attempt hit the sandbox's unwritable default cache. An isolated cache exposed a package-lock mismatch. |

Implement in this order: preserve the guard baseline, establish business provenance, ingest and validate private synthetic records, calculate and display aggregate data, evaluate QA and experiments, then verify vendor permissions and the approved business profile before production configuration and owner testing.
