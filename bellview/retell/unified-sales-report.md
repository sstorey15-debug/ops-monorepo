# Bellview sales architecture and prompt separation

The December 9, 2026 deployment uses the common Bellview sales architecture and fixed spoken identity **Stephen Storey, an automated Bellview CE assistant**. [Machine-readable API results](unified-sales-delivery.json) record the exact published versions, bindings, source commit and artifact fingerprint. The four existing profiles use common variant A as requested; the repository retains B/C purchase-ask variants for future experiments.

## Prompt ownership

The global prompt is reduced from **28,905 to 3,483 characters (88%)**. It contains only identity, communication behavior, instruction priority, privacy, immediate stops, truthful capabilities and context-trust rules. It is identical across A/B/C.

| Guidance | Owning nodes |
|---|---|
| Prospect identity, verified renewal context, CE and purchase status | discovery, qualification, transfer_need, transfer_purchase |
| Interest, current situation, pain, timing and authority | interest_signal, current_situation, pain_point, timeline, decision_maker |
| Receptionist, unavailable prospect, coordinator and message handling | existing receptionist, callback and coordinator pathways |
| Product facts, price, final exam, access and Sircon reporting | offer and product_question; relevant facts only in fit/time/current-provider objections |
| AAA, five closing techniques, bounded objection handling | objection_1/2 and existing category/reask nodes |
| A/B/C purchase asks and thinking pause | purchase_ask and reask_1/2 |
| Website, bundle selection, full total, private payment and access | existing website/checkout/payment/access nodes |
| Dispositions, callbacks, opt-outs and end call | existing native variable and terminal nodes |

No graph redesign: **98 nodes, 352 explicit edges, 21 global entry nodes, zero native subagents**. Regression fingerprints verify every node ID/type, transition, global condition and static spoken response against the reviewed architecture. The two old empty Stebo subagent placeholders and four obsolete template transfer/end nodes are removed; their private backups are retained.

The authoritative sources are `owner-sales-script-2026-12-08.md`, `bellview_voice_closer_sales_training.md` (the repository's sales-training document), `product-knowledge.md` and `objection-handling.md`, with applicable compliance and checkout guidance. Node source hashes remain in each generated manifest. Product prices are rendered from the approved pricing table. Raw Markdown excerpts are no longer pasted into the global prompt.

## Conflicts and duplication resolved

- Global discovery, product, closing and checkout instructions no longer compete with stage prompts. Full disposition tables and experiment-specific asks are removed from the global prompt.
- Actual prospect-variable substitutions now accompany the nodes that need them; removing the global context block does not remove personalization. Staff cannot receive private renewal details, and current-recipient corrections override historical data.
- Product questions now have explicit verified facts locally instead of depending on an absent global knowledge block.
- The source script's no-exam and four-ethics-hour claims remain source-only: a final exam is required; exact ethics allocations remain unverified.
- No human biography, emailed purchase link, unverified current approval, discount-checking capability, enrollment confirmation or payment-success claim is imported from conflicting examples.
- A/B/C ask differences stay in purchase_ask, so unrelated stages share the same instructions. Static disclosures and checkout speech remain unchanged.

The generator and regression tests enforce this separation for future builds and API deployments. The revised candidate uses a separate private journal; the earlier oversized candidate journal is preserved and cannot be reused for this artifact because its fingerprint differs.

## API verification and preservation

| Agent | Published agent/flow version | Result |
|---|---:|---|
| Stebo | 2 | HTTP 200; exact published readback verified |
| Estefano | 1 | HTTP 200; exact published readback verified |
| Steph | 1 | HTTP 200; exact published readback verified |
| Stee | 2 | Publish response parsing failed; exact published readback independently verified |

All 15 configuration writes and the first three publishes returned HTTP 200. The final publish produced an empty-response JSON parse error, so its HTTP status is not claimed. Independent read-only verification confirmed Stee v2 was published with the exact intended configuration and all protected settings intact. No publish retry occurred. The original uncertain journal is retained; the working journal records reconciliation and completion.

See the delivery JSON for actual HTTP statuses and exact response-engine bindings. Configuration is backed up before changes, retrieved after each write, checked across all four drafts before publication, then retrieved again after publication. Existing voice clones, language/voice settings, models/tools, webhooks, backend integration settings, root tags, all six phone configurations and six historical versions are preserved. Three existing objections-analysis descriptions are neutralized; other analytics fields are unchanged.

No named-provider instructions remain in the active agent/flow configurations or active training sources. Repository references retained in migration detection and regression fixtures remove or reject retired content; private backups and historical published versions are intentionally retained as recovery evidence.

The visible Outreach Dialer label originated in Stebo's old canvas note. The original backup also contains generic Jordan/PeakReach copy. Retell supplies no creator/template-origin metadata, so the original author cannot be determined.

## Validation and limits

- 249 offline tests passed, including prompt-scope, graph, conversation-route, source, safety, variant and synchronization checks.
- Generated A/B/C requests pass the official Retell SDK 6.2.25 and pinned OpenAPI schema checks.
- 27 operations tests and 46 repository guards passed; app boundary is clean.
- No outbound calls, email/SMS, phone purchases or paid model/voice tests were initiated. Offline route checks do not establish live speech or interruption quality.
- Existing live suppression, scheduling and payment-verification limitations are preserved and stated truthfully in the dialogue; this change does not rebuild those integrations.

## Modified files

The following list covers provider-neutral cleanup, common architecture synchronization and prompt separation since source commit `965ed95`. The original owner script is unchanged.

- `bellview/agents/closer-drafts.json`
- `bellview/agents/registry.md`
- `bellview/agents/runtime-knowledge.md`
- `bellview/knowledge/analytics-rules.md`
- `bellview/knowledge/bellview_voice_closer_sales_training.md`
- `bellview/knowledge/call-dispositions.md`
- `bellview/knowledge/compliance.md`
- `bellview/knowledge/manifest.md`
- `bellview/knowledge/objection-handling.md`
- `bellview/knowledge/qa-adversarial-agent.md`
- `bellview/knowledge/qa-training.md`
- `bellview/knowledge/sales-script-a.md`
- `bellview/operations/ingest.mjs`
- `bellview/operations/provider-category.test.mjs`
- `bellview/retell/README.md`
- `bellview/retell/authoritative-script-review.md`
- `bellview/retell/authoritative-script.test.mjs`
- `bellview/retell/build.mjs`
- `bellview/retell/current-provider.test.mjs`
- `bellview/retell/definition.mjs`
- `bellview/retell/flow.test.mjs`
- `bellview/retell/generated/A/agent.json`
- `bellview/retell/generated/A/flow.json`
- `bellview/retell/generated/A/manifest.json`
- `bellview/retell/generated/B/agent.json`
- `bellview/retell/generated/B/flow.json`
- `bellview/retell/generated/B/manifest.json`
- `bellview/retell/generated/C/agent.json`
- `bellview/retell/generated/C/flow.json`
- `bellview/retell/generated/C/manifest.json`
- `bellview/retell/global-prompt.mjs`
- `bellview/retell/global-prompt.test.mjs`
- `bellview/retell/journey-wording.test.mjs`
- `bellview/retell/local-comparison.test.mjs`
- `bellview/retell/native-tests.mjs`
- `bellview/retell/offline-review.mjs`
- `bellview/retell/offline-routes.mjs`
- `bellview/retell/opening-dnc.test.mjs`
- `bellview/retell/outcomes.mjs`
- `bellview/retell/scenarios.mjs`
- `bellview/retell/sync-existing.mjs`
- `bellview/retell/unified-sales-delivery.json`
- `bellview/retell/unified-sales-report.md`
- `bellview/retell/unified-sales-sync.mjs`
- `bellview/retell/unified-sales-sync.test.mjs`
- `docs/decisions.md`
- `package.json`
