// Cross-module synthetic checks only. These do not certify webhook delivery,
// persist a live suppression list, cancel callbacks or invoke a calling adapter.
import '../retell/offline-network-guard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewFromRetell } from '../retell/outcomes.mjs';
import { importSnapshot, openStore, readRecords } from './store.mjs';

const startedAt = Date.parse('2026-12-02T16:00:00Z');
const config = { approvedVersions: { 'agent_readiness:0': 'script-readiness' } };
const fixture = () => ({
  call_id: 'call_readiness', call_type: 'phone_call', direction: 'outbound',
  agent_id: 'agent_readiness', agent_version: 0,
  start_timestamp: startedAt, end_timestamp: startedAt + 1000,
  metadata: { contact_id: 'contact_readiness' },
  collected_dynamic_variables: { bv_disposition: 'DNC' },
  call_analysis: { custom_analysis_data: {
    disposition: 'INTERESTED', target_agent_reached: true,
    dnc_request_note: 'Please never call this number again.',
  } },
});
const snapshot = (call, observedAt) => ({
  source: 'synthetic', observedAt,
  retell: [{call, review: reviewFromRetell(call)}], stripe: [],
});

test('native DNC overrides conflicting analysis through the review-to-store boundary', () => {
  using db = openStore(':memory:', 'synthetic');
  const call = fixture(), review = reviewFromRetell(call);
  assert.equal(review.disposition, 'DNC');
  assert.equal(review.context.do_not_call, true);
  assert.equal(review.context.dnc_request_note, 'Please never call this number again.');
  const data = snapshot(call, startedAt + 2000);
  assert.equal(importSnapshot(db, data, config), 1);
  assert.equal(importSnapshot(db, data, config), 0, 'duplicate export must not create another record');
  const [stored] = readRecords(db, 'call', startedAt + 3000);
  assert.equal(stored.disposition, 'DNC');
  assert.equal(stored.prospectId, 'contact_readiness');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM record_revisions').get().n, 1);
});

test('an older non-DNC export cannot replace a newer stored DNC observation', () => {
  using db = openStore(':memory:', 'synthetic');
  const call = fixture();
  importSnapshot(db, snapshot(call, startedAt + 3000), config);
  const older = structuredClone(call);
  older.collected_dynamic_variables.bv_disposition = 'INTERESTED';
  assert.equal(importSnapshot(db, snapshot(older, startedAt + 2000), config), 0);
  assert.equal(readRecords(db, 'call', startedAt + 4000)[0].disposition, 'DNC');
});

test('test-adapter evidence cannot silently enter the actual operational store', () => {
  using db = openStore(':memory:', 'actual');
  const data = {...snapshot(fixture(), startedAt + 2000), source: 'actual'};
  assert.throws(() => importSnapshot(db, data, config), /exclude internal Retell test calls/);
  assert.equal(readRecords(db, 'call', startedAt + 3000).length, 0);
});
