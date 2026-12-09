# Decisions: re-scoping to the goal (drift audit, 2026-11-29)

> Goal: a merged, repeatable agent-lane kit plus its voice-agent workflow, in one private GitHub repo that connects
> to Google AI Studio for the GUI and integrations, then exported cleanly for the friend's project.
> Design stance: the user trusts their agents. Keep only safeguards that protect real people and money (dialing,
> sending, publishing, payments); drop what exists mainly to contain the agents.
> Method: an agent-team audit (teammates scope-cutter, safety-keeper, adopter) that argued each item by message
> until they agreed; inventory in `audit/drift/inventory.md`. Test for keeping a safeguard: would an honest agent
> making an ordinary mistake otherwise call a real person or move money without the owner?

---

## REPO-001 — The podman VM and every "contain the app" measure are cut

**Status:** final

**Decision:** Cut the podman VM use (stopped; the VM itself is the owner's and was left in place), and every item
from the AI Studio round table that exists to contain generated code: the local container sandbox, the local
token/host guard, harness-from-main, image-from-main, the `pull_request_target` allowlist, and the wording lint.
PII redaction is parked (REPO-009).

**Why:** the VM was started only for the round table's container sandbox, which came from its simulated security
seat assuming hostile generated code. It came neither from the friend's needs nor from anything the goal names.
The adopter checked whether it leaked in from the owner's reserved-VM setup: the VM predates this work and the
friend's project needs nothing like it. The scoped Retell key (Call = No Access) already makes it impossible for
the app to dial, sandbox or not.

**Dissent:** none. All three teammates cut it independently.

**Reopen if:** the app is ever given a key that can dial, send, publish or pay.

---

## REPO-002 — Signatures and the hidden owner zone are cut; three small people-protecting pieces stay

**Status:** final

**Decision:** Cut the ssh signatures, `approve-batch` signing, hash binding, `allowed_signers`, and the hidden,
linted owner zone (kit MERGE-018). Keep: (a) the dialer's dial-time re-check, kill switch, idempotency and
reserve-before-dial (unchanged); (b) an unsigned check that the DNC list only grows and consent rows don't
change since the batch was prepared: the dialer unions the live DNC into an append-only copy kept outside the repo
and refuses if any number from it is missing; (c) a typed y/N confirmation at dispatch.

**Why:** signatures stop agents forging paperwork, which is containment. But (b) protects a real person from an
honest mistake: an agent that regenerates `dnc.txt` can drop someone who said stop, and the live-file re-check would
then pass the call ($500-1,500 per call). It's about 15 lines and needs no keys.

**Dissent:** scope-cutter first argued to cut everything here and moved only on (b) after safety-keeper's scenario.

**Reopen if:** a second person (or an agent the owner doesn't trust) gets write access to the repo.

---

## REPO-003 — The dialing key is never on disk in the repo, and preferably not on disk at all

**Status:** final

**Decision:** The Retell key that can place calls (Call = Edit) is injected at dispatch (an env var for that one
command, e.g. from a password manager with `op run`), or the owner dials from Retell's own batch UI. Never in the
repo, never exported in a shell profile, never in AI Studio or the app.

**Why:** the repo syncs to GitHub and AI Studio, and a key file under the user's account is readable by anything
running as the user. The adopter's "no key on disk" replaced scope-cutter's "plain owner folder".

**Dissent:** scope-cutter preferred a plain folder outside the repo for convenience; conceded.

**Reopen if:** the owner's password manager can't inject env vars, or Retell offers per-batch tokens.

---

## REPO-004 — The scoped Retell key is the main anti-dial control; the hook becomes permission deny rules

**Status:** final

**Decision:** Keep the Retell key for agent sessions and the app with Call = No Access. Replace the `voice-guard`
hook (endpoint allow-list, shell patterns, unlisted-server blocking, test-number checks) with built-in permission
deny rules, about ten lines per tool: Retell create-call, Gmail send/reply/forward, Twenty send_email/send_campaign,
and any publish or payment tool. In Codex: per-server `disabled_tools` in `.codex/config.toml` (confirmed in the
Codex source, `codex-rs/config/src/mcp_types.rs`). Cut the linter rules that police agents (strict sandbox, owner
zone hidden, Codex network off, unlisted-server RED); network-off would break a Codex user on day one.

**Why:** key scope covers dialing but not sending, and Gmail and Twenty send tools are really loaded in these
sessions, so an honest agent could send instead of draft. Deny rules are what each tool already provides.

**Dissent:** none after the exchange; safety-keeper's case for the send deny rules was accepted by both others.

**Reopen if:** a send, publish or pay tool appears that the deny lists don't name.

---

## REPO-005 — The voice workflow keeps its people-protecting core; the rest is parked

**Status:** final

**Decision:** Keep the batch validator (consent covering AI voice, DNC, callee-local window, attempt limits, v2's
floor, revocation rules, consent provenance) and the AI-disclosure opening lint. Trim the launch gates to the ones
about consent, disclosure and opt-out. Keep the post-call audit script (`audit-calls.mjs`) without a launch gate.
Cut the Retell parity check. Park the pilot design, holdout and claims guard.

**Why:** these prevent calling someone without consent, after they opted out, at night, or too often (TCPA). The
audit is kept, against the majority, because for a batch launched in Retell's dashboard it is the only check that
anything went wrong, and it already exists and is tested.

**Dissent:** scope-cutter and safety-keeper would park the audit (it detects after the fact; it doesn't prevent).

**Reopen if:** the owner never runs the audit in the first month (then park it), or launches dashboard batches
weekly (then make it a scheduled check).

---

## REPO-006 — Test and proof machinery is trimmed to what protects people

**Status:** final

**Decision:** Keep the validator and dialer tests and a short selftest. Park (out of the export) the 55-mutation
check, the stub-MCP end-to-end test and the Codex end-to-end steps.

**Why:** "gates shown to work" was met; continuing to grow proof machinery was drift. The kept tests guard the
code that stands between an agent's mistake and a real call.

Dissent solicited from safety-keeper; here is why it did not hold: it kept only tests for the code that protects
people, which is exactly the set kept here.

**Reopen if:** a kept test is found passing while the gate it guards is broken.

---

## REPO-007 — The round-table runner is parked, not exported

**Status:** final

**Decision:** Move `roundtable.mjs`, the `lane-roundtable` skill and the Claude Workflow version out of the exported
kit into maintainer-only parking. Cut the reference blueprint, source catalog and fidelity audit from the export.

**Why:** the goal doesn't name a heavyweight debate mode, and the friend won't use it in his first month; the
kit's `lane-debate` skill covers ordinary disputes. Parked rather than deleted because it is the maintainer's
working tool. The blueprint material was merge input and its job is done.

**Dissent:** all three teammates said cut outright; parked by the lead because deleting it gains nothing and the
maintainer uses it.

**Reopen if:** the friend asks for multi-party debate, or the maintainer stops using it.

---

## REPO-008 — App guards slimmed to two rules; protected-paths and CODEOWNERS cut

**Status:** final

**Decision:** The app boundary check keeps two rules: no keys in browser code, and no dial/send/publish/pay code
paths. Cut the `tel:`, exec, kit-import, public-bind and Retell-only-via-adapter rules, the protected-paths check
(main-by-PR covers it) and CODEOWNERS (one owner). Keep branch protection on `main`, the `ai-studio` branch,
gitleaks and the slimmed selftest in CI. Keep the read-only Retell gateway and the gates bridge as AI Studio's
building blocks, minus the bridge's kill-switch write.

**Why:** a leaked key lets someone else dial or spend, and a send/pay code path reaches people or money; the other
rules police the app's code style rather than protecting anyone.

**Dissent:** the adopter wanted about five rules and parked the gates bridge; conceded on the rules, outvoted on the bridge.

**Reopen if:** the app is given any credential beyond the read-scoped key.

---

## REPO-009 — PII redaction is parked behind a trigger

**Status:** final

**Decision:** No redaction machinery now. The first time transcripts or consent rows could reach the app or AI
Studio, add "fixture or synthetic data only" to the system instructions and the brief, and revisit.

**Why:** today the app sees no personal data (it's git-ignored and local); building redaction for data the app
doesn't have is ceremony.

Dissent solicited from safety-keeper; here is why it did not hold: it named the trigger itself (the first time
real data could reach the app), which is what this parks behind.

**Reopen if:** any real phone number, transcript or consent row can reach the app, its logs, or Gemini.

---

## REPO-010 — Docs: keep what AI Studio and the owner use; the export carries none of the owner's

**Status:** final

**Decision:** Build a short AI Studio brief, the system-instructions text, and a one-page runbook (dispatch, kill
switch, export). Park the API contract. Keep the AI Studio research, AGENTS.md and the owner checklist in the repo,
out of the export. Cut the skills log. The export excludes: CODEOWNERS and the repo name, `maintainer/`,
`audit/roundtables/`, `docs/OWNER-CHECKLIST.md`, `merge/`, `reference/`, and "owner's dialer" wording (it becomes
"your dialer").

**Why:** the brief and system instructions are how AI Studio gets its rules (it reads no repo files); everything
else listed is the maintainer's record, not the friend's tool.

**Dissent:** scope-cutter wanted to keep the API contract; conceded that without it AI Studio loses only a
machine-checkable route list.

**Reopen if:** AI Studio's output keeps drifting from the brief's endpoints (then add the contract back).

---

## REPO-011 — AI Studio findings and repo shape

**Status:** final

**Decision:** The app lives in the `app/` subfolder. Link AI Studio while the repo's default branch is
`ai-studio`, then set the default back to `main`. `main` is protected (PR plus CI); `ai-studio` is not protected.
Changes go from `ai-studio` to `main` only by PR with green CI. `AGENTS.md` is AI Studio's instruction channel;
the system-instructions text is no longer needed. The protected-paths check and CODEOWNERS stay cut.

**Why:** the Lead tested AI Studio live on 2026-11-29 (`docs/ai-studio/research-2026-11.md`, Tested verdicts).
Subfolder import works and preserves every file. Sync targets the default branch at link time, there is no PR
flow or branch picker, and protection on the target blocks the push. AI Studio's agent reads and obeys AGENTS.md.
Sync resolves conflicts by keeping one whole file, so it can replace files outside `app/` on `ai-studio`. It
cannot bypass `main`'s PR and CI, so a paths check adds nothing that the PR review does not already give.

**Dissent:** safety-keeper (asked directly, 2026-11-29) did not object and agreed to keep protected-paths and
CODEOWNERS cut, on one condition, adopted here: the two people-safety pieces must live outside the repo, where a
whole-file sync can't reach them. (1) The send/dial/publish/pay deny rules go in user-level agent settings, not
the repo's `.claude/settings.json`. (2) The owner's dialer, with its "DNC only grows" check, runs from the owner
folder outside the repo. Otherwise a large `ai-studio` sync PR could drop either one while CI stays green.
Lead's ruling: (1) accepted. The deny rules live in user-level agent settings (`~/.claude/settings.json` and
`~/.codex/config.toml`). The kit ships them as examples only, so a sync can't remove them. (2) Partly accepted.
The dialer stays in the repo at `agent-team-kit/owner/`, because a sync can't reach `main` without a PR. Its
append-only DNC copy (`~/.voice-dialer/`) and its key (env only) already live outside the repo. The owner runs it
from an up-to-date `main` and checks `git log -1 -- agent-team-kit/owner` before each dispatch.

**Reopen if:** AI Studio adds a branch picker or a PR flow, it starts editing files outside `app/`, a deny rule
is found only in repo settings, or an `ai-studio` PR touches `agent-team-kit/owner`.

---

## REPO-012 — Living with AI Studio's sync: exec bits, lockfiles and commit email

**Status:** final

**Decision:** CI and docs call repo scripts through `bash`/`node`, never directly, because AI Studio's sync drops
the executable bit on every file it pushes. The export's redaction scan exempts lockfiles from its GitHub-repo-URL
rule only (they list public npm packages' source repos); every other rule, including emails, tokens and the private
denylist, still applies to them. `main`'s three earliest commits still carry the owner's old primary email; a
rewrite was prepared but not pushed, because force-pushing `main` needs the owner's own hand. The private repo
keeps them; the friend export starts a fresh history and never contains them.

**Why:** the first live sync turned CI red (exit 126) without any real change, and the first export of the built
GUI failed on public package URLs. Both are side effects of tools, not risks to people.

Dissent solicited from gui-reviewer; here is why it did not hold: it first read the exec-bit change as AI Studio
editing outside `app/`, then withdrew that after comparing against the merge base.

**Reopen if:** AI Studio starts preserving file modes, or a lockfile is found carrying a private repo URL.

---

## REPO-013 — The end user sets his own policies; the gate checker fails closed again

**Status:** final

**Decision:** Designed for the friend's jobs (`audit/ux/jtbd.md`): reminders, call-backs to people who asked, safe
changes, stop-and-see, and agents that prepare but never dial. (1) `agent-team-kit/policies/catalog.json` is the one
source for every policy he controls (who, when, consent, content, approval): question, default, first/second/third
-order consequences, who it protects, and the floor. `scripts/setup.mjs` walks it, shows the consequences at the
point of choice, saves only after a review, and only tightens rules; loosening needs a lawyer's written confirmation
and a hand edit. `POLICIES.md` is generated from the catalog, and tests fail if the catalog's floors drift from the
validator's. (2) REPO-004 is reopened narrowly: `check-tool-gates.mjs` fails on any configured MCP server the gates
file doesn't list, and on any dialing-credential name in agent config. (3) Agents place no calls, test calls
included; the owner test-calls from Retell's dashboard. Exactly two key names remain: `RETELL_READ_KEY` and
`RETELL_DIAL_KEY`. (4) One start path for a Codex user in the root README; deny rules live only in user-level files.

**Why:** the first-time walk (`audit/ux/first-walk.md`) found the checker gave PASS for an unlisted Gmail server and
for the real dialing key on an agent's server: REPO-004's own reopen trigger. It also found policies scattered across
one JSON file with no consequences shown, and three answers to "where do the Codex rules go".

Dissent solicited from safety-fixer and docs-simplifier; here is why it did not hold: safety-fixer proposed keeping
agent test calls (a `retell_test` server and a third key, `RETELL_TEST_API_KEY`, gated by a per-call prompt);
rejected because no job needs an agent to dial, and a key that can dial in agent config is what the checker now
refuses. docs-simplifier first kept the profile as an "advanced" option; cut for the same reason.

**Reopen if:** the second walk finds a policy he can't find or understand, the friend needs an agent to place test
calls, or a send/dial tool reaches an agent while the checker passes.

---

## REPO-014 — Bellview processing and read-only reports

**Status:** pilot

**Decision:** Keep Bellview source material and operational code in the fork's Bellview layer. Preserve the existing harness, scope the new processor to Retell and Stripe exports, and use a private persistent SQLite store on one machine for validated records and QA. Show approved aggregate reports inside the existing console. Use deterministic Checkout references and leave unmatched records unattributed.

**Why:** Vendor exports support a synthetic rehearsal with no new hosted service or write credentials. The existing app boundary excludes dialing, sending, publishing, and payments. The app can consume a narrow report payload without access to payment credentials or transcripts.

**Dissent:** Export processing is easier to operate safely during a pilot, but manual handoff can leave reports stale and makes retries depend on a scheduled operator workflow. A narrowly scoped pull worker provides fresher data at the cost of a credential, monitored job, and authenticated runtime. The pilot preserves timestamps and observation history so a worker can use the same importer later.

**Reopen if:** approved Retell event delivery or read scopes are verified and report freshness requires automated pulls, the intended host lacks persistent disk, concurrency exceeds one host, or an approved checkout change needs a separate integration decision.


## REPO-015 — Native Bellview conversation flow with test-only API deployment

**Status:** one unpublished test agent deployed December 1, 2026; corrected artifact vendor retest blocked by exhausted Retell credits.

**Decision:** Compile the Bellview integration branch's sales/QA Markdown into native Retell conversation-flow nodes under `bellview/retell/`, preserving section hashes, stable editor coordinates, immutable A/B/C differences and canonical dispositions. Keep deployment outside the read-only app. Read `RETELL_API_KEY` only from runtime; use official SDK types and endpoints. Create/update only one owned unpublished test agent by default. No phone-call, publication, messaging or payment capability is added. Run native vendor simulations against the exact flow version before any later publication.

**Why:** The existing adapter generates single-prompt LLM drafts. The requested visual flow needs native nodes/edges and reproducible API deployment. Selected current Markdown methodology/product sections compile directly into prompts; curated transition instructions and cross-file price validation exclude conflicting historical examples. The manifest preserves exact section provenance. Paid outcomes continue through authoritative Stripe reconciliation, never customer assertions.

**Dissent:** A prompt-only disposition and global FAQ were simpler, but adversarial review found lost terminal outcomes and a pre-consent FAQ path. Native outcome extraction and a consent variable now control those paths. Immediate live suppression remains an external integration prerequisite; recording a DNC disposition alone is not presented as production suppression.

**Validation and recovery:** Read-only authentication succeeded. Current official OpenAPI validation and remote native-flow readback passed. The exploratory 211-case simulation produced 125 passes, 65 failures and 21 errors; fixes were deployed, but Retell then returned HTTP 402 with exhausted credits. The corrected draft is not certified for production. Exact artifact approval, immutable local snapshots and tested rollback preserve owner control. No existing agent, number binding, publication or call was changed.

**Error-fix review (December 1, 2026):** The failed synthetic transcripts justified static safety endings, a separate pre-consent identity route with staff handling, stage-preserving interruption exits, and explicit global-return exclusions. A fresh adversary identified conflicting security routing, missing goodbye exits and staff-consent leakage; all were corrected with regression coverage. Native tests now use stage-specific fixtures, retain completed results, serialize with deployment and stop on the first billing rejection. Definitive simulation HTTP 402/429 rejections preserve definitions; uncertain network writes still block retries. Version 1.1.1 passed 33 flow tests, 46 repository guards, official schemas and unpublished-draft readback. The focused behavioral preflight again returned HTTP 402; no behavioral pass is claimed.

**Offline validation:** After the owner paused paid testing, add a network-blocked local route suite and private historical-result triage. Explicit fixture choices exercise native edges and fixed control values; they do not emulate LLM condition selection. The 120 local tests and SDK/OpenAPI checks pass on the deployed artifact without changing its payload. Retain every original vendor verdict, including 21 loop errors and three disputed evaluations. Future billable work requires an approved purpose, cost estimate and spending cap.

**Local model pilot:** The owner authorized local model setup and testing. Use downloaded Qwen3 4B through localhost Ollama with cloud features disabled; preserve complete draft instructions, model/version/digest and per-case timings. Expected destinations stay outside model input. Five of six routing choices matched; one FAQ goodbye lost the website-directed stage, and a generated support reply needs wording review. Four endings were supplied by compiled static text. Keep these as local approximation findings, not Retell verdicts, and leave the deployed draft unchanged. The harness has no remote endpoint, SDK or cloud fallback. Its five mock-based checks bring the offline suite to 125 tests.

**Matched local script comparison:** At the owner's request, compare existing A/B/C with four identical synthetic histories each and three separately reported direct-offer generations. Qwen3 4B matched 6/12 routes with no execution errors; each variant stayed in qualification on offer entry and lost the website-directed FAQ-goodbye stage. Support routing matched but wording remained problematic. Direct checks reproduced A/C closing styles; B skipped recap confirmation. Preserve all findings without choosing a conversion winner or changing any draft payload. The 21 inference requests stayed on localhost with cloud disabled and no Retell requests. Five new harness checks bring offline validation to 130 tests; repository guards and official schemas pass.

**Local shared-routing/support candidate:** Keep version 1.1.2 local and leave deployed 1.1.1 untouched. Clarify same-prospect qualification carryover and interruption goodbye stages, remove competing sales examples from qualification, and constrain terminal support wording. Independent source review passed; behavior remains mixed. The original four local cases improved from 2/4 to 4/4 routing matches. Final evidence covers 7/8 routes: three freshly rerun and five with byte-for-byte identical routing inputs. The transferred prospect still inherited staff facts and received an unsupported claim; requested support email was still omitted in a separate direct-generation check. Preserve these as open failures, not production passes. All 131 offline checks, 46 repository guards and official schemas pass. All 33 inference requests in this task ran locally; no Retell, deployment or cloud-model requests were made.

**Local transfer/email correction (1.1.3):** Give transferred recipients separate fresh qualification checkpoints and clear recipient consent/category on transfer. Prompt-only license routing continued to infer staff facts, so use native enum extraction from the latest answer followed by a deterministic branch; unknown categories end at static support. The remaining four questions allow one clarification. Requested business email has its own static ending; opt-out and safety remain higher priority. A fresh reviewer caught missing global instructions in the local extraction approximation; full-context extraction then passed both contrasting cases. Final evidence covers 9/9 component cases: two fresh routes/extractions and seven retained only after matching previously recorded request hashes and spoken inputs. Original failures, outdated-fixture diagnostics and truncated/cancelled reasoning attempts remain private. The 150 offline checks, 46 repository guards and schemas pass. Save the unapproved script privately; leave deployed 1.1.1 and the separate B recap finding unchanged. Zero Retell/cloud-model requests, deployment or calls; this is not call-readiness certification.

**Owner-directed conversation update (1.1.4, December 2, 2026):** Introduce the agent as Stephen Storey with Bellview; retain the recording/transcription notice but remove consent questions and opening AI identification. Answer direct AI questions truthfully and prohibit invented human credentials or experiences. Explain all three verified bundle options and let the current prospect choose; remove license-category interviews and extraction. Keep fresh transferred-recipient CE/purchase discovery and avoid inheriting staff choices. DNC takes priority over simultaneous email/support requests, records the disposition and request note, then hangs up. This records review evidence; it does not implement live suppression. Use stephen@bellviewce.com for requested contact information. Independent source review passed after correcting obsolete examples, re-asks and analysis descriptions. The local artifact has 82 nodes, 208 transitions and 19 global entries; 151 offline checks and official schemas passed. Preserve the earlier 18/24 routing result and interrupted journeys under their original inputs. New bundle-choice routing and journey checks use local Qwen only; their reports distinguish route outcomes from generated-wording review. Leave deployed 1.1.1 unchanged. No billable Retell action is authorized by this work.

**Bundle clarification and operational audit (December 2, 2026):** A vague yes after the catalog explicitly routes to a static choice-or-questions clarification. A general request for questions then asks what they would like to know; documented facts and unsupported eligibility take separate routes. Fresh source review passed, as did 153 offline checks and 130 synthetic kit/operations checks. These are not model or live-suppression passes. Read-only inspection of the owned unpublished Retell draft found no webhook and no tools. The checkout has no configured live DNC list or callback destination; live event delivery, persistent suppression and callback cancellation remain blocked pending identification of the owner’s live system. No calls, paid Retell tests or remote mutations occurred.

**Lead-agent verification (December 2, 2026):** Delegated source review, live webhook discovery and synthetic operational audit without Retell inference. The publicly reachable Sites webhook rejects unsigned requests and its D1 inbox contains a test call_started event with six deliveries. This is a separate implementation from the Node receiver in webhook branch 047d51d; its 23 synthetic tests, including durable DNC file to owner preflight refusal, do not prove live Sites suppression. The live endpoint’s earlier sign-in-gate diagnosis is stale. Current source fixes clarify vague bundle agreement and prioritize eligibility verification; 154 offline checks, 133 operations/kit checks and 46 repository guards pass. Fresh local Qwen broad/journey testing is in progress under a new evidence directory. Callback cancellation and live downstream suppression remain unverified until the actual worker and dispatch integration are traced.

**Live receiver follow-through candidate:** Inspected the actual Sites worker at cff4992 and confirmed receipt-only storage with first-payload deduplication. Prepared and saved Site version 3 at be594e9: atomic minimal event revisions, monotonic scoped DNC records, fixed request note, trusted agent bindings and owner-only aggregate status. Ten Miniflare/SQLite tests and production build passed. The known unpublished Bellview agent is test-only; no production binding or calling-system consumer is enabled. This is opt-out storage, not proof of enforced dialing exclusion or callback cancellation. Source is in the Site repository; no Retell credits were used.

**Reopen if:** vendor simulations expose transition failures; the Retell schema changes; live suppression, verified payment, support routing or missing product facts become available; or the original private training transcript changes the methodology review.

## REPO-016 — Signed suppression checks for the owner dialer

**Status:** implemented and synthetically verified; actual owner calling host and production agent binding remain unconfigured.

**Decision:** The Sites receiver provides a bounded, signed production-only suppression snapshot through a separately authenticated read-only endpoint. A dedicated sync secret authenticates nonce/timestamp requests and separately signs responses. The optional, explicitly required owner-dialer integration refreshes this snapshot before preflight and each due row, appends/fsyncs new DNC numbers without replacing existing entries, and refuses dispatch on missing configuration, authentication, freshness, completeness or readiness. Snapshot expiry is rechecked immediately before the existing adapter invocation. No new calling capability is added.

**Why:** A received webhook and an editable downloaded file do not establish that new opt-outs are consulted at dial time. Unknown/test calls cannot authorize production suppression. Missing ingestion configuration, unresolved production/unbound opt-outs and retained persistence failures keep the snapshot unready. The existing test agent stays test-only; no production binding is enabled by this work.

**Dissent:** A manual owner export would be simpler but cannot catch opt-outs between queued calls. The signed endpoint introduces secret provisioning and a network dependency; an outage intentionally pauses a configured calling pipeline. A complete storage outage that prevents recording both an event and its error remains an observability limit, not a claimed health pass.

**Validation:** Eight consumer tests and all 124 kit tests pass. Fifteen Sites tests cover actual Miniflare D1, authentication, expiry, isolation, overflow, transaction rollback, durable failure markers and replay. A cross-component synthetic check imports only production numbers and blocks unresolved opt-outs with zero calling-adapter loads. The independent review passed after tightening ingestion readiness and last-moment expiry checks. Retell inference, phone calls, and cloud-model requests are excluded from this validation. Version 1.1.5 of the local conversation candidate separately passes 157 offline checks; its fresh model journey run remains in progress, with all earlier failures preserved.

**Reopen if:** the owner identifies a different calling system or external callback scheduler, Sites source identity changes, production agent bindings are approved, delivery failures require reconciliation, or a live end-to-end suppression check reveals a gap. Callback rows are blocked from dialing, not deleted or represented as cancelled.

## 2026-12-03 — Bound checkout speech to observed customer progress

**Status:** local candidate 1.1.6; unpublished and not approved for dispatch.

**Decision:** Replace generated bundle observation, selection, terms/readiness, private-payment and error clarification with fixed speech. Preserve direct advance when the prospect has already selected their chosen bundle and opened checkout. Distinguish actual submitted-payment reports from future intent and keep combined future-contact opt-outs highest priority.

**Evidence:** The preserved 1.1.5 local run matched 5/6 journey routes with 22 local requests and no inference errors, but invented UI/phone enrollment, omitted material terms, and falsely confirmed enrollment after misrouting an actual payment report. Its broad stage was intentionally skipped before inference; these findings remain failures.

**Validation:** Independent source review passed; 164 offline tests and SDK/OpenAPI validation passed. Nine new local model probes cover chosen/selected bundles, terms/readiness, actual versus future payment, and combined opt-outs. Critical payment probes run first and stop further testing on failure. Generated payment-pending and ending speech still require fresh behavioral review. Offline tests do not certify model behavior or call readiness. No Retell or cloud inference is authorized.

**Tradeoff:** Fixed questions reduce unsupported checkout details, but the local model must still recognize context and route correctly; no fixture label or forced transition substitutes for that evidence.

## 2026-12-03 — Distinguish visible bundle from opened checkout

**Status:** unpublished local candidate 1.1.7; fresh model checks in progress.

**Decision:** Require an affirmative checkout-open report to bypass bundle selection, and an actually visible chosen option to request selection. Missing/unfamiliar bundles and unresolved fit questions require support even when a checkout page is open. Retry wording uses stage descriptions, preserving bounded remapping.

**Evidence:** Candidate 1.1.6 passed all six critical payment probes but failed four of twelve other checks: both seeds confused visible option with opened checkout and missing option with selectable product. All 18 requests completed without execution errors. Full journeys and broad regression were held. No failed input or expected destination changed.

**Validation:** Fresh independent source review and all 164 offline checks passed. Added a model probe for open checkout with an unresolved eligibility question. Behavioral and voice readiness remain unproven; no Retell/cloud inference or calling is authorized.

## 2026-12-03 — Personal fit questions need no special keywords

**Status:** local candidate 1.1.8; unpublished, fresh model testing underway.

**Decision:** Personal/particular-license eligibility questions go directly to support without requiring explicit words such as verify or guarantee. General verified catalog/process questions retain their answer path; a final-exam question provides a contrasting model probe.

**Evidence:** Candidate 1.1.7 corrected both earlier bundle-routing failures in both seeds and matched 9/10 focused routes. One opened-checkout plus unusual-license question chose product_question instead of support. Ten local requests completed without execution errors; subsequent stages were held. The failed input and expected destination are preserved.

**Validation:** Independent source review, 164 offline tests, and SDK/OpenAPI checks pass. An existing structural assertion was updated to match the clearer condition wording; behavioral expected destinations were not relaxed. Critical eligibility/general-product contrast runs before remaining controls and full journeys. No Retell/cloud inference or phone calls were used.

## 2026-12-03 — Fixed payment acknowledgement and stage-preserving ending

**Status:** unpublished local candidate 1.1.9; suffix validation pending.

**Decision:** Payment acknowledgement uses fixed customer-facing speech. Because that node inherently follows reported submission, it retains checkout/access/support exits and cannot use generic pre-checkout endings. Global DNC and safety handling remain intact.

**Evidence:** Version 1.1.8 passed 22/22 focused routes and 5/6 full conversation routes using 41 fresh local requests with no execution errors. Its pending reply leaked an internal instruction, and its final goodbye incorrectly chose UNKNOWN. Other reviewed journey wording passed. Failed artifacts remain unchanged.

**Validation:** Independent source review and 165 offline tests plus schemas pass. A reviewed private adapter may reuse actual responses only when the complete request hash and local model/runtime identity match. It preserves failures, forces fresh inference for conflicting stored responses or changed histories, and records per-request provenance. Logical/reused/fresh counts must be reported separately; inherited evidence is not a fresh model pass. Changed payment suffix and broad regression still require validation. No Retell/cloud inference or calls were used.

## 2026-12-03 — Bounded correction for false completed-CE ending

**Status:** unpublished local candidate 1.1.10; targeted regression underway.

**Decision:** Clarify payment-pending departure with native contrasting examples: payment-status acknowledgment/goodbye is CHECKOUT_STARTED, while an actual statement of completed CE coursework retains CE_COMPLETED. Keep global completed/DNC routes; add separate contrasting model probes for both legitimate outcomes.

**Evidence:** Candidate 1.1.9 retained 22/22 focused routes through exact request reuse. Its journey replay used 18 logical requests (17 exact reuses, one fresh request) and remained 5/6: the new safe static acknowledgment passed, but the fresh goodbye route falsely selected completed CE. This failure remains preserved.

**Validation:** Independent source review and 165 offline tests plus schemas pass. The next bounded same-case regression is not broad reliability evidence. Exact-input evidence reuse remains explicitly accounted for; fresh model checks cover changed pending behavior and legitimate alternative outcomes. If the same-case failure persists, report the surrogate limitation rather than claim launch readiness. No Retell/cloud inference or calls were used.

## 2026-12-03 — End checkout without an agent follow-up promise

**Status:** unpublished local candidate 1.1.11; final local evidence pass underway.

**Decision:** Use fixed conditional checkout-ending guidance. If payment was submitted, the caller waits for independent confirmation and avoids another payment while uncertain. The agent makes no claim to wait, verify payment, confirm enrollment or follow up. Native end-node behavior and CHECKOUT_STARTED disposition remain unchanged.

**Evidence:** Candidate 1.1.10 matched 26/26 focused routes (22 reused, four fresh requests) and all six journey routes (17 reused, two fresh requests). Its generated final ending still incorrectly said the agent would wait for confirmation. This wording failure is preserved despite the route pass.

**Validation:** Independent source review and 166 offline tests plus schemas pass. Fresh generated behavior is not needed for fixed speech; exact-input earlier route evidence is reused with explicit provenance. Final audited conversation replay and broad regression remain pending. No Retell/cloud inference or calls were used.

## 2026-12-03 — End second-staff transfers without asking CE questions

**Status:** unpublished local candidate 1.1.12; focused transfer retest underway.

**Decision:** Add direct staff-only exits and native contrasts to transferred need/purchase stages and their bounded retries. Require current staff identity rather than quotes/history; explicit callback requests retain followup. Apply the same exclusions to the existing transferred-staff global condition.

**Evidence:** Candidate 1.1.11 matched 26/26 focused routes and all six scenarios (four full scripted journeys, two checkpoints) using 44 identical-request reuses. Its broad regression matched 22/24 using 24 fresh requests with no errors. Both failures asked a second receptionist for CE information instead of ending staff-only. All eight broad DNC checks passed. Current scenario wording was reviewed appropriate; source failures remain archived.

**Validation:** Independent source review, 167 offline tests and schemas pass. Two new contrasting probes cover staff callback requests and actual prospects quoting earlier staff remarks. Changed transferred-state requests require fresh inference; any unaffected request reuse remains hash/model verified and explicitly accounted for. No Retell/cloud inference or calls were used.

## 2026-12-03 — Preserve explicit staff callback requests after transfer

**Status:** unpublished local candidate 1.1.13; production readiness not established.

**Decision:** Add an explicit callback edge and curated native callback contrast to transferred need/purchase stages and their retries. Staff identity alone cannot override a request for later contact. DNC retains highest priority; follow-up remains a request, not a booked or guaranteed callback.

**Evidence:** Candidate 1.1.12 matched 26/28 broad probes (14 reused, 14 fresh), with both staff-callback seeds incorrectly ending as receptionist. Those failures remain preserved. The initial 1.1.13 local attempt was cancelled after a missing native-example regression was found, retaining one uncertain pending request without retry. Final corrected source uses separate evidence.

**Validation:** Independent source review, 168 offline tests, 46 repository guards and boundary check passed. Focused transferred-staff contrasts 8/8; 8 fresh local requests, 0 exact reuses. Full current-artifact broad/journey suite not rerun; no Retell/audio certification. No paid Retell, cloud inference, calls or Stripe actions were performed.

## 2026-12-03 — Reconcile Markdown training and QA with current conversation rules

**Status:** reviewed training revision; unpublished local candidate 1.1.14.

**Decision:** Align the sales script, shared methodology, objection handling, product checklist, compliance wording, QA references, dispositions, checkout conversation guidance and manifest. Use Stephen Storey with the existing recording notice and no permission question or unsolicited AI introduction; answer AI questions truthfully. Explain three bundles and confirm the prospect's choice without a license interview, clarify vague agreement, protect prospect information from gatekeepers, exclude unapproved competitor claims, require accurate exam statements, and distinguish callback requests from verified bookings. Preserve immediate DNC termination and notation. Financial instructions, calling authorization and release-evaluation requirements are unchanged.

**Validation:** Independent Markdown review passed. Regenerated local A/B/C artifacts and source provenance; 168 offline tests, schema checks, 46 repository guards and the app boundary check passed. No routing topology changes. No model inference, Retell requests, calls, Stripe actions or deployment. Prior 1.1.13 behavioral evidence is preserved under its original fingerprint and does not certify this revised artifact.

## REPO-017 — Authoritative owner dialogue with existing-agent synchronization

**Date:** 2026-12-08

**Decision:** Preserve the December 8 owner script verbatim as a versioned Markdown source and adapt its dialogue in the existing native Retell compiler. Correct automated identity and product claims from current product knowledge, retain the conversational CE inquiry/close, and add explicit receptionist/coordinator/unavailable/callback paths. Preserve relevant interest, current-situation, pain and timeline reasoning. Bind optional verified prospect export fields through the existing owner batch adapter and retain callback information in the existing reviewed SQLite call records. Use flow-only synchronization for the four existing draft agents, with complete private before/after snapshots and exact configuration readback.

**Why:** The owner explicitly requested implementation and Retell synchronization while preserving voices, phone numbers, webhooks and analytics. The generic create/update deployment path would overwrite agent settings or create duplicate agents when its state is absent. A dedicated existing-resource update changes only dialogue and preserves other configuration. The original source's exact ethics hours, no-exam claim, human insurance experience, emailed-link delivery and completed enrollment cannot be asserted by the actual agent or available backend.

**Dissent:** Speaking every source line verbatim would preserve wording but contradict verified product facts and the owner's accurate-identity/backend-confirmation requirements. A new CRM or callback scheduler would expand scope unnecessarily. The current repository consumes approved CSV prospect exports; no direct upstream database connector or credentials are configured. Keep that limitation explicit, use validated dynamic fields, and never fabricate missing renewal context or booking success.

**Validation and recovery:** Offline graph, provenance, schema, prospect mapping, callback persistence, DNC precedence, app and repository checks precede API synchronization. Save all agent/flow configurations and phone bindings privately before mutation; retain any configured transfer destinations without adding new active routes. Compare agent settings, non-dialogue flow settings and all phone bindings after each update. Uncertain writes remain journaled for read-only reconciliation rather than blind retries. No outbound calls, messages, paid simulations or publication are part of this change.

**Reopen if:** the owner supplies the actual prospect database/export binding; a backend email, live payment or enrollment operation becomes available; verified product facts change; new model/voice behavior requires a separately authorized test; or existing-resource drift invalidates the saved synchronization plan.

## REPO-018 — Provider-neutral outbound sales guidance

**Date:** 2026-12-09

**Decision:** Remove named-provider sales scripts, review/complaint themes, dedicated node names and QA criteria. Keep the existing current-provider objection pathway using the prospect's actual needs and verified Bellview features, tuition, reporting fee and total. Preserve discovery, qualification, delivery, active listening, timeline, pain points, interest signals, AAA, the five universal closing techniques, checkout assistance and all primary dispositions. Normalize historical provider-specific objection tags into the existing general-provider category during imports.

**Why:** The owner requested a focused content cleanup without architectural changes or new sales features. General provider-preference handling is still necessary to distinguish an existing provider from already-purchased courses and to respect a satisfied prospect's refusal.

**Dissent:** Deleting all current-provider handling would remove useful qualification and duplicate-purchase safeguards. Initial inspection also found two empty subagent placeholders on Stebo. The owner's subsequent request for an identical architecture on every sales agent supersedes retaining these placeholders; REPO-019 records the reviewed common-architecture replacement and publication scope.

**Validation and recovery:** Search all repository content case-insensitively, regenerate A/B/C artifacts, validate native examples and all graph references, and run offline conversation, import and repository checks. Snapshot current drafts, prior published versions and phone bindings privately. Verify zero named-provider instructions in the corrected configuration while preserving voices, phone bindings, webhooks, models and unaffected analytics. Retain uncertain writes for read-only reconciliation. Publication is separately authorized and scoped in REPO-019; no calls or paid model tests are included.

**Reopen if:** the owner requests publication of the cleaned draft; new named-provider instructions appear; a published/draft binding changes; or a new legitimate customer need requires approved provider-neutral guidance.

## REPO-019 — Publish one common sales architecture on existing agents

**Date:** 2026-12-09

**Decision:** Apply the same reviewed variant A global prompt, 98 native nodes, transitions, editor overview and zero native subagent nodes to Stebo, Estefano, Steph and Stee. Use Stephen Storey as the fixed spoken name with an accurate automated-assistant disclosure. Preserve prospect name, renewal month/year and license-category personalization. Remove Stebo's four obsolete template transfer/end nodes, two empty subagent placeholders and stale Outreach Dialer editor note. Keep their original configuration in private backups. Update only the retired provider-specific analytics description; retain all other agent/voice/webhook/backend settings, per-agent attribution identifiers, account phone bindings and root/tag settings.

**Why:** The owner explicitly requested actual Retell API correction and publication of STEBO, then clarified that all sales agents must have the same structure, script, nodes and subagents. The earlier instruction to preserve experiment variants is superseded for these deployments: all use A, with B/C retained as undeployed future candidates. The original snapshot's generic Jordan/PeakReach wording and the retained editor note explain the visible template mismatch; the API supplies no original creator/provenance metadata.

**Dissent:** Keeping the template remnants as disconnected nodes preserves more old configuration but fails the owner's identical-architecture acceptance criteria. The two empty subagent placeholders contain no working sales instructions or transitions and are not part of the authoritative architecture. Creating new agents or rebinding phone numbers would expand scope and is unnecessary.

**Validation and recovery:** Validate the source, all conversation branches structurally, native examples, API schemas and protected integrations locally. Refresh and pin exact current draft versions because the owner may publish independently. Journal and verify every configuration stage; verify all four common drafts before publishing any. Publish each exact version in place through the official API, record the actual response status, then retrieve that published version and compare its response-engine binding and configuration. Preserve all previous published versions. An uncertain publish is reconciled read-only and is never retried blindly. Publishing is explicitly authorized here; outbound calls, purchases, phone creation and paid voice/model testing remain excluded.

**Reopen if:** an unreviewed node, note, binding, voice, webhook, analytics or root/tag change appears; publication/readback differs from the reviewed candidate; or the owner requests a different script, spoken identity or future experiment.

## REPO-020 — Separate universal operating rules from stage prompts

**Date:** 2026-12-09

**Decision:** Compile a short global prompt containing only identity, communication behavior, safety, privacy, context trust and truthful operating limits. Keep discovery, product facts, objection methods, purchase asks and checkout guidance in their existing nodes. Preserve node IDs, edges, static disclosures, dynamic variables and A/B/C purchase-ask distinctions. The existing common deployment selection from REPO-019 remains A for all four agents; this refactor does not introduce a new experiment assignment.

**Why:** The owner requested removal of duplicated and conflicting stage instructions from the oversized global prompt and a durable generator change so future deployments cannot restore it. The authoritative dialogue, the repository's sales-training document (`bellview_voice_closer_sales_training.md`), product knowledge and objection handling remain the source of node guidance. Verified facts and truthful capabilities override conflicting historical script examples.

**Dissent:** Deleting the global excerpts without auditing each destination node could lose material product, checkout and privacy safeguards. Copying all excerpts into every node would recreate the same instruction overlap. Stage-specific guidance belongs only where it is needed; universal safety priorities remain available throughout the call.

**Validation and recovery:** Regression-check global scope, retained node safeguards, variant differences, native topology and source provenance. Run offline and API schema checks. Use a fresh private synchronization journal for the revised candidate, preserve previous backups, verify each API write and protected configuration, then publish the exact reviewed existing versions under the owner's publication authorization. No calls or paid tests are included.

**Reopen if:** global scope expands to include stage scripts, authoritative facts change, or readback reveals concurrent owner changes or a protected configuration difference.
