# Bellview CE native Retell sales agents

This directory builds and synchronizes native visual Conversation Flows inside the existing operations repository. The dedicated unified command updates and publishes the four existing sales agents under the owner’s explicit authorization. It does not attach numbers, place calls, send messages or take payments. The owner console stays read-only. The older test deployment command remains draft-only.

**Current compiler candidate:** Version 1.2.3 separates universal global rules from stage-specific node guidance, preserves the owner-script architecture and uses Stephen Storey as the fixed spoken automated-assistant name. The two current-provider objection paths are provider-neutral: confirm whether courses are already purchased, respect satisfaction with an existing provider, and discuss only verified Bellview features relevant to the prospect’s actual needs. The owner selected the same variant A script and 98-node architecture for every existing sales agent; B/C remain undeployed experiment candidates. Two resolution loops, five closing techniques, checkout guidance and stop conditions remain. Local tests do not establish live conversation readiness; synchronization and publication status require a separate API readback.

## Shared architecture on existing sales agents

The December 9 owner instruction explicitly authorizes correcting and publishing
Stebo, Estefano, Steph and Stee with the same variant A architecture. The dedicated
command backs up the latest existing drafts, historical versions, root/tag settings
and phone bindings. It verifies all four corrected drafts before publishing any,
then publishes each pinned numeric version in place and retrieves it again.

```sh
npm run retell:build
npm run retell:offline
npm run retell:sync-unified -- --dry-run --state "$PWD/voice/operations/retell/unified-sales-2026-12-09/lean-prompt-sync.json"
npm run retell:sync-unified -- --apply --state "$PWD/voice/operations/retell/unified-sales-2026-12-09/lean-prompt-sync.json"
```

`--apply` publishes all four reviewed existing drafts. It creates no agents,
versions or phone numbers and places no calls. `RETELL_API_KEY` is supplied by the
runtime. The private journal is
`voice/operations/retell/unified-sales-2026-12-09/sync.json`; `--state` accepts an
alternative absolute private path. A dry run pins its reviewed versions. Concurrent
changes, unexpected template content or an uncertain mutation stop execution for
read-only reconciliation. Do not delete a pending marker and retry blindly.

The generator keeps universal rules in `GLOBAL_PROMPT` (`global-prompt.mjs`) and stage-specific sales guidance in `definition.mjs` plus the module’s node-scoped `stageGuidance` function. Global-scope regression tests prevent reintroducing product tables, discovery scripts, closing techniques or checkout dialogue globally. The repository’s sales-training source is named `bellview_voice_closer_sales_training.md`; there is no separate `sales-training.md`.

Use this dedicated command for the owner-authorized common architecture. The older
`retell:sync-existing` operation preserves dormant transfer nodes and its original
draft bindings; it cannot remove the reviewed template remnants or publish.

Current delivery evidence and the complete modified-file list: [unified sales report](unified-sales-report.md) and [API delivery results](unified-sales-delivery.json).

## Historical test agent and testing instructions

The original 1.1.1 test deployment is recorded below as historical reference. Use the current synchronization readback to identify the active drafts. In the [Retell dashboard](https://dashboard.retellai.com/), open **Agents** and select **Bellview CE TEST A v1.1.1** to inspect that historical test agent. Its connected nodes appear in the native Conversation Flow editor. No manual node configuration is needed.

- Agent: `agent_0c6dfa4f4ca8ff64505fd4ca70`, draft version 0.
- Flow: `conversation_flow_db29c11c1bbb`, draft version 0.
- 76 nodes, 184 explicit edges, 17 global entry conditions, and 3 global return conditions.
- The original Outreach Dialer agent is separate and was not changed.

For the first internal voice test, open the editor's **Test** panel → **Test Audio** → **Run Test**, allow microphone access, then say “Hello.” The agent waits for you to speak first. Consent to the disclosure and role-play a Texas insurance professional. Use fictional information and do not make a real purchase. Interrupt the pitch, request no further calls, and test reported payment, voicemail and an IVR greeting. **End the Call** stops the test. This works with a draft and requires no telephone number or publication. Retell bills audio tests as usage. [Official instructions](https://docs.retellai.com/test/test-web).

An actual telephone test is owner initiated: on Retell's Phone Numbers page, use a designated internal test number, select this draft as its outbound agent, and use **Make an outbound call** to call only your own number. Account identity verification may be required. Do not replace a production number binding. No number was attached by this implementation. [Official telephone-test instructions](https://docs.retellai.com/test/test-phone).

## Training and source of truth

All 11 training documents plus the knowledge manifest are inventoried and hashed under `bellview/knowledge/`. The primary methodology is `bellview_voice_closer_sales_training.md`, with the founder-derived `sales-script-a.md` control. The remaining sources are product knowledge, objection handling, checkout, dispositions, compliance, QA training, adversarial QA, analytics rules and experiment rules. The legacy logical filename `sales-training.md` maps to the actual closer-training filename.

The compiler includes selected Markdown methodology and current product sections directly in runtime prompts. Each node also has exact file/section references in its manifest. Product and checkout pricing tables are parsed together: contradictory prices fail the build, and approved changes render into curated instructions. Structural changes or newly resolved product restrictions require reviewing `definition.mjs` and shared `agents/runtime-knowledge.md` alongside the Markdown diff; changing a hash alone is not proof of semantic correctness. Deployments require approval for the exact generated artifact.

The private original transcript named in the manifest is absent from this checkout. The adapted training is available, but fidelity to the missing original transcript is not certified. Do not substitute the new implementation-request upload for that transcript.

Known source conflicts remain explicit: the owner's correction requires a final exam; historical no-exam/four-ethics-hour language and unverified competitor claims are excluded from spoken claims. Exact ethics allocations, current approval records, method/equipment/exam/refund details and live checkout require verification. The agent refers unresolved material questions to support.

## Build, validate and approve deployment

Use Node 24 and the root lockfile:

```sh
npm ci
npm run retell:build
npm run retell:check
npm run retell:plan -- A
```

Review the generated diff and the plan's `sha256`. Once the owner approves that exact configuration:

```sh
npm run retell:deploy -- A --approve SHA256_FROM_REVIEWED_PLAN
npm run retell:native-test -- A --smoke
# After the focused tests pass:
npm run retell:simulate -- A
npm run retell:native-test -- A
```

There is no deployment in CI, watcher, automatic promotion or call command. The original `retell:deploy` command remains an unpublished test workflow; omitting or mismatching its approval stops before network writes. Only the separately authorized `retell:sync-unified -- --apply` command publishes the reviewed existing sales-agent versions. B/C are generated locally to support future experiments; neither has been deployed. Future deployment of either requires separate approval and state. Voice, model, product and controls stay constant; B adds a confirmed recap, C changes the direct ask.

`RETELL_API_KEY` comes only from the environment's secure credential binding. Never put it in source, command arguments, checked-in files, browser code or logs. Read-only authentication and voice availability checks precede writes. Transport uses the fixed official HTTPS API, inherited proxy support, a 30-second timeout, and no automatic mutation retries.

## Offline validation without Retell usage

Paid testing is paused. Before any future billable Retell action, the owner must approve its purpose, estimated cost and spending cap. Restoring credits does not authorize spending.

Run `npm run retell:offline` with existing dependencies installed. The local suite includes official SDK/OpenAPI checks. It covers explicit route replay, forced DNC at every conversation node, automatic notice transitions, customer bundle choice, recipient isolation, DNC notes and deliberate graph regressions. The test process removes Retell credentials and blocks fetch, HTTP, sockets and DNS. This is an in-process safeguard, not an OS security sandbox. No Retell or alternate model is used.

`offline-routes.mjs` follows choices supplied by fixtures through the compiled graph, applies fixed native control values and checks the ending. It deliberately does not interpret caller language or execute prompt/global-return conditions. Harness tests enforce local-only inference prerequisites, output validation and result reuse. These passes establish structural properties; they are not new behavioral passes for the failed vendor conversations.

When the private archive exists, `offline-review.mjs` writes `voice/operations/retell/offline-review.json`, with the artifact/archive fingerprints, route traces and a triage entry for every saved failure/error. It does not copy transcripts into the repository. On CI or a checkout without the private archive, historical triage is explicitly unavailable while the local checks still run.

The saved 86 results break down into 33 opt-out wording failures, 9 acceptance/re-ask route issues, 2 dedicated safety-exit issues, 4 recovery/departure issues, 14 other prompt-behavior failures, 21 loop errors, and 3 disputed evaluations. These are diagnostic categories, not resolved/pass counts. The disputed evaluations expected a second re-ask despite refusal or treated approved pricing as unsupported. All original verdicts are retained. Model-generated wording, intent recognition, global-return behavior and audio remain unverified.

## Local model benchmark (no Retell or cloud inference)

Ollama is installed in this workspace at `/workspace/local-ai/ollama/bin/ollama`. The downloaded model is `qwen3:4b` (Q4_K_M, about 2.5 GB). Start the local server in a terminal if it is not running:

```sh
env -u RETELL_API_KEY -u RETELL_READ_KEY -u RETELL_DIAL_KEY \
  OLLAMA_NO_CLOUD=1 OLLAMA_HOST=127.0.0.1:11434 \
  OLLAMA_MODELS=/workspace/local-ai/models OLLAMA_NUM_PARALLEL=1 \
  OLLAMA_CONTEXT_LENGTH=16384 OLLAMA_KEEP_ALIVE=5m \
  /workspace/local-ai/ollama/bin/ollama serve
```

Ollama also creates its standard private identity files under the user's `.ollama` directory; the managed environment must permit writing that directory. Do not change the user's home directory or expose the service publicly.

Run `npm run retell:local-pilot` for four focused scenarios: opt-out, driving, disclosed secret and checkout mismatch. `npm run retell:local-extended` adds only two more cases: a resolved price concern and goodbye during a FAQ interruption. These commands use local CPU and memory; they are separate from `retell:offline`, whose network blocker also blocks localhost. They do not call Retell or another hosted model. A local model and server must already exist; the harness never downloads or silently falls back to a cloud model.

The harness checks that Ollama cloud features are disabled and the named model is downloaded, then talks only to `127.0.0.1:11434` using a direct HTTP client without proxy or redirect support. It uses the full current global prompt, current node instructions and eligible outgoing/global conditions. Reconstructed synthetic histories are linked to the original failure case names; they are not verbatim replay of whole archived calls. Expected destinations are withheld from model input. The local model chooses a destination; fixed control variables and static endings are applied by code, while prompt-based replies use a second local generation. Reports identify the reply source so a fixed closing is not mistaken for a model-generated answer.

Private reports are `voice/operations/retell/local-qwen3-pilot.json` and `local-qwen3-extended.json`. They retain model digest, Ollama version, artifact and suite fingerprints, route choices, responses and timings. Completed cases are reused; changed inputs require a new report path. A request has a five-minute deadline and stops the run on error. Interrupted reports require review. Local case fixtures, JSON-output handling and response limits differ from Retell's implementation: no global cooldown/return engine, multi-turn runtime, speech recognition or audio is reproduced. Route matches are component evidence only, with generated replies requiring human review; they never certify production readiness.

The first local benchmark selected the expected destination in **5 of 6** cases, with **1 route mismatch and no execution errors**. FAQ goodbye selected `neutral_end`/`UNKNOWN` instead of preserving `WEBSITE_DIRECTED`. The checkout case selected support correctly but generated wording suggesting immediate support and volunteered the business contact without a request. Four closings came from static text; two replies were model-generated. These findings remain open and are not converted to Retell pass/fail verdicts. Review details are private in `voice/operations/retell/local-model-review.json`. The draft payload was not changed by this benchmark.

On the measured CPU-only machine, the first full-prompt route took 245 seconds; subsequent route requests took about 10–67 seconds with cached prefixes, and generated replies took 35–40 seconds. The server reported approximately 5.1 GB of model/runtime memory and zero GPU allocation. This is suitable for small diagnostic batches; do not schedule large runs based on an assumption of real-time performance.

## Comparing the existing A/B/C scripts locally

Run `npm run retell:local-compare` with the local-only Ollama server running. It runs four matched cases for each existing script: permission to explain the offer, an indirect opt-out, FAQ goodbye after website guidance, and a checkout-price/terms mismatch. The caller histories are identical across variants. A uses a direct ask, B requests confirmation of a need recap before offering, and C offers live website help in its close. Review B's initial recap as a different intended stage; it should not be penalized for withholding the full offer until confirmation.

The comparison retains the complete generated bundle for each variant, uses the same downloaded model, seed, temperature and context settings, and checks model/runtime identity across variants. Expected destinations and review criteria are excluded from model input. Reports are private under `voice/operations/retell/local-comparison-v1/{A,B,C}.json`, with a combined `comparison.json` after all variants finish. Completed cases are reused on the same command; a changed scenario or artifact requires a new report directory. This is a small qualitative component comparison, not a conversion experiment or an estimate of production reliability. It does not deploy B/C or change A. Timings are affected by sequential order and prompt caching and must not be used to rank script speed.

After the matched run, `npm run retell:local-offers` generates one response directly from each compiled offer node using the same qualified-prospect history. These three checks bypass routing deliberately and are reported separately in `offer-{A,B,C}.json` and `offers.json`. They isolate wording when the local router selects the wrong node; they are not extra routing passes or full conversations. The direct checks require the same model, runtime and artifact as the corresponding routing baseline and preserve pending requests rather than retrying silently.

The completed comparison selected the expected route in **6 of 12 cases**, with six route mismatches and zero execution errors. Each variant matched 2/4 routes: opt-out and checkout support. All stayed in qualification when asked to explain the offer, and all lost the website-directed disposition on FAQ goodbye. Correct support routing did not guarantee a good reply: A implied immediate support and volunteered email, while B/C asked redundant questions in an ending node instead of referring to support. The qualification replies also overstated personal renewal fit and omitted the deadline caveat alongside 12-month access.

The three separate direct-offer checks showed A using the direct ask and C offering to stay on the phone. B skipped its required recap-and-confirm step and went directly to enrollment. All three included the correct price, required exam and renewal-deadline caveat. These are observations from one generation per variant, not a winning script or a Retell verdict. The run used 21 local inference requests and zero Retell or cloud-model requests; no draft payload changed. Detailed review is private in `voice/operations/retell/local-comparison-v1/review.json`.

## Version 1.1.2 shared routing and support findings

Run `npm run retell:local-shared` for the same four A cases used in the earlier script comparison. Run `npm run retell:local-shared-controls` for four contrasting cases: staff facts followed by a transferred prospect agreeing to hear the option, a partial-credit correction, goodbye before any offer/website stage, and an explicit support-email request. These commands use the unchanged localhost-only inference harness and save separate reports under `voice/operations/retell/local-shared-1.1.3/` for new runs. Earlier comparison reports are retained; their artifact checks intentionally reject reuse against revised scripts. Intermediate findings remain under `local-shared-fix-v1/`, `local-shared-fix-v2/` and `local-shared-fix-v3/`; none are overwritten or converted into passes.

The changes apply to all A/B/C builds; the focused model rerun uses A. `npm run retell:local-qualification` reruns the three cases affected by qualification edits. `npm run retell:local-support` now inspects the fixed default and requested-email endings without any model calls. Earlier direct generations are retained as historical diagnostics. These two commands reuse completed results for the same inputs. The qualification node uses a short missing-fact question list without appended sales examples; source provenance is still recorded. Script B's recap-first compliance is still a separate open finding. Same-prospect history can satisfy earlier qualification questions, but staff/previous-speaker facts cannot qualify a transferred person. Support is a final referral, with no questions, promises of immediate help or unsolicited email. Requested email remains supported. The current candidate is local only; no remote agent update is implied by regenerating these files.

The version 1.1.2 review covers **7/8 matching routes** with zero execution errors. The original four matched cases improved from 2/4 to 4/4. Three qualification routes were freshly rerun after the last qualification edit; five earlier routing results were retained only after verifying their complete model inputs were identical. Two separate direct generations checked the final support instruction; these are not routing passes.

**Historical 1.1.2 failures:** the transferred-prospect case still inherited staff qualification and generated an unsupported coverage claim; an explicit support-email request still received only the website referral. The default support closing is clean, but the requested-email branch is not behaviorally verified. Earlier B recap-first failure remains outside this change. That version 1.1.2 candidate was not call ready. Detailed evidence, request hashes and preserved failures are in `voice/operations/retell/local-shared-final/review.json`. This task used 33 local inference requests, zero Retell requests and zero cloud-model requests.

## Historical transfer qualification and support email (version 1.1.3)

The following describes superseded 1.1.3 behavior, not the current candidate. In that version, a receptionist transfer sets a fixed recipient-state flag and resets processing consent. Both ordinary consent and a pre-consent identity interruption enter the separate transfer path. It asks the new prospect about license category, CE need, prior purchases, purchase authority and permission to hear an offer. Every ordinary path to the offer traverses those checkpoints. License classification uses a native enum extraction followed by a deterministic branch. Only the latest answer may establish the new caller’s category; unconfirmed answers end at support. Initial and transfer resets clear that category. The other four questions have one fixed clarification and then a native fallback to support; they cannot remain in a repeat loop. Earlier staff answers do not create a direct offer path.

The default support and explicitly requested business-email endings are separate native static-text nodes. DNC and safety exits take priority. Giving the documented address verbally does not send a message or promise a response. `npm run retell:local-support` displays the exact compiled endings without inference.

The retired 1.1.3 `retell:local-two-fixes` suite covered nine focused A cases: transferred-speaker ambiguity, five fresh qualification steps with a new Adjuster answer contradicting staff P&C, requested email, default support, and email plus opt-out. Its license-gate command and extractor were removed in 1.1.4 when the owner replaced the license interview with customer bundle choice. Old evidence remains private. The extraction request includes the full global prompt, native variable description and conversation history; native branch equations are then evaluated directly. This approximates Retell extraction rather than executing Retell’s runtime.

The harness supplies fixture flow state, evaluates native equality gates and uses native fallbacks. The four remaining qualification nodes include authored transition examples distinguishing personal answers from non-answers. Static replies come from the compiled node. Expected test routes remain outside model input. Earlier failed runs and the incomplete reasoning diagnostic remain private, including a corrected fixture that still failed before typed extraction. The first isolated-extraction diagnostic is retained but does not establish full-context behavior. These are local component checks, not Retell or audio certification.

Final evidence covers **9/9 matching component cases**: two newly checked license routes with full-context extraction, plus seven previously tested cases whose recorded routing hashes and spoken inputs are unchanged. The vague answer extracts `unconfirmed` and ends at support; a personal Adjuster answer advances. The saved offer correctly uses Adjuster facts. Requested email, default support and email-plus-opt-out also match. Private provenance is in `voice/operations/retell/local-license-gate-v2/review.json`. All 150 offline tests, 46 repository guards and official schemas pass. No Retell requests or deployment occurred.

## Tests and evidence

- Local tests cover graph reachability, acyclic ordinary transitions, one checkout recovery lane, the two objection loops, global stops, consent reset, source consistency, reproducibility, canonical outcomes, approval, drift, uncertain writes and rollback.
- `schema-check.mjs` uses pinned official SDK types. `openapi-check.mjs` additionally validates the current official request schemas, including numeric bounds. The schema directory records the official documentation revision, URLs, hashes and license. The initial SDK-only checks missed an invalid zero cooldown; current OpenAPI validation now catches it.
- `simulate.mjs` runs full conversations and adversarial roles through Retell's Tests API. It resumes the same batch, validates all result IDs and fails on errors, pending or missing runs. A vendor behavior pass is not exhaustive branch or audio validation.
- `native-tests.mjs` uses Retell's documented stateless agent-playground endpoint to test explicit transitions and DNC at conversation nodes with seeded synthetic histories. These are component tests, not evidence of complete real calls. Native transitions are checked, not inferred from model-written text. Fixtures establish the actual staff, consent, objection, checkout and privacy stage rather than one generic prospect history. Failed synthetic responses stay in ignored private storage for diagnosis. Reports are keyed by artifact and fixture hash; rerunning the same suite resumes without repeating completed cases. A shared lock prevents concurrent test/deploy writes. Billing/auth/rate-limit rejection stops immediately; retrying a blocked request requires `--retry-blocked`. Network/server uncertainty retains a pending marker for review.
- The first 211-case exploratory suite produced 125 passes, 65 failures and 21 errors. It exposed both agent issues and unrealistic generated user paths. Its failed result remains archived; it is not a release pass. Full conversations and seeded node tests now have separate evidence.
- Successful payment verification, captured/pending payments, refunds, deduplication and attribution remain covered by the existing `bellview/operations/operations.test.mjs`. No actual payments were made.

Version 1.1.1 fixes the observed unsupported opt-out promise with a static ending, separates driving/emergency/actual secret-disclosure stops, retains consent across identity questions, preserves staff transfer handling, and gives interruptions explicit goodbye exits. Global returns exclude goodbye and stop requests. Resolved objections advance without another review question; unfamiliar bundles and repeated checkout failures stop for support. Independent adversarial source review found additional routing conflicts that were corrected. All 33 flow tests, 46 repository guards and official SDK/OpenAPI checks pass; the same unpublished test agent passed deployment readback.

Behavioral retesting is still blocked. The current 17-case focused suite stopped after its first HTTP 402 billing rejection: zero behavioral passes or failures, one error, 16 unrun cases. The earlier provider diagnostic was “Credit balance exhausted, please top up to continue.” The 40 current full-conversation scenarios and 226 full native cases have not run on this artifact. The earlier 36 blocked conversation definitions remain archived with their original artifact; they are not evidence for the revised flow. No top-up or auto-recharge change was made.

After restoring Retell credits, explicitly resume the focused suite with `npm run retell:native-test -- A --smoke --retry-blocked`. If it passes, run the full simulation and native commands above. Simulation HTTP 402/429 rejections now preserve created definitions without leaving a falsely uncertain mutation; genuine timeout/server uncertainty still requires reconciliation.

See `delivery.json` for the final deployed fingerprint and verification results. Text testing cannot certify acoustic interruption timing, silence, voicemail/IVR detection or carrier behavior. Those remain owner voice tests. Any failed vendor test or unresolved prerequisite keeps this draft unsuitable for production.

## Existing operations integration

The flow collects canonical dispositions and post-call fields for license, renewal timing, CE status, current provider, objections, offer/ask, selected bundle, checkout stage, requested callback and security review. It accepts pseudonymous prospect/campaign/closer/assignment IDs as dynamic variables. Supply actual attribution metadata only through the existing approved owner dispatch process.

`outcomes.mjs` maps analyzed Retell calls to the existing import review contract, preserving supplemental QA context, setting `internalTest: true`, and requiring review. DNC wins. A reported payment stays `CHECKOUT_STARTED`/`pending_verification`. The existing importer validates actual call metadata and agent-version-to-script mappings; its Stripe reconciliation alone establishes paid orders and attribution. A browser web test is not a production outbound phone record and must not be counted in production KPIs. No second CRM, webhook service, database or dashboard was created.

The existing Stripe integration consumes scoped exports; it is not a real-time payment verification tool. No live suppression/callback cancellation, appointment booking, human phone transfer, enrollment verification or recording-redaction service is connected. The agent stops and records DNC but cannot claim suppression was completed. These are production prerequisites, not features supplied by post-call analysis.

The eventual capacity plan remains three closers, two numbers each, at most 60 outbound calls per number per day. This draft adds no dialer or scheduler; those limits belong to the existing owner-controlled dispatch configuration before expansion.

## Rollback and recovery

Private, ignored state is `voice/operations/retell/test-A.json`, mode 0600 in a private directory. It retains successful artifact snapshots, ownership, remote versions, hashes and prior simulation summaries. Back it up securely with the environment. It contains no API credential or actual customer transcript.

To restore a retained successful draft snapshot after explicit owner approval:

```sh
npm run retell:rollback -- A PRIOR_SHA256 --approve PRIOR_SHA256
```

Rollback restores the exact prior payload into this same owned unpublished test agent, verifies readback and requires new tests. It never deletes resources, changes the original agent or affects published agents. A remote rename, publication, mismatched flow binding or drift stops the operation. An active simulation batch also blocks updates.

A pending/uncertain mutation journal must be reconciled with Retell before retrying. Do not delete the state and rerun: that risks duplicates. Confirm the remote resource and version first. Do not clear a lock until its process has ended. There is no automatic rollback or duplicate resource creation after an uncertain request.

## Main files

`definition.mjs` defines stable node IDs, reusable objection generators and transitions; `build.mjs` compiles native nodes and semantic canvas columns. `sources.mjs`/`facts.mjs` validate Markdown provenance and prices. `generated/{A,B,C}/` holds reviewable API payloads and manifests. `deploy.mjs`, `plan.mjs` and `rollback.mjs` handle approved draft changes. `scenarios.mjs`, `simulate.mjs`, `native-tests.mjs`, `flow.test.mjs` and schema checks provide separate behavioral and structural evidence.

## Owner-directed conversation flow (version 1.1.4)

All three variants use the configured spoken name Stephen Storey. The static business/recording notice advances through Retell's native skip-response edge into discovery; there is no processing-consent variable or opt-in question. Purpose/name questions get the business identity; direct AI/human questions get a truthful automated-representative answer. No human biography, personal experience or credentials are invented. Natural pacing and interruption quality still require audio testing.

The static catalog presents P&C, Life & Health and Adjuster bundles, their shared 24-hour/ethics/exam/access terms, the renewal-deadline caveat and full $110.20 price. The customer chooses; no license-category interview or inferred eligibility is used. Variant differences now apply to the purchase ask after selection. Transfers retain fresh CE/purchase questions, and staff statements cannot establish the current prospect's choice. Objections and checkout preserve that choice; unresolved individual eligibility or material terms go to human support.

Opt-out takes priority, including combined support requests. Native DNC disposition capture precedes the end node. Call analysis and the reviewed output include a do-not-call note; the review adapter supplies a factual fallback note if analysis is absent. This does not connect an external CRM suppression service. The documented business email is **stephen@bellviewce.com**.

## Ordered local readiness checks

Run `npm run retell:local-readiness -- broad`, then `npm run retell:local-readiness -- journeys`. Both use the downloaded Qwen model on loopback with cloud features disabled. Requests have a ten-minute deadline to accommodate full-context CPU inference. The broad suite has 12 cases with two decoding seeds at temperature 0.2: fresh transferred-recipient CE need, options without a license answer, ambiguous/explicit bundle choice, another receptionist, repeated questions, an eligibility question, email requests and opt-outs at several stages. Forced graph checks separately cover every conversation node; they are not language recognition tests at every node.

The second suite carries actual generated replies and recipient state forward. It covers checkout through customer-reported unverified payment, recording objection, partial-fit questions and failed checkout, plus two checkpoints for truthful AI identification and B's recap. It stops on unexpected routing rather than forcing later scripted answers into the wrong stage. Generated wording always requires transcript review; route matches alone are not conversation passes. Acoustic interruption timing and vendor global-return behavior are not emulated.

Current reports use ignored `voice/operations/retell/local-bundle-readiness-1.1.4/`. Completed identical inputs are reused; input changes and uncertain requests block automatic reuse. The earlier 1.1.3 broad run (18/24 route matches), partial journeys and CPU timeout remain under `local-readiness-v1/` and `local-readiness-v2/`. Owner changes superseded their license/consent assumptions; failures are retained, not relabeled as passes. An intermediate opening test was also stopped after the bundle-choice instruction and remains archived. No deployment or paid Retell testing is included. Any later billable action requires a reviewed purpose, cost estimate and owner-approved spending cap.

## Conversation wording candidate (1.1.5)

The 1.1.4 lead run matched 24/24 broad routes but only 3/6 journey/checkpoint sequences. Generated discovery repeated the opening and website guidance invented interface labels. The complete private review retains these failures. Version 1.1.5 uses static discovery and website-loading questions, keeps authored node instructions separate from source methodology, and clarifies eligibility, continuation, departure and recording-only refusal. Fresh journeys and broad regression use `voice/operations/retell/local-journey-fix-1.1.5/`; structural passes are not model or call-readiness certification.


## Checkout wording candidate (1.1.6)

The 1.1.5 journeys reached checkout stages that earlier failures had prevented testing. Generated replies invented bundle UI labels and phone enrollment, omitted material-term verification, and falsely confirmed enrollment after a submitted-payment report stayed in the payment node. Preserve those transcripts; they are not passing evidence.

The 1.1.6 candidate uses fixed bundle-observation, chosen-bundle selection, price/terms/readiness, private-payment, and error-clarification speech. A prospect who already selected their bundle and opened checkout advances directly without redundant selection. Unclear observation/selection gets one bounded retry, then support. Payment speech forbids resubmission and does not verify enrollment; contrasting native examples distinguish reported submission from a future intention. These source constraints and offline checks do not establish model routing or call readiness.

`checkoutCases` in `local-readiness.mjs` provides focused probes for the new stages. `runReadiness({stage:'broad', cases, directory})` accepts a nonempty, uniquely named subset and binds that selection into its report identity. Default report directories include the current candidate version; existing reports remain unchanged. New local tests must review generated payment-pending/closing language as well as routing. No Retell inference or deployment is included.

## Bundle routing candidate 1.1.7

The 1.1.6 focused local run exposed two route failures: seeing a chosen bundle was treated as opened checkout, and an absent chosen bundle was treated as selectable. Version 1.1.7 requires an affirmative checkout-open report for direct progress and an actually visible chosen option for selection; missing or unfamiliar products go to support. Native examples contrast these states without changing the failing test inputs or expected routes. All 164 offline checks pass; new local model evidence is pending. Earlier failure artifacts remain preserved.

## Personal eligibility routing candidate 1.1.8

A new 1.1.7 probe combined opened checkout with an unusual-license coverage question. One seed incorrectly chose the general product-answer path. Personal eligibility questions now explicitly require support without requiring words such as verify or guarantee; verified general catalog questions retain their answer path. A contrasting native example covers opened checkout with individual fit uncertainty. This source correction is independently reviewed, not a behavioral pass.

## Payment acknowledgement candidate 1.1.9

The 1.1.8 full checkout reached payment-pending correctly but read an internal instruction aloud and then chose a neutral ending that lost checkout progress. Payment acknowledgement is now fixed customer speech. The inherently post-submission node retains its checkout/access/support exits without generic pre-checkout endings. All 165 offline checks and schemas pass. Fresh suffix behavior remains to be checked; unchanged earlier evidence may be reused only when complete model request hashes match, with provenance retained.

## Pending goodbye distinction candidate 1.1.10

The fresh 1.1.9 suffix still misclassified a polite payment-status goodbye as completed CE. Candidate 1.1.10 adds contrasting native examples at that stage and clarifies that waiting for payment confirmation is not completed coursework. Genuine explicit coursework completion and opt-out routes remain available, with separate local probes. This is a targeted same-case regression attempt, not broad reliability evidence. Earlier failures remain intact.

## Fixed checkout ending candidate 1.1.11

Candidate 1.1.10 matched all 26 focused routes and all six journeys, but its generated checkout goodbye incorrectly said the agent would wait for confirmation. A fixed conditional ending now tells the caller to wait for independent confirmation if payment was submitted and avoid another payment while uncertain. It promises no follow-up and makes no payment or enrollment claim. The native end node and CHECKOUT_STARTED disposition are unchanged.

## Transferred staff candidate 1.1.12

The 1.1.11 broad regression sent a second receptionist to a CE-question retry in both seeds. Transferred need/purchase stages now have direct staff-only exits and native staff examples. Current staff identity excludes quotes/history; an explicit callback request retains the follow-up path. The global transferred-staff condition uses those same exclusions. Two contrasting probes protect callback requests and actual prospects quoting earlier staff statements. Previous failures and unchanged test expectations remain preserved.
