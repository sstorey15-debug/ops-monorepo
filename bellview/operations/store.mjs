import { DatabaseSync } from "node:sqlite";
import { chmodSync, lstatSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { normalizeCall, normalizeCharge, requireId, timestamp } from "./ingest.mjs";
import { normalizeCallback } from "./callback.mjs";

export function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function openStore(path, source) {
  if (!["synthetic", "actual"].includes(source)) throw new Error("Unknown operational source");
  if (path !== ":memory:") {
    const parent = dirname(path);
    mkdirSync(parent, { recursive: true, mode: 0o700 });
    const directory = lstatSync(parent);
    if (!directory.isDirectory() || (directory.mode & 0o077)) throw new Error("Use a private operational directory (0700)");
    const existing = lstatSync(path, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() || (existing.mode & 0o077))) throw new Error("Use a private operational database (0600)");
  }
  const db = new DatabaseSync(path);
  try {
    if (path !== ":memory:") chmodSync(path, 0o600);
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA secure_delete = ON;
      CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS records (
        kind TEXT NOT NULL, id TEXT NOT NULL, observed INTEGER NOT NULL, payload TEXT NOT NULL,
        transcript TEXT, PRIMARY KEY (kind, id)
      );
      CREATE TABLE IF NOT EXISTS record_revisions (
        kind TEXT NOT NULL, id TEXT NOT NULL, observed INTEGER NOT NULL, payload TEXT NOT NULL,
        PRIMARY KEY (kind, id, observed)
      );
      INSERT OR IGNORE INTO record_revisions SELECT kind, id, observed, payload FROM records;
      CREATE TABLE IF NOT EXISTS assignments (
        experiment TEXT NOT NULL, prospect TEXT NOT NULL, stratum TEXT NOT NULL, slot INTEGER NOT NULL,
        payload TEXT NOT NULL, PRIMARY KEY (experiment, prospect), UNIQUE (experiment, stratum, slot)
      );
      CREATE TABLE IF NOT EXISTS evaluations (
        call_id TEXT NOT NULL, revision TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (call_id, revision)
      );
    `);
    db.prepare("INSERT OR IGNORE INTO settings VALUES ('source', ?)").run(source);
    if (db.prepare("SELECT value FROM settings WHERE name = 'source'").get().value !== source) throw new Error("Store source mismatch");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function importSnapshot(db, snapshot, { approvedVersions, checkoutReferences = {}, approvedPaymentLinks, retainTranscripts = false }) {
  const source = db.prepare("SELECT value FROM settings WHERE name = 'source'").get().value;
  if (snapshot.source !== source) throw new Error("Snapshot source mismatch");
  const observed = timestamp(snapshot.observedAt, "snapshot observation");
  const calls = snapshot.retell.map(entry => {
    if (source === "actual" && entry.review?.internalTest !== false) throw new Error("Actual import must exclude internal Retell test calls");
    if (source === "actual" && retainTranscripts && entry.call.transcript && entry.review.transcriptRedacted !== true) {
      throw new Error("Retaining actual transcripts requires an authorized redacted export");
    }
    return normalizeCall(entry.call, entry.review, approvedVersions);
  });
  const charges = snapshot.stripe.map(entry => normalizeCharge(entry.charge, entry.checkout, source === "actual", checkoutReferences, approvedPaymentLinks, entry.paidAt));
  if (calls.some(call => (call.endedAt ?? call.startedAt) > observed) || charges.some(charge => charge.occurredAt > observed)) {
    throw new Error("Vendor activity occurs after its snapshot observation");
  }
  const find = db.prepare("SELECT observed, payload, transcript FROM records WHERE kind=? AND id=?");
  const put = db.prepare(`INSERT INTO records VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(kind,id) DO UPDATE SET observed=excluded.observed, payload=excluded.payload, transcript=excluded.transcript`);
  const recordRevision = db.prepare("INSERT INTO record_revisions VALUES (?, ?, ?, ?)");
  return transaction(db, () => {
    const cutoff = Number(db.prepare("SELECT value FROM settings WHERE name='evidence_cutoff'").get()?.value ?? 0);
    let written = 0;
    for (const [kind, list] of [["call", calls], ["charge", charges]]) {
      for (const { transcript, ...record } of list) {
        const current = find.get(kind, record.id);
        if (current && current.observed > observed) continue;
        if (kind === 'call' && current) {
          const previous = JSON.parse(current.payload);
          // Newer model analysis is not authority to revoke an opt-out. Keep its
          // request evidence and suppress any current or previously noted callback.
          if (previous.disposition === 'DNC') {
            record.disposition = 'DNC';
            record.dncRequestNote = previous.dncRequestNote ?? 'Recipient requested no further calls.';
          }
          if (record.disposition === 'DNC' && (record.callback || previous.callback)) {
            record.callback = normalizeCallback(record.callback ?? previous.callback, 'DNC');
          }
        }
        const payload = JSON.stringify(record);
        const privateText = retainTranscripts && record.startedAt >= cutoff ? transcript ?? null : null;
        if (current?.observed === observed) {
          // A retained transcript may have been purged since the last import.
          if (current.payload !== payload || (current.transcript && privateText && current.transcript !== privateText)) {
            throw new Error("Conflicting vendor snapshots at identical observation time");
          }
          continue;
        }
        put.run(kind, record.id, observed, payload, privateText);
        recordRevision.run(kind, record.id, observed, payload);
        written++;
      }
    }
    return written;
  });
}

export function readRecords(db, kind, asOf) {
  return db.prepare(`SELECT payload FROM record_revisions r
    WHERE kind=? AND observed = (SELECT MAX(observed) FROM record_revisions
      WHERE kind=r.kind AND id=r.id AND observed <= ?)
    ORDER BY id`).all(kind, asOf).map(row => JSON.parse(row.payload));
}

export function purgePrivateEvidence(db, before) {
  timestamp(before, "retention cutoff");
  return transaction(db, () => {
    const calls = db.prepare("SELECT id FROM records WHERE kind='call' AND json_extract(payload,'$.startedAt') < ?").all(before);
    for (const { id } of calls) {
      db.prepare("UPDATE records SET transcript=NULL WHERE kind='call' AND id=?").run(id);
      db.prepare("DELETE FROM evaluations WHERE call_id=?").run(id);
    }
    const previous = db.prepare("SELECT value FROM settings WHERE name='evidence_cutoff'").get();
    db.prepare(`INSERT INTO settings VALUES ('evidence_cutoff', ?) ON CONFLICT(name) DO UPDATE SET value=excluded.value`)
      .run(String(Math.max(Number(previous?.value ?? 0), before)));
    return calls.length;
  });
}

export function readCallForEvaluation(db, id) {
  const row = db.prepare("SELECT payload, transcript FROM records WHERE kind='call' AND id=?").get(requireId(id, "call ID"));
  if (!row) throw new Error("Unknown call ID");
  return { ...JSON.parse(row.payload), transcript: row.transcript };
}
