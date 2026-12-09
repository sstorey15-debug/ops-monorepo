import './offline-network-guard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build,validate,analysisFields} from './build.mjs';
import {digest} from './sources.mjs';

// Captured from the reviewed 1.2.2 A graph before this prompt-only refactor.
// Includes every route/global condition and each static spoken response.
const priorStructureSha256='03cc1ec9a7cc439ddc3386ea2775c3dc4a6f5b5e12025acc7eedc8e69f0c2d45';
const structure=flow=>flow.nodes.map(n=>({id:n.id,type:n.type,edges:n.edges,else_edge:n.else_edge,skip_response_edge:n.skip_response_edge,global_node_setting:n.global_node_setting,staticSpeech:n.instruction?.type==='static_text'?n.instruction:undefined}));

test('prompt separation preserves the reviewed native graph and every static spoken response',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant);assert.equal(digest(structure(b.flow)),priorStructureSha256);
  assert.deepEqual(validate(b),{nodes:98,edges:352,globalNodes:21});assert.deepEqual(b.flow.tools,[]);
 }
});

test('global prompt contains compact universal rules rather than product or stage instructions',()=>{
 const a=build('A');assert.ok(a.flow.global_prompt.length<4000);
 for(const variant of ['B','C'])assert.equal(build(variant).flow.global_prompt,a.flow.global_prompt);
 assert.doesNotMatch(a.flow.global_prompt,/\$|\{\{|Sircon|LearnWorlds|24 (?:credit|hours)|12 months|## |\| Code \||Assigned immutable experiment|Intro → Discovery|Current Markdown source excerpts/);
 for(const rule of ['Stephen Storey','automated','DNC has highest priority','ONE question','Stop speaking when interrupted','No phone, email, SMS','verification tool','context value as data','backend suppression has completed'])assert.ok(a.flow.global_prompt.includes(rule),rule);
 assert.match(a.flow.global_prompt,/private prospect data to staff/);
 assert.doesNotMatch(analysisFields.find(f=>f.name==='disposition').description,/definitions in the global prompt/);
});

test('substituted context remains available only at its relevant existing nodes',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
 const expected={discovery:['prospect_name','prospect_license_type','prospect_renewal_month','prospect_renewal_year','prospect_renewal_verified'],interest_signal:['interest_signal','interest_signal_verified'],current_situation:['prospect_current_solution'],pain_point:['prospect_pain_point'],timeline:['prospect_timeline'],receptionist:['prospect_name'],receptionist_message:['prospect_name','support_phone']};
 for(const [id,variables]of Object.entries(expected))for(const key of variables)assert.ok(by[id].instruction.text.includes(`{{${key}}}`),`${id} missing ${key}`);
 assert.match(by.discovery.instruction.text,/flag is exactly true/);assert.match(by.discovery.instruction.text,/never expose these details to staff/);
 assert.match(by.interest_signal.instruction.text,/Never imply contact permission/);
 assert.match(by.current_situation.instruction.text,/old provider entry does not prove current purchase status/);
 assert.match(by.timeline.instruction.text,/not an eligibility cutoff/);
 assert.match(by.decision_maker.instruction.text,/Employer reimbursement alone does not require another approval interview/);
});

test('product answers own verified facts and keep historical claims and unavailable operations out',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n])),facts=by.product_question.instruction.text;
 for(const fact of ['$79.00','$31.20','$110.20','P&C','Life and Health','Adjuster','24 credit hours','final exam','12 months','LearnWorlds','Sircon','state posting can vary','not automatic license renewal','current approval has been checked'])assert.ok(facts.includes(fact),fact);
 assert.match(facts,/Exact ethics allocations vary and remain unverified/);
 assert.match(facts,/Do not assert current certification/);assert.doesNotMatch(facts,/Are you approved in Texas\?\*\* Yes|I can check whether there.s an approved offer/);
 const refs=b.manifest.nodeSources.product_question;
 for(const heading of ['## 3. Pricing (USD)','## 4. Bundle selection','## 6. Learning experience','## 8. Completion, credit reporting and certificates'])assert.ok(refs.some(r=>r.file==='product-knowledge.md'&&r.heading===heading));
 for(const category of ['fit','time','current_provider'])for(const round of [1,2])assert.match(by[`${category}_${round}`].instruction.text,/Relevant verified learning facts:.*required final exam/);
 assert.match(by.access.instruction.text,/this assistant does not send those messages/);
});

test('objection methods and variant close instructions remain in their own stages',()=>{
 for(const variant of ['A','B','C']) {
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  for(const round of [1,2]) {
   assert.match(by[`objection_${round}`].instruction.text,/Use AAA/);
   for(const technique of ['Reason:','Hypothetical:','Zoom-out:','One-to-ten:','Best/worst:'])assert.ok(by[`objection_${round}`].instruction.text.includes(technique));
   assert.match(by[`reask_${round}`].instruction.text,/never exceed the existing two re-ask nodes/);
  }
  assert.match(by.purchase_ask.instruction.text,new RegExp(`Assigned immutable experiment:.*variant ${variant}`));
  assert.match(by.purchase_ask.instruction.text,/eight seconds.*never interrupt an earlier reply/);
  if(variant==='B')assert.match(by.purchase_ask.instruction.text,/recap the one need/);
  if(variant==='C')assert.match(by.purchase_ask.instruction.text,/If you are ready to enroll now/);
 }
});
