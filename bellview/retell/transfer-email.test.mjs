import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {replay} from './offline-routes.mjs';
import {routeRequest} from './local-model.mjs';
const steps=['transfer_need','transfer_purchase'];
test('all ordinary transferred-prospect paths to offer contain fresh qualification steps',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));let offers=0;
 const walk=(id,path=[])=>{const n=by.get(id),next=[...path,id];if(id==='offer'){offers++;for(const step of steps)assert.ok(next.some(x=>x===step||x===step+'_retry'));return;}for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])])walk(e.destination_node_id,next);};
 walk('transfer_reset_recipient');assert.ok(offers>0);
 assert.equal(by.get('transfer_opening').skip_response_edge.destination_node_id,'transfer_need');
 assert.deepEqual(by.get('transfer_reset_recipient').variables.map(v=>[v.name,v.choices[0]]),[['transferred_prospect','true']]);
});
test('staff global routes use recipient state without a consent gate',()=>{
 const b=build();
 for(const transferred of ['false','true']){const req=routeRequest(b,{node:'identity_question',variables:{transferred_prospect:transferred},history:[],line:'I am office staff.'});assert.ok(req.format.properties.destination.enum.includes(transferred==='true'?'staff_end':'receptionist'));assert.ok(!req.format.properties.destination.enum.includes(transferred==='true'?'receptionist':'staff_end'));}
 const r=replay({start:'transfer_reset_recipient',choices:[{global:'staff_end'}]});assert.equal(r.variables.bv_disposition,'RECEPTIONIST');assert.equal(r.variables.processing_consent,undefined);
});
test('missing transfer answers get one fixed clarification then a fixed support ending',()=>{
 for(const start of steps){const r=replay({start,choices:[{fallback:true},{fallback:true}]});assert.deepEqual(r.trace,[start,start+'_retry','support','finish_support']);assert.equal(r.closing.type,'static_text');assert.doesNotMatch(r.closing.text,/\?/);}
});
test('requested email and default support have separate exact static endings',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));
 const email=replay({start:'checkout_total',choices:[{global:'support_email'}]},b);assert.equal(email.closing.type,'static_text');assert.match(email.closing.text,/stephen@bellviewce\.com/);assert.doesNotMatch(email.closing.text,/immediate|\?/);
 const normal=replay({start:'checkout_total',choices:[{to:'support'}]},b);assert.equal(normal.closing.type,'static_text');assert.doesNotMatch(normal.closing.text,/@|\?/);
 assert.match(by.get('support_email').global_node_setting.condition,/No DNC, refusal, driving, emergency or disclosed-secret/);
});
test('local routing includes native authored examples without using expected test answers',()=>{
 const bundle=build();
 for(const node of ['transfer_need','transfer_purchase']) {
  const spec={node,variables:{transferred_prospect:'true'},history:[],line:'A held-out caller statement.',expected:'wrong_answer'};
  const request=routeRequest(bundle,spec),native=bundle.flow.nodes.find(n=>n.id===node).finetune_transition_examples;
  assert.ok(native.length>=2);assert.ok(request.messages[0].content.includes(JSON.stringify(native)));
  assert.deepEqual(request,routeRequest(bundle,{...spec,expected:'another_wrong_answer'}));
 }
});

test('catalog lists three options and advances only after the prospect chooses',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));
 for(const id of ['transfer_license','transfer_authority','transfer_permission','extract_transfer_license','transfer_license_guard'])assert.ok(!by.has(id));
 assert.equal(by.get('offer').instruction.type,'static_text');
 for(const text of ['Property and Casualty','Life and Health','Adjuster','24-hour online bundles','ethics','final exam','$110.20','Which bundle'])assert.ok(by.get('offer').instruction.text.includes(text));
 assert.match(by.get('offer').edges.find(e=>e.destination_node_id==='purchase_ask').transition_condition.prompt,/personally chooses/);
 const unclear=replay({start:'offer',choices:[{fallback:true},{fallback:true}]});assert.equal(unclear.end,'finish_support');
 const selected=replay({start:'offer',choices:[{to:'purchase_ask'},{to:'website'},{to:'website_directed'}]});assert.equal(selected.variables.bv_disposition,'WEBSITE_DIRECTED');
 assert.doesNotMatch(JSON.stringify(b.flow),/What Texas insurance license category do you hold|May I explain the option|processing_consent|fresh_license_category/);
});

test('vague bundle agreement has a clarification edge and no retry loop',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),offer=b.flow.nodes.find(n=>n.id==='offer'),retry=b.flow.nodes.find(n=>n.id==='offer_retry');
  assert.ok(offer.edges.some(e=>e.destination_node_id==='offer_retry'&&/vague agreement/.test(e.transition_condition.prompt)));
  assert.equal(retry.instruction.type,'static_text');
  assert.equal(retry.instruction.text,'Do you know which bundle you would like, or do you have questions about the options?');
  assert.ok(!retry.edges.some(e=>e.destination_node_id==='offer_retry'));
  assert.equal(retry.else_edge.destination_node_id,'support');
  assert.ok(retry.edges.some(e=>e.destination_node_id==='bundle_questions'));
  const questions=b.flow.nodes.find(n=>n.id==='bundle_questions');
  assert.equal(questions.instruction.text,'What would you like to know about the bundles?');
  assert.ok(questions.edges.some(e=>e.destination_node_id==='product_question'));
  assert.ok(questions.edges.some(e=>e.destination_node_id==='purchase_ask'));
  assert.ok(offer.finetune_transition_examples.some(e=>e.destination_node_id==='offer_retry'&&e.transcript.at(-1).content==='Yes, please.'));
 }
});

test('individual eligibility verification bypasses transfer clarification without guaranteeing fit',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));
 for(const start of ['transfer_need','transfer_need_retry','transfer_purchase','transfer_purchase_retry']) {
  const n=by.get(start),example=n.finetune_transition_examples.find(x=>x.id.endsWith('__eligibility_question'));
  assert.equal(example.destination_node_id,'support');
  assert.match(example.transcript.at(-1).content,/specific remaining requirements/);
  const r=replay({start,choices:[{to:'support'}]},b);
  assert.equal(r.end,'finish_support');assert.equal(r.variables.bv_disposition,'UNKNOWN');
  assert.ok(!r.trace.includes(start+'_retry'));
 }
 assert.match(by.get('transfer_need').edges.find(e=>e.destination_node_id==='transfer_purchase').transition_condition.prompt,/WITHOUT asking to verify or guarantee/);
 const support=by.get('support').global_node_setting.condition;
 assert.match(support,/Do not repeat a discovery question first/);
 assert.match(support,/Merely stating a partial CE need without asking for verification does not trigger support/);
 assert.match(by.get('product_question').global_node_setting.condition,/goes directly to support, even without asking for a guarantee/);
 const optout=replay({start:'transfer_need',choices:[{global:'dnc'}]},b);
 assert.equal(optout.variables.bv_disposition,'DNC');
});
