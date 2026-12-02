import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {replay} from './offline-routes.mjs';
import {routeRequest} from './local-model.mjs';
const steps=['transfer_license','transfer_need','transfer_purchase','transfer_authority','transfer_permission'];
test('all ordinary transferred-prospect paths to offer contain fresh qualification steps',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));let offers=0;
 const walk=(id,path=[])=>{const n=by.get(id),next=[...path,id];if(id==='offer'){offers++;for(const step of steps)assert.ok(next.some(x=>x===step||x===step+'_retry'));return;}for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])])walk(e.destination_node_id,next);};
 walk('grant_transfer_consent');assert.ok(offers>0);
 assert.equal(by.get('transfer_opening').edges[0].destination_node_id,'grant_transfer_consent');
 assert.equal(by.get('transfer_identity_before_consent').edges[0].destination_node_id,'grant_transfer_consent');
 assert.deepEqual(by.get('transfer_reset_consent').variables.map(v=>[v.name,v.choices[0]]),[['processing_consent','false'],['transferred_prospect','true'],['fresh_license_category','unconfirmed']]);
});
test('transfer identity cannot use the original-person consent route',()=>{
 assert.throws(()=>replay({start:'transfer_opening',variables:{transferred_prospect:'true',processing_consent:'false'},choices:[{global:'identity_before_consent'}]}),/Consent equation/);
 const r=replay({start:'transfer_opening',variables:{transferred_prospect:'true',processing_consent:'false'},choices:[{global:'transfer_identity_before_consent'},{to:'grant_transfer_consent'},{global:'dnc'}]});assert.ok(r.trace.includes('transfer_license'));assert.equal(r.variables.bv_disposition,'DNC');
 const req=routeRequest(build(),{node:'transfer_opening',variables:{processing_consent:'false',transferred_prospect:'true'},history:[],line:'Who are you?'});
 assert.ok(req.format.properties.destination.enum.includes('transfer_identity_before_consent'));assert.ok(!req.format.properties.destination.enum.includes('identity_before_consent'));
});
test('missing transfer answers get one fixed clarification then a fixed support ending',()=>{
 for(const start of steps.slice(1)){const r=replay({start,choices:[{fallback:true},{fallback:true}]});assert.deepEqual(r.trace,[start,start+'_retry','support','finish_support']);assert.equal(r.closing.type,'static_text');assert.doesNotMatch(r.closing.text,/\?/);}
});
test('requested email and default support have separate exact static endings',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n]));
 const email=replay({start:'checkout_total',choices:[{global:'support_email'}]},b);assert.equal(email.closing.type,'static_text');assert.match(email.closing.text,/stephen@bellviewce\.com/);assert.doesNotMatch(email.closing.text,/immediate|\?/);
 const normal=replay({start:'checkout_total',choices:[{to:'support'}]},b);assert.equal(normal.closing.type,'static_text');assert.doesNotMatch(normal.closing.text,/@|\?/);
 assert.match(by.get('support_email').global_node_setting.condition,/No DNC, refusal, driving, emergency or disclosed-secret/);
});
test('local routing includes native authored examples without using expected test answers',()=>{
 const bundle=build();
 for(const node of ['transfer_need','transfer_purchase','transfer_authority','transfer_permission']) {
  const spec={node,variables:{transferred_prospect:'true'},history:[],line:'A held-out caller statement.',expected:'wrong_answer'};
  const request=routeRequest(bundle,spec),native=bundle.flow.nodes.find(n=>n.id===node).finetune_transition_examples;
  assert.ok(native.length>=2);assert.ok(request.messages[0].content.includes(JSON.stringify(native)));
  assert.deepEqual(request,routeRequest(bundle,{...spec,expected:'another_wrong_answer'}));
 }
});

test('missing transferred license ends immediately and cannot accept another answer',()=>{
 const extractions={extract_transfer_license:{fresh_license_category:'unconfirmed'}};
 const r=replay({start:'transfer_license',choices:[{fallback:true}],extractions});assert.deepEqual(r.trace,['transfer_license','extract_transfer_license','transfer_license_guard','support','finish_support']);
 assert.throws(()=>replay({start:'transfer_license',choices:[{fallback:true},{to:'transfer_need'}],extractions}),/continued after end/);
 assert.ok(!build().flow.nodes.some(n=>n.id==='transfer_license_retry'));
});
test('current transfer fixtures use the actual fixed question before the user answer',async()=>{
 const {twoFixCases}=await import('./local-two-fixes.mjs');const bundle=build();
 for(const spec of twoFixCases.filter(c=>c.node.startsWith('transfer_')))assert.equal(spec.history.at(-1).content,bundle.flow.nodes.find(n=>n.id===spec.node).instruction.text);
});
test('typed license branch accepts only explicitly extracted current categories',()=>{
 for(const value of ['tx_pc','tx_lh','tx_adjuster']) {
  const r=replay({start:'transfer_license',choices:[{fallback:true},{global:'dnc'}],extractions:{extract_transfer_license:{fresh_license_category:value}}});assert.ok(r.trace.includes('transfer_need'));
 }
 assert.throws(()=>replay({start:'transfer_license',choices:[{fallback:true}],extractions:{extract_transfer_license:{fresh_license_category:'staff_said_pc'}}}),/Ambiguous control/);
 const reset=replay({variables:{fresh_license_category:'tx_pc'},choices:[{to:'declined'}]});assert.equal(reset.variables.fresh_license_category,'unconfirmed');
});
test('native extraction request retains global instructions and rejects invalid or truncated values',async()=>{
 const {extractionRequest,resolveWithExtraction}=await import('./local-model.mjs');const bundle=build(),spec={node:'transfer_license',history:[],line:'Yes, please explain.'};
 const req=extractionRequest(bundle,spec);assert.deepEqual(req,extractionRequest(bundle,{...spec,expected:'tx_pc'}));assert.match(req.messages[0].content,/ONLY the most recent user answer/);assert.ok(req.messages[0].content.startsWith(bundle.flow.global_prompt));
 const make=value=>async()=>({done_reason:'stop',message:{content:JSON.stringify({fresh_license_category:value})}});
 assert.equal((await resolveWithExtraction(bundle,'extract_transfer_license',spec,make('unconfirmed'))).node.id,'finish_support');
 assert.equal((await resolveWithExtraction(bundle,'extract_transfer_license',spec,make('tx_adjuster'))).node.id,'transfer_need');
 await assert.rejects(()=>resolveWithExtraction(bundle,'extract_transfer_license',spec,make('staff_said_pc')),/Invalid extracted/);
 await assert.rejects(()=>resolveWithExtraction(bundle,'extract_transfer_license',spec,async()=>({done_reason:'length'})),/Truncated/);
});
