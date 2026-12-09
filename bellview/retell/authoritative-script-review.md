# December 8 owner script: implementation review

The authoritative dialogue source is
[`owner-sales-script-2026-12-08.md`](../knowledge/owner-sales-script-2026-12-08.md).
Its supplied wording is preserved for review. The executable flow applies the
owner's simultaneous requirements for accurate automated identity, verified
product facts, opt-outs and truthful backend outcomes.

## Product and capability discrepancies

| Supplied wording | Authoritative evidence / implementation |
| --- | --- |
| “four hours of ethics” | Product knowledge §4 and §10: ethics is included, but allocations vary and exact current hours are unverified. Say ethics is included; refer exact allocations to support. |
| “there's no final exam” | Product knowledge §6 and §12: a final exam **is required**. The executable offer states that fact. |
| “24-hour online bundle” | Supported for P&C, Life & Health and Adjuster bundles. Preserve timing/participation requirements and avoid guaranteeing eligibility for unusual licensing needs. |
| “$79 … total … $110.20” | Supported by product knowledge §3: $79 tuition plus $31.20 reporting. Disclose the full total; stop for a different live checkout price. |
| “renewal in December” | No universal renewal month is valid. Use a source-attested month/year from the existing prospect export, only after identifying the intended recipient; otherwise use neutral renewal wording. |
| “This is Stephen” / “I've been in insurance a long time” | The caller is an automated Bellview CE assistant. The December 9 owner revision fixes the spoken name to Stephen Storey for every sales agent, regardless of profile labels. Remove personal insurance-career claims. |
| “this is my first time reaching out” | No reliable first-contact evidence is wired to the flow. State the CE purpose without inventing contact history or an expected appointment. |
| “I'll send … from my email” / “I just sent it” | No email delivery tool is installed in the repository or any of the four live flow snapshots. Current checkout/product policy also excludes emailed purchase links. Guide the prospect verbally to BellviewCE.com and never claim delivery. |
| “You're all set” after checkout | No live Stripe payment or LearnWorlds enrollment verification function is installed. Customer-reported completion remains `pending_verification` / `CHECKOUT_STARTED`; never assert paid, enrolled, or active courses. |
| “My number is [phone number]” | Use only a configured, verified support number. When absent, use the existing official website/contact information without inventing a callback number. |

The new automated-identity requirement supersedes the earlier source instructions
to speak as Stephen without an AI introduction. The existing recording/transcription
notice, interruption handling, immediate opt-outs, and ordinary-goodbye behavior
remain in the conversation architecture.

## Conversation and backend integration

The implementation extends the current native-flow compiler rather than adding
another application. It preserves the established completed/purchased CE exits,
bundle selection, bounded objection handling, live website guidance, private
checkout, uncertain-payment handling and termination dispositions. Receptionist,
coordinator, unavailable-person, message and callback paths are explicit. Interest,
current situation, pain points and timeline guide relevant discovery without forcing
an interview when the prospect has already explained the need.

The existing prospect input is the owner's approved CSV batch/consent workflow.
The repository has no direct prospect-database connector or credentials. The adapter
passes allowlisted export fields through `retell_llm_dynamic_variables`; it does not
invent records, license types or renewal dates. A direct upstream database binding
remains dependent on the owner identifying that existing source. Configured trusted
agent/support settings are separate from prospect-supplied values.

Optional CSV/export columns are `prospect_name`, `prospect_license_type`,
`prospect_source_id`, `prospect_renewal_month`, `prospect_renewal_year`,
`prospect_renewal_verified`, `prospect_timeline`, `prospect_current_solution`,
`prospect_pain_point`, `interest_signal`, and `interest_signal_verified`. The existing
`contact_id` binds the record to the dispatched prospect. Source IDs must appear
in the owner's `retell.prospect_context.approved_source_ids` before renewal and
historical-interest claims are accepted. Attestation flags must be true explicitly.
Missing values produce neutral dialogue, not a guessed name or December renewal.
The December 9 revision fixes the spoken identity to Stephen Storey; profile labels
and the legacy `retell.assistant_name` setting cannot change the dialogue's name.
A support number additionally
requires `retell.support_phone_verified: true`. No example setting is activated by
this change.

Callbacks are requests, not bookings. Native extracted variables are mapped through
the existing review adapter and persisted in the existing SQLite call record and
revision tables. Time, timezone, direct line and recipient role remain private
operational data. DNC makes callback information non-actionable. No scheduler,
email sender, payment system or new database is introduced. The current signed
suppression-sync integration for the owner dialer remains in place; no outbound
call is initiated by this work.

## Synchronization scope

The four existing draft agents are Stebo, Estefano, Steph and Stee. Synchronization
updates their existing conversation flows only. It snapshots and verifies agent
configuration and all phone bindings, including existing voice, webhook, analytics
and runtime settings. Model/tool settings are preserved. Old dialogue components
are replaced so an unreachable generic-template opening cannot remain in the editor.
No agent is recreated, renamed, published or attached to a new phone number.
Stebo's two existing telephone-transfer nodes and their failure endings are retained
unchanged as disconnected nodes. The new sales paths do not activate those transfers;
their private destinations and options remain in Retell and the private snapshots.
Stebo therefore has 102 nodes; the other three flows have 98 each. The sync command
rejects unsafe transfer preservation and verifies these nodes again after updating.

Synchronization clears old native examples, installs the graph, and attaches the
final examples in separately journaled and verified stages. It preserves all 96
training scenarios: 94 local transition examples and two global opt-out examples.
Local example destinations must name actual outgoing edges; stay examples omit a
destination. Automatic-opening opt-outs use the documented global-node example
format. Readback permits only the observed missing-versus-`false` equivalence for
the native node `skippable` default; `true` or another configuration change fails.

Official references: [update conversation flow](https://docs.retellai.com/api-references/update-conversation-flow),
[native examples](https://docs.retellai.com/build/conversation-flow/finetune-examples),
and [global nodes](https://docs.retellai.com/build/conversation-flow/global-node).

Use the dedicated `retell:sync-existing` command for these existing agents. The
older `retell:deploy` command is for its separately owned test-state workflow and
must not be used as a substitute when that state is absent.

```sh
npm ci
npm run retell:build
npm run retell:offline
npm run retell:sync-existing -- --dry-run A
npm run retell:sync-existing -- --apply A
```

The runtime supplies `RETELL_API_KEY`; it is never copied into source, a command
argument, or a browser. The default private journal is
`voice/operations/retell/existing-sales-sync.json`. Its snapshots and pending-write
markers support read-only reconciliation after an interrupted update. A different
private journal may be supplied with `--state /absolute/private/file.json`.
Do not remove an uncertain-write marker without comparing the remote flow with
the recorded before/after payload. The generated `agent.json` templates are not
applied by this command; preserving each live voice and analytics definition is
enforced against the retrieved agent configuration.

Offline tests establish graph/branch structure, source provenance, safe runtime
variable mapping, callback persistence and synchronization/readback behavior. They
do not establish acoustic performance or vendor-model behavior. Paid testing remains
paused under the repository instructions. Final exact IDs, versions, hashes and
readback results are recorded in
[`authoritative-script-delivery.json`](./authoritative-script-delivery.json).
All four existing draft flows synchronized successfully on December 8, 2026.
A subsequent read-only dry run planned zero remaining updates. The final retrieved
agent settings and six phone bindings also match the original pre-change snapshots.

Local validation passed 224 Retell offline tests, official SDK/OpenAPI checks,
25 operations tests, 132 lane-kit tests, 46 repository guard tests and 33 app tests.
The app build, typecheck, boundary and decision checks passed. The repository
secret scan also passed after restricting a false-positive exception to one exact
historical finding for an explicitly synthetic HMAC test fixture.
