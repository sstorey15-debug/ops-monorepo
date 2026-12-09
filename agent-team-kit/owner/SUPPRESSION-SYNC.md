# Bellview suppression synchronization

This optional contract connects the reviewed Bellview Operations snapshot to the **same local DNC file** consumed by the repository's owner CSV dialer. It is not enabled in a live calling installation by this change. Retell dashboard batches and external CRMs do not pass through these checks.

The Site uses a dedicated `BELLVIEW_SUPPRESSION_SYNC_SECRET`, separate from its Retell webhook key. Provision the matching secret in the owner's process environment through their secret store; do not put it in the repository, command arguments, browser, or logs. No key is provided here. The Site must have explicitly reviewed production agent bindings and no unresolved production/unbound opt-outs before it returns `ready: true`.

The owner can add this object to their existing private `voice/voice-config.json` once the actual calling path is confirmed:

```json
{
  "suppression_sync": {
    "required": true,
    "endpoint": "https://bellview-ce-operations.sstorey15.chatgpt.site/api/suppressions/snapshot",
    "source_id": "appgprj_6b105c9b6fc481918b98c224462ac75c",
    "key_env": "BELLVIEW_SUPPRESSION_SYNC_SECRET"
  }
}
```

Only this reviewed HTTPS endpoint is accepted. A present but invalid or disabled configuration refuses dispatch. Omitting the object retains the generic kit's local-file behavior; it does **not** mean that webhook suppression is connected or current.

## Enforcement

`dispatch-batch.mjs` requests a new signed snapshot before preflight and immediately before each eligible row. It verifies the source, nonce, signature, production scope, completeness, readiness, and 30-second expiry. A failed request, incomplete list, missing secret, unresolved opt-out, or stale response stops the configured pipeline. Freshness is checked again immediately before invoking the existing adapter. A response cannot redirect the secret-bearing request to another host.

Verified production numbers are appended and fsynced to the existing `paths.dnc` file. Existing entries and the `# synced:` date are preserved: this is not a refresh of any separate external DNC source. The existing owner dialer checks the enlarged list before proceeding. It also continues enforcing its independent calling-window, attempt, kill-switch, consent, and launch controls.

A queued CSV row for an opted-out number remains on disk but becomes ineligible. This is dispatch suppression, **not cancellation of an external callback booking**. If freshness expires after an attempt has been reserved, the dialer stops without calling and keeps the reservation for review rather than risking an automatic retry.

## Wire contract

Request: `GET /api/suppressions/snapshot?nonce=<64 lowercase hex>&timestamp=<Unix milliseconds>` with header `X-Bellview-Suppression-Signature`. It is HMAC-SHA256 hex over:

```text
bellview-suppression-request-v1\nGET\n/api/suppressions/snapshot\n<nonce>\n<timestamp>
```

Response: `{ "payload": {...}, "signature": "<hex>" }`. Its signature is HMAC-SHA256 over `bellview-suppression-response-v1\n` followed by `JSON.stringify(payload)` in the returned property order. The payload contains `schema: "bellview-suppression-v1"`, `sourceId`, `scope: "production"`, `complete: true`, `nonce`, `issuedAt`, `expiresAt`, `ready`, and `phones`. At most 10,000 unique E.164 numbers and a bounded response body are accepted. Request and response domains differ to prevent signature reuse across directions.

## Verification boundary

`node --test agent-team-kit/tests/suppression-sync.test.mjs` uses only synthetic signed responses and stub adapters. The cross-repository integration check also exercises the actual local Sites handler against Miniflare D1. Neither places calls nor uses Retell credits. Passing these tests does not establish that an owner's live dialer has the required configuration and secret, or that all real calls use that dialer.
