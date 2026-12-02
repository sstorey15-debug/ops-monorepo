# Bellview Retell webhook

Status: implemented and locally tested; **public delivery remains blocked and this
workflow has not connected Retell**. The owner supplied this endpoint:

`https://bellview-ce-operations.sstorey15.chatgpt.site/api/webhooks/retell`

Unauthenticated GET and POST checks on December 2, 2026 both returned HTTP 401,
`text/html`, and a ChatGPT **Sign in required** page. That is a Sites access gate,
not evidence of the receiver rejecting a Retell signature. The handler and storage
behind that gate remain unverified. Retell does not have a ChatGPT browser session.

The site owner needs to allow public machine access to the webhook route while
retaining Retell signature verification and private dashboard access. If Sites only
allows site-wide access changes, preserve the dashboard's application authentication
or expose the receiver on a separate backend; do not publish private reports merely
to reach this endpoint. This session has no Sites deployment/access-management tool,
so no visibility setting was changed. No new hosting provider or service was added.

## Architecture

`retell-webhook.mjs` is a small Node 24 HTTP entry point in the existing operations
processor. It shares `openStore`, the SQLite database, the Retell outcome adapter,
and the reviewed import pipeline. The owner console remains read-only and receives
only aggregate reports. The receiver has no dialing, messaging or payment API.

- `POST /api/webhooks/retell` (also `/webhooks/retell`): bounded 2 MiB JSON; official `Retell.verify` over the
  **exact raw UTF-8 body**, including the SDK's five-minute timestamp check.
- `GET /healthz`: readiness only; never exposes event bodies, keys, phone numbers or
  call identifiers. Failed processing and pending production suppressions return 503.
- SQLite stores a minimal durable inbox before acknowledgement. Retell documents
  `{event, call}`, without a guaranteed event ID, so canonical sanitized payloads
  are hashed for deduplication. Modified analyses are retained as separate evidence.
- A local worker recovers on restart, processes `call_started`, `call_ended`, and
  `call_analyzed`, and quarantines failures after five attempts. Higher lifecycle
  phases win over delayed lower phases. Conflicting equal-phase updates require
  review. DNC always wins, including a delayed earlier event.
- Transcripts, audio URLs, names, free-text answers, payment credentials, and
  arbitrary metadata are discarded before persistence. Only the minimum known
  call fields, enumerated outcomes, pseudonymous contact ID and opt-out phone remain.
- Server configuration determines test status. Browser calls are always tests.
  Incoming metadata cannot opt a test call into actual financial reports. Outcomes
  remain private review candidates; `importSnapshot` rejects `reviewRequired: true`.
  Export, review, remove test/web calls and resolve conflicts before any actual import.
  Only the existing Stripe reconciliation establishes paid sales.

## Opt-outs

An authenticated production DNC event is committed to SQLite and appended/fsynced
to the **same** private DNC file used by the existing owner dialer before returning
202. Entries are never removed and `# synced:` is never advanced. Retell retries
receive 503 if the file cannot be written; startup and the worker recover persisted
pending suppressions. A missing number remains unresolved and makes readiness fail.
The callback outcome is a review request, not an automatic callback booking.

The included deployment enables **only the existing unpublished test agent**. Its
opt-outs are recorded as test results and do not mutate the production DNC list.
For future explicitly approved production agents, add a separate agent binding with
`internalTest: false` and an absolute `dncPath` to the owner's real file (mode 0600).
Ensure the service user can read/append it and add its directory to the systemd
unit's `ReadWritePaths` via a drop-in. Do not reclassify the test agent as production.
The dialer and receiver must see the same file on the same persistent host; an
unrelated local checkout's `voice/dnc.txt` does not receive remote changes.

This is post-call suppression, not an in-call tool or Retell-wide suppression API.
It does not guard batches launched directly in Retell's dashboard, cancel an
external scheduler, or synchronize an unspecified CRM. Calls already in progress
still rely on the conversation flow stopping immediately on refusal.

## Local commands

```sh
npm ci
npm run webhook:check
export BELLVIEW_WEBHOOK_CONFIG=/absolute/private/retell-webhook.json
npm run webhook:start
npm run webhook:status
npm run webhook:export -- /absolute/private/review-candidates.json
npm run webhook:retry
```

Use `deploy/retell-webhook.config.json` as the configuration template. Keep its
database outside source control in a directory with mode 0700; the database is
0600. Point it at the existing operational database when deploying to that host.
Use encrypted persistent storage and consistent SQLite backups. Never put private
exports in the website or tracked files. `webhook:retry` requeues dead letters after
the underlying fault is fixed; it does not contact Retell or place calls.

`RETELL_API_KEY` must be the locally available runtime key carrying the **webhook
badge** in Retell. If API administration uses a different key, set
`RETELL_WEBHOOK_API_KEY` to the badged signing key and keep `RETELL_API_KEY` for the
narrow agent-settings update. Never put either key in the repository, command-line
arguments, browser, or logs. A Cloud outbound-proxy placeholder can authorize API
requests through that proxy, but cannot perform local HMAC verification. This
receiver refuses to start with such a placeholder.

## One-command deployment to an existing host

The included recipe uses an existing Linux server with Node 24+, npm, systemd,
Caddy, `curl`, `flock`, and persistent disk. It adds a service for this repository's
operations entry point, not a separate application or external database. If the
existing server uses Nginx or another reverse proxy, use the same loopback endpoint
and systemd unit with its equivalent HTTPS route instead of replacing the proxy.

Host preparation, once:

1. Choose a dedicated hostname under a domain you control. Point DNS to the existing
   server and allow public HTTPS; Caddy's default certificate issuance also needs
   HTTP reachability. The website can remain on Sites. A domain supplied by Sites
   cannot be assumed to permit creating your own subdomain.
2. Provide trusted SSH access and deployment `sudo`. Verify the host key; the script
   never disables SSH or TLS verification. There is no automatic cloud provisioning.
3. Securely provision `/etc/bellview/retell-webhook.env` on the host, root-owned 0600,
   with `RETELL_API_KEY=...` (and the optional signing-key override). Use the host's
   secret mechanism; do not paste credentials into chat. The script does not copy
   the Cloud placeholder or retrieve secret values from Retell.
4. Ensure `/etc/caddy/Caddyfile` imports `conf.d/*` without changing existing sites.
   Configure an available subdomain; the installer writes only its named drop-in.
5. Review the JSON template. The installer preserves an existing
   `/etc/bellview/retell-webhook.json`. For this first deployment, keep the one test
   agent binding. If using an existing operations database, set its actual path and
   the systemd writable path before deployment.

From a clean, committed checkout:

```sh
BELLVIEW_DEPLOY_SSH=deploy@YOUR_EXISTING_SERVER \
BELLVIEW_WEBHOOK_HOST=YOUR_PUBLIC_HOSTNAME \
npm run webhook:deploy
```

Those are required placeholders, not usable deployment addresses. The command:

1. Runs local webhook tests and packages only committed files with `git archive`.
2. Installs a revision-addressed release with locked production dependencies.
3. Starts the restricted service with private persistent storage and validates HTTPS.
4. Sends **synthetic signed HTTP events**, including invalid signatures, all three
   lifecycle phases in reverse order and a duplicate. Confirms the results reached
   that host's database. No Retell call or paid simulation is created.
5. Backs up the test agent's prior webhook settings privately; updates only its
   webhook URL, events and timeout through the official SDK, then reads them back.
   It requires the same unpublished Bellview test-agent version used by the probe.
6. Prints the complete verified HTTPS URL to enter in Retell, and the release and
   private recovery-evidence paths. The command already sets the URL for that agent.

The synthetic probe proves HTTP/signature/storage behavior using the supplied key.
It does **not** prove that Retell uses that particular key to sign deliveries. Verify
the webhook badge and inspect a genuine event from a later owner-initiated test.
No paid test or production call is started by these commands; no agent is published.

## Recovery and separate connection

The installer keeps previous service/proxy files and the previous release. Failure
before a successful public probe restores that deployment without deleting the
durable inbox. If the final Retell update is uncertain, the verified receiver stays
running; reconcile the saved `retell-before.json` and current agent settings before
retrying. Automatic blind API retries are disabled.

For a receiver hosted by another deployment process, run these **on that host** with
its runtime key and database configuration, using unused private evidence paths:

```sh
npm run webhook:probe -- https://YOUR_PUBLIC_HOSTNAME/api/webhooks/retell \
  agent_0c6dfa4f4ca8ff64505fd4ca70 /private/probe.json
npm run webhook:connect -- agent_0c6dfa4f4ca8ff64505fd4ca70 \
  /private/probe.json /private/retell-before.json
```

The connection command requires probe evidence under fifteen minutes old and
refuses published agents, unrelated agent names and unconfigured IDs. It changes
no voice, prompt, phone-number binding, publication or call setting.

## Verification and official references

`retell-webhook.test.mjs` exercises real loopback HTTP and official SDK signature
verification, persistence/restart, all six lifecycle orders, duplicates/conflicts,
append-only DNC behavior/recovery, test isolation, privacy filtering, dead letters,
unreviewed-import refusal and the narrow mocked Retell settings update. Host
installation and real Retell delivery remain unverified until hosting is connected.

Local validation on December 2, 2026: 22 webhook tests, 14 existing operations tests,
150 Retell offline tests, 46 repository guard tests, and 33 app server tests passed.
The app build, TypeScript check, app-boundary and decisions checks, shell syntax,
and a clean production-only SDK installation also passed. The service unit could
not be checked with the systemd manager in this Cloud sandbox (`/run/systemd` is
read-only); no host-level installation or TLS issuance has been exercised here.

- [Retell webhook specification](https://docs.retellai.com/features/webhook)
- [Retell raw-body signature verification and webhook-key badge](https://docs.retellai.com/features/secure-webhook)
- [Retell update agent](https://docs.retellai.com/api-references/update-agent)
