import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build,validate} from './build.mjs';
import {resolveDestination} from './local-model.mjs';
import {replay} from './offline-routes.mjs';
import {reviewFromRetell} from './outcomes.mjs';
for(const variant of ['A','B','C'])test(`${variant}: Automated introduction advances automatically with no recording/conversation consent`,()=>{
 const b=build(variant),start=resolveDestination(b,b.flow.start_node_id),transfer=resolveDestination(b,'transfer_reset_recipient');
 for(const [resolved,id]of [[start,'discovery'],[transfer,'transfer_need']]){assert.equal(resolved.node.id,id);assert.equal(resolved.spoken.length,1);assert.match(resolved.spoken[0],/^Hey, this is \{\{assistant_name\}\}, an automated assistant with Bellview CE/);assert.match(resolved.spoken[0],/recorded and transcribed/);assert.doesNotMatch(resolved.spoken[0],/consent|permission|\?/i);}
 assert.ok(!b.flow.nodes.some(n=>/consent/.test(n.id)));assert.ok(!JSON.stringify(b.flow).includes('processing_consent'));
 assert.equal(transfer.variables.transferred_prospect,'true');assert.equal(transfer.variables.fresh_license_category,undefined);
 const r=replay({choices:[{to:'completed'}]},b);assert.deepEqual(r.trace.slice(0,3),['reset_recipient','opening','discovery']);assert.equal(r.variables.bv_disposition,'CE_COMPLETED');
});
test('automatic disclosure cannot gain a second outgoing edge',()=>{
 const b=build();b.flow.nodes.find(n=>n.id==='opening').edges.push({id:'bad',destination_node_id:'discovery',transition_condition:{type:'prompt',prompt:'yes'}});assert.throws(()=>validate(b),/automatic disclosure/);
});
test('DNC captures disposition before hangup and produces a do-not-call note even without analysis',()=>{
 const r=replay({start:'opening',choices:[{global:'dnc'}]});assert.deepEqual(r.trace,['opening','dnc','finish_dnc']);assert.equal(r.variables.bv_disposition,'DNC');assert.doesNotMatch(r.closing.text,/\?/);
 const note=reviewFromRetell({collected_dynamic_variables:r.variables,call_analysis:{custom_analysis_data:{disposition:'INTERESTED',do_not_call:false}}});assert.equal(note.disposition,'DNC');assert.equal(note.context.do_not_call,true);assert.equal(note.context.dnc_request_note,'Recipient requested no further calls.');
 const specified=reviewFromRetell({call_analysis:{custom_analysis_data:{do_not_call:true,dnc_request_note:'Asked for no more calls.'}}});assert.equal(specified.context.dnc_request_note,'Asked for no more calls.');
});
