import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {definition} from './definition.mjs';
import {loadSources} from './sources.mjs';
import {approvedPricing} from './facts.mjs';

// These assertions verify compiled speech boundaries and native routing inputs,
// not the model's interpretation of those inputs.
test('fixed discovery and website steps contain only their one-stage spoken question',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
  assert.equal(by.discovery.instruction.type,'static_text');
  assert.equal(by.discovery.instruction.text,'Have you finished your continuing education for this renewal?');
  assert.equal(by.opening.skip_response_edge.destination_node_id,'discovery');
  for(const id of ['website','website_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'Please open BellviewCE.com—Bellview, followed by C-E, dot com. Has the website loaded?');
   assert.doesNotMatch(by[id].instruction.text,/enroll now|dropdown|license number|payment|recovery attempt/i);
  }
 }
});

test('node provenance cannot append raw methodology instructions to compiled speech',()=>{
 const b=build(),by=new Map(b.flow.nodes.map(n=>[n.id,n])),prices=approvedPricing(loadSources());
 for(const d of definition('A')){
  const id=d.type==='end'?`finish_${d.id}`:d.id;
  assert.equal(by.get(id).instruction.text,prices.render(d.instruction),id);
  assert.ok(b.manifest.nodeSources[id].length>0,`${id} retains provenance`);
 }
 assert.doesNotMatch(by.get('qualification').instruction.text,/What type of license are you renewing/);
});

test('discovery eligibility and loaded website have distinct native transition examples',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
 assert.ok(by.discovery.edges.some(e=>e.destination_node_id==='support'));
 assert.match(by.discovery.edges.find(e=>e.destination_node_id==='offer').transition_condition.prompt,/WITHOUT asking to verify/);
 assert.ok(by.discovery.finetune_transition_examples.some(e=>e.destination_node_id==='support'));
 assert.ok(by.discovery.finetune_transition_examples.some(e=>e.destination_node_id==='declined'));
 for(const destination of ['bundle','website_directed']) assert.ok(by.website.finetune_transition_examples.some(e=>e.destination_node_id===destination));
 assert.match(by.website.edges.find(e=>e.destination_node_id==='website_directed').transition_condition.prompt,/explicitly say goodbye.*already have the page open/);
 assert.ok(by.website.finetune_transition_examples.some(e=>e.destination_node_id==='website_directed'&&e.transcript.at(-1).content.includes('page is open')));
 assert.match(by.dnc.global_node_setting.condition,/Refusing recording.*declined, not DNC/);
 assert.match(by.declined.global_node_setting.condition,/recording-only refusal/);
 assert.ok(by.discovery.finetune_transition_examples.some(e=>e.destination_node_id==='dnc'),'actual future opt-out example remains');
});
