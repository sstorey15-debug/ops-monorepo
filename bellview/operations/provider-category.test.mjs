import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCall, normalizeObjectionCode} from './ingest.mjs';
import {reviewFromRetell} from '../retell/outcomes.mjs';

const call={call_id:'call_provider_fixture',call_type:'phone_call',direction:'outbound',agent_id:'agent_fixture',agent_version:1,start_timestamp:1000,end_timestamp:2000};
const versions={'agent_fixture:1':'BV-A-1'};

test('historical named-provider categories normalize without changing the call disposition',()=>{
  const review=reviewFromRetell({...call,collected_dynamic_variables:{bv_disposition:'CE_PURCHASED'},call_analysis:{custom_analysis_data:{target_agent_reached:true,objections:'CURRENT_PROVIDER_LEGACY, CURRENT_PROVIDER_ALTERNATE, CURRENT_PROVIDER_OTHER, PRICE'}}});
  assert.deepEqual(review.objections,['CURRENT_PROVIDER_OTHER','PRICE']);
  const stored=normalizeCall(call,review,versions);
  assert.equal(stored.disposition,'CE_PURCHASED');assert.equal(stored.live,true);
  assert.deepEqual(stored.objections,['CURRENT_PROVIDER_OTHER','PRICE']);
  assert.deepEqual(normalizeCall(call,{disposition:'CE_PURCHASED',liveInsuranceAgent:true,objections:['CURRENT_PROVIDER_LEGACY','CURRENT_PROVIDER_OTHER']},versions).objections,['CURRENT_PROVIDER_OTHER']);
});

test('neutral provider normalization preserves opt-out priority and strict rejection of unrelated codes',()=>{
  const review=reviewFromRetell({...call,collected_dynamic_variables:{bv_disposition:'DNC'},call_analysis:{custom_analysis_data:{objections:'CURRENT_PROVIDER_LEGACY,UNRECOGNIZED_TAG'}}});
  assert.equal(review.disposition,'DNC');assert.equal(review.context.do_not_call,true);
  assert.deepEqual(review.objections,['CURRENT_PROVIDER_OTHER']);
  assert.equal(normalizeCall(call,review,versions).disposition,'DNC');
  assert.throws(()=>normalizeCall(call,{objections:['UNRECOGNIZED_TAG']},versions),/Invalid objection codes/);
  assert.throws(()=>normalizeCall(call,{objections:'CURRENT_PROVIDER_OTHER'},versions),/Invalid objection codes/);
  for(const invalid of ['CURRENT_PROVIDER_','CURRENT_PROVIDER_bad','CURRENT_PROVIDER_!','CURRENT_PROVIDER_'+'A'.repeat(65)]) {
    assert.equal(normalizeObjectionCode(invalid),invalid);
    assert.throws(()=>reviewFromRetell({call_analysis:{custom_analysis_data:{objections:invalid}}}),/Unknown Retell objection tag/);
  }
});
