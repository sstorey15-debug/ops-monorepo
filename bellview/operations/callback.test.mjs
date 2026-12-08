import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewFromRetell } from '../retell/outcomes.mjs';
import { normalizeCall } from './ingest.mjs';
import { openStore, importSnapshot, readRecords } from './store.mjs';
import { reportFromStore } from './report.mjs';

const start=Date.parse('2026-12-08T16:00:00Z');
const versions={'agent_callback:0':'script-callback'};
const fixture=()=>({call_id:'call_callback',call_type:'phone_call',direction:'outbound',agent_id:'agent_callback',agent_version:0,
  start_timestamp:start,end_timestamp:start+1000,duration_ms:1000,metadata:{contact_id:'contact_callback'},
  collected_dynamic_variables:{bv_disposition:'FOLLOW_UP',bv_callback_requested:'true',bv_callback_time:'Tomorrow afternoon',
    bv_callback_timezone:'Central',bv_callback_direct_line:'+15125550101',bv_contact_role:'receptionist'},
  call_analysis:{custom_analysis_data:{target_agent_reached:false}},transcript:'PRIVATE_SYNTHETIC_TRANSCRIPT'});
const snapshot=call=>({source:'synthetic',observedAt:start+2000,retell:[{call,review:reviewFromRetell(call)}],stripe:[]});

test('native staff callback details persist in existing SQLite call records without booking or transcripts',()=>{
  using db=openStore(':memory:','synthetic');
  const call=fixture();
  assert.equal(importSnapshot(db,snapshot(call),{approvedVersions:versions}),1);
  const [stored]=readRecords(db,'call',start+3000);
  assert.equal(stored.disposition,'FOLLOW_UP');assert.equal(stored.live,false);
  assert.deepEqual(stored.callback,{requested:true,status:'requested_unbooked',time:'Tomorrow afternoon',timezone:'Central',
    directLine:'+15125550101',contactRole:'receptionist',bookingConfirmed:false});
  assert.equal(stored.contactRole,'receptionist');
  assert.equal(db.prepare("SELECT transcript FROM records WHERE kind='call'").get().transcript,null);
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT payload FROM record_revisions').all()),/PRIVATE_SYNTHETIC_TRANSCRIPT/);
});

test('DNC wins over conflicting callback and sale analysis while keeping a non-actionable callback record',()=>{
  using db=openStore(':memory:','synthetic');
  const call=fixture();call.collected_dynamic_variables.bv_disposition='DNC';
  call.call_analysis.custom_analysis_data={disposition:'INTERESTED',target_agent_reached:true,dnc_request_note:'Please stop all future calls.',objections:'PRICE,UNRECOGNIZED_TAG'};
  const review=reviewFromRetell(call);
  assert.equal(review.disposition,'DNC');assert.equal(review.callback.status,'suppressed_dnc');
  assert.deepEqual(review.objections,['PRICE']);assert.equal(review.context.unrecognized_objections,true);
  importSnapshot(db,snapshot(call),{approvedVersions:versions});
  const [stored]=readRecords(db,'call',start+3000);
  assert.equal(stored.disposition,'DNC');assert.equal(stored.callback.status,'suppressed_dnc');
  assert.equal(stored.callback.bookingConfirmed,false);
  assert.equal(stored.dncRequestNote,'Please stop all future calls.');
});

test('explicit international callback numbers tolerate formatting without inventing a country code',()=>{
  const call=fixture();
  call.collected_dynamic_variables.bv_callback_direct_line='+1 (512) 555-0101';
  const review=reviewFromRetell(call);
  assert.equal(review.callback.directLine,'+15125550101');
  assert.equal(normalizeCall(call,review,versions).callback.directLine,'+15125550101');
  assert.equal(review.callback.reviewRequired,undefined);
  call.collected_dynamic_variables.bv_callback_direct_line='(512) 555-0101';
  const ambiguous=reviewFromRetell(call).callback;
  assert.equal(ambiguous.directLine,null);assert.equal(ambiguous.reviewRequired,true);
  assert.equal(ambiguous.bookingConfirmed,false);
});

test('legacy callback_request remains compatible only for a supported FOLLOW_UP disposition',()=>{
  const call=fixture();call.collected_dynamic_variables={bv_disposition:'FOLLOW_UP'};
  call.call_analysis.custom_analysis_data.callback_request='Friday after 2 PM Eastern';
  const review=reviewFromRetell(call);
  assert.equal(review.callback.time,'Friday after 2 PM Eastern');
  assert.equal(review.callback.timezone,null,'do not infer a structured timezone from unrestricted legacy text');
  call.collected_dynamic_variables.bv_disposition='UNKNOWN';
  assert.equal(reviewFromRetell(call).callback,undefined,'a stray analysis string is not proof of a callback request');
});

test('missing callback details remain unknown; malformed or sensitive extraction is dropped for review',()=>{
  const call=fixture();
  Object.assign(call.collected_dynamic_variables,{bv_callback_time:'4111 1111 1111 1111',bv_callback_timezone:'invented-zone',bv_callback_direct_line:'card 4111 1111 1111 1111'});
  const callback=reviewFromRetell(call).callback;
  assert.equal(callback.time,null);assert.equal(callback.timezone,null);assert.equal(callback.directLine,null);
  assert.equal(callback.reviewRequired,true);
  assert.doesNotMatch(JSON.stringify(callback),/4111|invented-zone/);
  call.collected_dynamic_variables.bv_disposition='DNC';
  call.call_analysis.custom_analysis_data.dnc_request_note='PRIVATE '+ 'x'.repeat(500);
  assert.equal(reviewFromRetell(call).context.dnc_request_note,'Recipient requested no further calls.');
  const review=reviewFromRetell(fixture());review.callback.status='booked';
  assert.throws(()=>normalizeCall(fixture(),review,versions),/Unverified callback booking/);
});

test('coordinator checkout is stored without falsely counting an intended-prospect conversation',()=>{
  using db=openStore(':memory:','synthetic');
  const call=fixture();call.collected_dynamic_variables={bv_disposition:'CHECKOUT_STARTED',bv_contact_role:'ce_coordinator'};
  call.call_analysis.custom_analysis_data={target_agent_reached:true};
  const review=reviewFromRetell(call);assert.equal(review.liveInsuranceAgent,false);
  importSnapshot(db,snapshot(call),{approvedVersions:versions});
  const [stored]=readRecords(db,'call',start+3000);
  assert.equal(stored.disposition,'CHECKOUT_STARTED');assert.equal(stored.live,false);assert.equal(stored.contactRole,'ce_coordinator');
  const report=reportFromStore(db,{from:start-1,to:start+3000,asOf:start+3000});
  assert.equal(report.executive.live,0);
  assert.equal(report.executive.liveConversion,null);
  const receptionist={...review,contactRole:'receptionist'};
  assert.throws(()=>normalizeCall(call,receptionist,versions),/Missing live contact evidence/);
  assert.throws(()=>normalizeCall(call,{...review,liveInsuranceAgent:true},versions),/Staff contact/);
});

test('credential disclosures are removed from callback and opt-out records before SQLite persistence',()=>{
  for (const disclosure of ['password is synthetic-secret','PIN is 0426','OTP 123456','one-time code 123456',
    'Passcode: 0426','CVV: 123','CVC2: 123','card number ends 4242','security code 123']) {
    using db=openStore(':memory:','synthetic');
    const call=fixture();
    call.collected_dynamic_variables.bv_callback_time=disclosure;
    call.call_analysis.custom_analysis_data.callback_request=disclosure;
    let review=reviewFromRetell(call);
    assert.equal(review.callback.time,null);assert.equal(review.callback.reviewRequired,true);
    assert.ok(!JSON.stringify(review).includes(disclosure));
    call.collected_dynamic_variables.bv_disposition='DNC';
    call.call_analysis.custom_analysis_data.dnc_request_note=disclosure;
    importSnapshot(db,snapshot(call),{approvedVersions:versions});
    const [stored]=readRecords(db,'call',start+3000);
    assert.equal(stored.disposition,'DNC');assert.equal(stored.callback.status,'suppressed_dnc');
    assert.equal(stored.callback.time,null);assert.equal(stored.callback.reviewRequired,true);
    assert.equal(stored.dncRequestNote,'Recipient requested no further calls.');
    assert.ok(!JSON.stringify(db.prepare('SELECT payload FROM record_revisions').all()).includes(disclosure));
  }
});

test('a later DNC suppresses previously stored callback details and subsequent analyses cannot reopen it',()=>{
  using db=openStore(':memory:','synthetic');
  const call=fixture();
  importSnapshot(db,snapshot(call),{approvedVersions:versions});
  const dnc=structuredClone(call);
  dnc.collected_dynamic_variables={bv_disposition:'DNC',bv_contact_role:'receptionist'};
  dnc.call_analysis.custom_analysis_data.dnc_request_note='No more calls, please.';
  importSnapshot(db,{...snapshot(dnc),observedAt:start+3000},{approvedVersions:versions});
  let [stored]=readRecords(db,'call',start+3500);
  assert.equal(stored.callback.time,'Tomorrow afternoon');
  assert.equal(stored.callback.status,'suppressed_dnc');
  const later=structuredClone(call);later.collected_dynamic_variables.bv_disposition='NOT_INTERESTED';
  later.collected_dynamic_variables.bv_contact_role='prospect';
  later.call_analysis.custom_analysis_data.target_agent_reached=true;
  importSnapshot(db,{...snapshot(later),observedAt:start+4000},{approvedVersions:versions});
  [stored]=readRecords(db,'call',start+5000);
  assert.equal(stored.disposition,'DNC');assert.equal(stored.callback.status,'suppressed_dnc');
  assert.equal(stored.dncRequestNote,'No more calls, please.');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM record_revisions').get().n,3);
});
