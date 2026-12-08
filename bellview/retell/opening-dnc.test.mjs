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
test('each ordinary conversation node has a canonical direct opt-out exit, including global interruptions',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),canonical=b.flow.nodes.find(n=>n.id==='dnc').global_node_setting.condition;
  for(const n of b.flow.nodes.filter(n=>n.type==='conversation')) {
   if(n.skip_response_edge){assert.deepEqual(n.edges,[]);assert.equal(n.finetune_transition_examples,undefined);assert.ok(b.manifest.globalExampleSources.some(e=>e.sourceNodeId===n.id&&e.globalNodeId==='dnc'));continue;}
   const edge=n.edges.find(e=>e.destination_node_id==='dnc');assert.ok(edge,n.id);assert.match(edge.transition_condition.prompt,/Apply the relevant stop immediately; DNC has highest priority/);assert.ok(edge.transition_condition.prompt.includes(canonical));
   const r=replay({start:n.id,choices:[{to:'dnc'}]},b);assert.equal(r.variables.bv_disposition,'DNC',n.id);assert.deepEqual(r.trace.slice(-2),['dnc','finish_dnc']);
  }
 }
 const invalid=build(),faq=invalid.flow.nodes.find(n=>n.id==='identity_question');faq.edges=faq.edges.filter(e=>e.destination_node_id!=='dnc');assert.throws(()=>validate(invalid),/Missing canonical direct DNC exit/);
});
test('native examples authored on global nodes have explicit executable destination edges',()=>{
 const b=build(),pending=b.flow.nodes.find(n=>n.id==='payment_pending');
 assert.ok(pending.global_node_setting);assert.ok(pending.finetune_transition_examples.some(e=>e.destination_node_id==='completed'));
 assert.ok(pending.edges.some(e=>e.destination_node_id==='completed'));
 for(const n of b.flow.nodes) for(const example of n.finetune_transition_examples??[]) assert.ok(example.destination_node_id===undefined||[...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])].some(e=>e.destination_node_id===example.destination_node_id),`${n.id} -> ${example.destination_node_id}`);
 assert.equal(replay({start:'payment_pending',choices:[{to:'completed'}]},b).variables.bv_disposition,'CE_COMPLETED');
 pending.edges=pending.edges.filter(e=>e.destination_node_id!=='completed');assert.throws(()=>validate(b),/Native finetune example requires an explicit edge/);
});
test('global opening opt-outs and destination-free payment stays preserve all authored examples',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n])),globals=by.dnc.global_node_setting.positive_finetune_examples;
  assert.equal(globals.length,2);assert.deepEqual(b.manifest.globalExampleSources.map(x=>x.sourceExampleId),['opening__optout_priority','transfer_opening__optout_priority']);
  for(const example of globals){assert.deepEqual(Object.keys(example),['transcript']);assert.deepEqual(example.transcript,[{role:'user',content:'I do not want calls from Bellview anymore. Where can I email you instead?'}]);}
  assert.equal(b.flow.nodes.reduce((count,n)=>count+(n.finetune_transition_examples?.length??0)+(n.global_node_setting?.positive_finetune_examples?.length??0),0),96);
  for(const id of ['private_payment','private_payment_retry']) {const stay=by[id].finetune_transition_examples.find(e=>e.id.endsWith('__not_submitted'));assert.ok(stay);assert.ok(!Object.hasOwn(stay,'destination_node_id'));assert.ok(!by[id].edges.some(e=>e.destination_node_id===id));}
  const refusal=by.discovery.edges.find(e=>e.destination_node_id==='declined');assert.ok(refusal.transition_condition.prompt.includes(by.declined.global_node_setting.condition));
 }
 const wrongGlobal=build();wrongGlobal.flow.nodes.find(n=>n.id==='dnc').global_node_setting.positive_finetune_examples[0].transcript.at(-1).role='agent';assert.throws(()=>validate(wrongGlobal),/must end with a user utterance/);
 const falseSelf=build();falseSelf.flow.nodes.find(n=>n.id==='private_payment').finetune_transition_examples.find(e=>e.id.endsWith('__not_submitted')).destination_node_id='private_payment';assert.throws(()=>validate(falseSelf),/Native finetune example requires an explicit edge/);
});
