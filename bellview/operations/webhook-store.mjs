import { createHash } from 'node:crypto';
import { constants, openSync, closeSync, readFileSync, writeSync, fsyncSync, fstatSync } from 'node:fs';
import { requireId } from './ingest.mjs';
import { transaction } from './store.mjs';
import { reviewFromRetell } from '../retell/outcomes.mjs';

export const events = ['call_started', 'call_ended', 'call_analyzed'];
const stages = Object.fromEntries(events.map((event, index) => [event, index]));
const phonePattern = /^\+[1-9]\d{7,14}$/;
const tags = new Set(['PRICE','CURRENT_PROVIDER_WEBCE','CURRENT_PROVIDER_OTHER','ALREADY_PURCHASED','ALREADY_COMPLETED','NO_TIME','TRUST_OR_LEGITIMACY','COURSE_FORMAT_OR_EXAM','REPORTING_CONCERNS','EMPLOYER_PROVIDES_CE','NOT_DUE','PAYMENT_OR_CHECKOUT_ISSUE','OTHER']);
const checkoutStatuses = new Set(['not_started','in_progress','abandoned','declined','technical_error','pending_verification']);
const outcomes = new Set(['NO_ANSWER','VOICEMAIL_NOT_LEFT','RECEPTIONIST','WRONG_NUMBER','INVALID_NUMBER','CE_COMPLETED','CE_PURCHASED','NOT_DUE','NOT_INTERESTED','INTERESTED','WEBSITE_DIRECTED','CHECKOUT_STARTED','FOLLOW_UP','DNC','HANG_UP','TECH_ERROR','UNKNOWN']);
export class WebhookInputError extends Error {}

export function initializeWebhookStore(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS retell_webhook_events (
      event_key TEXT PRIMARY KEY, call_id TEXT NOT NULL, event TEXT NOT NULL,
      received_at INTEGER NOT NULL, payload TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
      error_code TEXT
    );
    CREATE INDEX IF NOT EXISTS retell_webhook_pending ON retell_webhook_events(status, received_at);
    CREATE TABLE IF NOT EXISTS retell_webhook_calls (
      call_id TEXT PRIMARY KEY, stage INTEGER NOT NULL, received_at INTEGER NOT NULL,
      call_json TEXT NOT NULL, review_json TEXT NOT NULL, conflict INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS retell_webhook_optouts (
      call_id TEXT PRIMARY KEY, phone TEXT, internal_test INTEGER NOT NULL,
      received_at INTEGER NOT NULL, synced_at INTEGER
    );
  `);
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  return value;
}
function id(value) {
  try { return requireId(value, 'webhook identifier'); }
  catch { throw new WebhookInputError('Invalid identifier'); }
}

// Whitelist before persistence: no transcripts, recordings, URLs, names, arbitrary
// metadata, callback text, or payment credentials are retained, even for retries.
export function prepareEvent(body, config) {
  if (!body || typeof body !== 'object' || !body.call || typeof body.call !== 'object') throw new WebhookInputError('Invalid event');
  const raw = body.call;
  const agentId = id(raw.agent_id);
  const binding = config.agents[agentId];
  if (!Object.hasOwn(config.agents, agentId)) throw new WebhookInputError('Agent not allowed');
  if (!events.includes(body.event)) return null;
  const call = { call_id: id(raw.call_id), agent_id: agentId };
  if (!Number.isSafeInteger(raw.agent_version) || raw.agent_version < 0) throw new WebhookInputError('Invalid agent version');
  call.agent_version = raw.agent_version;
  if (!['phone_call', 'web_call'].includes(raw.call_type)) throw new WebhookInputError('Invalid call type');
  call.call_type = raw.call_type;
  if (raw.call_type === 'phone_call') {
    if (!['inbound','outbound'].includes(raw.direction)) throw new WebhookInputError('Invalid direction');
    call.direction = raw.direction;
  }
  for (const key of ['start_timestamp','end_timestamp','duration_ms']) {
    if (raw[key] != null) {
      if (!Number.isSafeInteger(raw[key]) || raw[key] < 0 || raw[key] > 8.64e15) throw new WebhookInputError('Invalid timestamp');
      call[key] = raw[key];
    }
  }
  if (raw.call_cost?.combined_cost != null) {
    const cost = raw.call_cost.combined_cost;
    if (typeof cost !== 'number' || !Number.isFinite(cost) || cost < 0) throw new WebhookInputError('Invalid cost');
    call.call_cost = { combined_cost: cost };
  }
  call.metadata = {};
  for (const key of ['contact_id','script_id']) if (raw.metadata?.[key] != null) call.metadata[key] = id(raw.metadata[key]);
  const a = raw.call_analysis?.custom_analysis_data ?? {};
  const analysis = {};
  let needsReview = false;
  for (const key of ['do_not_call','target_agent_reached','security_incident']) if (typeof a[key] === 'boolean') analysis[key] = a[key];
  // A reported sale remains pending authoritative Stripe reconciliation.
  if (outcomes.has(a.disposition)) analysis.disposition = a.disposition;
  else if (a.disposition === 'SALE') analysis.disposition = 'CHECKOUT_STARTED';
  else if (a.disposition != null) needsReview = true;
  if (checkoutStatuses.has(a.checkout_status)) analysis.checkout_status = a.checkout_status;
  if (a.disposition === 'SALE') analysis.checkout_status = 'pending_verification';
  if (typeof a.objections === 'string') {
    const supplied = a.objections.split(',').map(tag => tag.trim()).filter(Boolean);
    analysis.objections = [...new Set(supplied.filter(tag => tags.has(tag)))].sort().join(',');
    needsReview ||= supplied.some(tag => !tags.has(tag));
  }
  const terminal = raw.collected_dynamic_variables?.bv_disposition;
  if (outcomes.has(terminal)) call.collected_dynamic_variables = { bv_disposition: terminal };
  if (terminal === 'SALE') {
    call.collected_dynamic_variables = { bv_disposition: 'CHECKOUT_STARTED' };
    analysis.checkout_status = 'pending_verification';
  }
  call.call_analysis = { custom_analysis_data: analysis };
  const review = reviewFromRetell(call);
  // These are trusted server bindings; incoming metadata cannot promote a test.
  review.internalTest = binding.internalTest || call.call_type === 'web_call';
  review.reviewRequired = true;
  if (needsReview) review.unrecognizedAnalysis = true;
  let phone = null;
  if (review.disposition === 'DNC' && call.call_type === 'phone_call') {
    const candidate = call.direction === 'outbound' ? raw.to_number : raw.from_number;
    if (typeof candidate === 'string' && phonePattern.test(candidate)) phone = candidate;
  }
  const event = { event: body.event, call, review, phone };
  // Retell documents event + call, not a guaranteed delivery ID. Content hashing
  // deduplicates equivalent deliveries; changed analyses remain reviewable.
  const json = JSON.stringify(canonical(event));
  return { ...event, json, key: createHash('sha256').update(json).digest('hex') };
}

export function acceptEvent(db, event, now = Date.now()) {
  return transaction(db, () => {
    const result = db.prepare(`INSERT OR IGNORE INTO retell_webhook_events
      (event_key,call_id,event,received_at,payload) VALUES (?,?,?,?,?)`).run(event.key, event.call.call_id, event.event, now, event.json);
    if (event.review.disposition === 'DNC') {
      db.prepare(`INSERT INTO retell_webhook_optouts VALUES (?,?,?,?,NULL)
        ON CONFLICT(call_id) DO UPDATE SET phone=COALESCE(retell_webhook_optouts.phone,excluded.phone)`).run(
        event.call.call_id, event.phone, Number(event.review.internalTest), now);
    }
    return { duplicate: result.changes === 0 };
  });
}

export function drainEvents(db, limit = 100) {
  const pending = db.prepare("SELECT * FROM retell_webhook_events WHERE status='pending' ORDER BY received_at,rowid LIMIT ?").all(limit);
  for (const event of pending) {
    try {
      transaction(db, () => {
        const incoming = JSON.parse(event.payload);
        const previous = db.prepare('SELECT * FROM retell_webhook_calls WHERE call_id=?').get(event.call_id);
        const rank = stages[event.event];
        const useIncoming = !previous || rank > previous.stage;
        // Equal-stage conflicting revisions stay in the inbox for human review;
        // receipt time alone cannot establish vendor revision order.
        const call = useIncoming ? incoming.call : JSON.parse(previous.call_json);
        const review = useIncoming ? incoming.review : JSON.parse(previous.review_json);
        const sameStageConflict = previous && rank === previous.stage &&
          JSON.stringify(canonical(incoming.call)) !== JSON.stringify(canonical(JSON.parse(previous.call_json)));
        if (db.prepare('SELECT 1 FROM retell_webhook_optouts WHERE call_id=?').get(event.call_id)) review.disposition = 'DNC';
        db.prepare(`INSERT INTO retell_webhook_calls VALUES (?,?,?,?,?,?) ON CONFLICT(call_id) DO UPDATE SET
          stage=excluded.stage, received_at=excluded.received_at, call_json=excluded.call_json,
          review_json=excluded.review_json, conflict=excluded.conflict`).run(
          event.call_id, Math.max(rank,previous?.stage ?? 0), Math.max(event.received_at,previous?.received_at ?? 0),
          JSON.stringify(call),JSON.stringify(review),Number(Boolean(previous?.conflict || sameStageConflict)));
        db.prepare("UPDATE retell_webhook_events SET status='processed',attempts=attempts+1,error_code=NULL WHERE event_key=?").run(event.event_key);
      });
    } catch {
      db.prepare(`UPDATE retell_webhook_events SET attempts=attempts+1,
        status=CASE WHEN attempts+1 >= 5 THEN 'dead_letter' ELSE 'pending' END,
        error_code='PROCESSING_FAILED' WHERE event_key=?`).run(event.event_key);
    }
  }
  return pending.length;
}

// Same append-only DNC file consumed by the owner's existing dialer. Never
// replace it, remove entries, or refresh its registry-sync timestamp.
export function flushSuppressions(db, path) {
  // Reconcile all durable opt-outs, including after an older DNC backup is
  // restored. Already acknowledged suppressions must never silently disappear.
  const rows = db.prepare('SELECT * FROM retell_webhook_optouts WHERE internal_test=0 AND phone IS NOT NULL').all();
  if (!rows.length) return 0;
  if (!path) throw new Error('DNC file required');
  const fd = openSync(path, constants.O_RDWR | constants.O_APPEND | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || (info.mode & 0o077)) throw new Error('DNC file must be private (0600)');
    const contents = readFileSync(fd, 'utf8');
    const known = new Set(contents.split(/\r?\n/).map(line => line.trim()));
    const added = [...new Set(rows.map(row => row.phone))].filter(phone => !known.has(phone));
    if (added.length) {
      const text = Buffer.from(`${contents.endsWith('\n') || !contents ? '' : '\n'}${added.join('\n')}\n`);
      let written = 0;
      while (written < text.length) written += writeSync(fd, text, written, text.length-written);
    }
    // Even if a previous attempt appended before crashing, fsync before marking
    // durable. Replays cannot duplicate lines or lose suppression evidence.
    fsyncSync(fd);
    transaction(db, () => {
      for (const row of rows) if (row.synced_at === null) db.prepare('UPDATE retell_webhook_optouts SET synced_at=? WHERE call_id=?').run(Date.now(),row.call_id);
    });
    return added.length;
  } finally { closeSync(fd); }
}

export function webhookStatus(db) {
  return {
    events: Object.fromEntries(db.prepare('SELECT status,COUNT(*) AS count FROM retell_webhook_events GROUP BY status').all().map(row => [row.status,row.count])),
    calls: db.prepare('SELECT COUNT(*) AS count FROM retell_webhook_calls').get().count,
    conflicts: db.prepare('SELECT COUNT(*) AS count FROM retell_webhook_calls WHERE conflict=1').get().count,
    pendingSuppressions: db.prepare('SELECT COUNT(*) AS count FROM retell_webhook_optouts WHERE internal_test=0 AND synced_at IS NULL').get().count,
  };
}

export function exportReviewQueue(db) {
  return {
    source: db.prepare("SELECT value FROM settings WHERE name='source'").get().value,
    observedAt: Date.now(), stripe: [],
    retell: db.prepare('SELECT * FROM retell_webhook_calls ORDER BY call_id').all().map(row => ({
      call: JSON.parse(row.call_json), review: { ...JSON.parse(row.review_json), conflictingEvents: Boolean(row.conflict), reviewRequired: true },
    })),
  };
}
