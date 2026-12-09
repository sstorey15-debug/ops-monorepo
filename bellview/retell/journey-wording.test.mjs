import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {definition} from './definition.mjs';
import {loadSources} from './sources.mjs';
import {approvedPricing} from './facts.mjs';

// These assertions verify compiled speech boundaries and native routing inputs,
// not the model's interpretation of those inputs.
test('conditional prospect discovery and fixed website guidance retain their stage boundaries',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
  assert.equal(by.discovery.instruction.type,'prompt');
  assert.match(by.discovery.instruction.text,/Have you finished your CE for this renewal/);
  assert.match(by.discovery.instruction.text,/prospect_renewal_verified is exactly true/);
  assert.match(by.discovery.instruction.text,/intended prospect rather than staff/);
  assert.doesNotMatch(by.discovery.instruction.text,/December|\$79|final exam/);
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
  if(d.static) assert.equal(by.get(id).instruction.text,prices.render(d.instruction),id);
  else {
   assert.ok(by.get(id).instruction.text.startsWith(prices.render(d.instruction)),id);
   assert.doesNotMatch(by.get(id).instruction.text,/^#{1,6} |Current Markdown source excerpts|Canonical outcomes/m);
  }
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
 assert.match(by.support.global_node_setting.condition,/need not use the words verify or guarantee/);
 assert.match(by.product_question.global_node_setting.condition,/Any question about personal eligibility/);
 assert.ok(by.discovery.finetune_transition_examples.some(e=>e.destination_node_id==='dnc'),'actual future opt-out example remains');
});

test('bundle observation and selection use fixed speech while preserving completed checkout progress',()=>{
 for(const variant of ['A','B','C']){
  const b=build(variant),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
  for(const id of ['bundle','bundle_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'What bundle options do you see on the website?');
  }
  for(const id of ['bundle_select','bundle_select_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'Please select the bundle you chose. Have you opened its checkout?');
   assert.ok(by[id].edges.some(e=>e.destination_node_id==='website_directed'));
  }
  assert.ok(by.bundle.edges.some(e=>e.destination_node_id==='bundle_select'));
  assert.match(by.bundle.edges.find(e=>e.destination_node_id==='checkout_total').transition_condition.prompt,/Without an affirmative report of checkout being open/);
  for(const id of ['bundle','bundle_select']) assert.match(by[id].edges.find(e=>e.destination_node_id==='checkout_total').transition_condition.prompt,/Any such concern requires support even when checkout is open/);
  assert.match(by.bundle.edges.find(e=>e.destination_node_id==='bundle_select').transition_condition.prompt,/need not explicitly say/);
  assert.ok(by.bundle.finetune_transition_examples.some(e=>e.destination_node_id==='support'&&e.transcript.at(-1).content.includes('bundle is missing')));
  assert.ok(by.bundle.edges.some(e=>e.destination_node_id==='checkout_total'),'already-completed progress skips redundant selection');
  assert.ok(by.bundle_retry.edges.some(e=>e.destination_node_id==='bundle_select_retry'));
  assert.ok(by.bundle_select_retry.edges.some(e=>e.destination_node_id==='checkout_total_retry'));
  assert.equal(by.bundle.else_edge.destination_node_id,'bundle_retry');
  assert.equal(by.bundle_retry.else_edge.destination_node_id,'support');
  assert.equal(by.bundle_select.else_edge.destination_node_id,'bundle_select_retry');
  assert.equal(by.bundle_select_retry.else_edge.destination_node_id,'support');
 }
});


test('checkout price gate speaks the complete documented price and requests material terms verification',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  for(const id of ['checkout_total','checkout_total_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'Does checkout show the bundle you chose at a $110.20 total—$79.00 tuition plus $31.20 in reporting fees—with access, completion, equipment, and refund terms that you understand and accept, and are you ready to continue privately?');
   assert.ok(by[id].edges.some(e=>e.destination_node_id==='support'&&/Price differs or a material term/.test(e.transition_condition.prompt)));
  }
 }
});


test('private payment speech requests only non-sensitive status without promising enrollment',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  for(const id of ['private_payment','private_payment_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'Please follow the checkout instructions privately when you are ready. If you have already submitted payment, do not submit it again. Do not say payment details aloud. I cannot verify payment or enrollment. Let me know only whether you submitted it or encountered an error.');
   assert.ok(by[id].edges.some(e=>e.destination_node_id==='payment_pending'));
   assert.ok(by[id].finetune_transition_examples.some(e=>e.destination_node_id==='payment_pending'&&e.id.endsWith('__submitted_payment')));
   assert.ok(by[id].finetune_transition_examples.some(e=>!Object.hasOwn(e,'destination_node_id')&&e.id.endsWith('__not_submitted')));
  }
 }
});


test('checkout error clarification cannot invent a phone enrollment service or request private fields',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  for(const id of ['checkout_error','checkout_error_retry']){
   assert.equal(by[id].instruction.type,'static_text');
   assert.equal(by[id].instruction.text,'What error message does the page show? Please keep personal and payment details private.');
   assert.equal(by[id].else_edge.destination_node_id,'support');
   assert.ok(by[id].edges.some(e=>e.destination_node_id==='support'&&/payment is uncertain/.test(e.transition_condition.prompt)));
  }
 }
});


test('pending payment acknowledgement is fixed customer speech without internal instructions',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  assert.equal(by.payment_pending.instruction.type,'static_text');
  assert.equal(by.payment_pending.instruction.text,'You reported submitting payment. I cannot verify payment or enrollment here, so please do not submit another payment while the status is uncertain. If you need help understanding access instructions, let me know.');
  for(const destination of ['access','checkout_incomplete','support']) assert.ok(by.payment_pending.edges.some(e=>e.destination_node_id===destination));
  for(const destination of ['checkout_incomplete','completed','dnc']) assert.ok(by.payment_pending.finetune_transition_examples.some(e=>e.destination_node_id===destination));
  for(const destination of ['neutral_end','website_directed','interested']) assert.ok(!by.payment_pending.edges.some(e=>e.destination_node_id===destination),'acknowledged payment cannot have a pre-checkout ending');
 }
});


test('checkout ending is conditional fixed guidance without promising agent follow-up',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  assert.equal(by.finish_checkout_incomplete.instruction.type,'static_text');
  assert.equal(by.finish_checkout_incomplete.instruction.text,'Thank you. If you submitted payment, please wait for independent confirmation and do not pay again while the status is uncertain. Goodbye.');
  assert.equal(by.finish_checkout_incomplete.type,'end');
 }
});


test('transferred staff has a direct staff-only exit before missing-answer retry',()=>{
 const by=Object.fromEntries(build().flow.nodes.map(n=>[n.id,n]));
 assert.match(by.staff_end.global_node_setting.condition.prompt_condition.prompt,/explicit callback request takes followup/);
 for(const id of ['transfer_need','transfer_purchase','transfer_need_retry','transfer_purchase_retry']){
  assert.ok(by[id].edges.some(e=>e.destination_node_id==='staff_end'&&e.transition_condition.prompt.includes('explicit callback request')));
  assert.ok(by[id].finetune_transition_examples.some(e=>e.destination_node_id==='staff_end'));
  assert.ok(by[id].finetune_transition_examples.some(e=>e.id.endsWith('__own_answer')));
 }
});


test('transferred staff callback requests retain a direct followup option before staff ending',()=>{
 for(const variant of ['A','B','C']){
  const by=Object.fromEntries(build(variant).flow.nodes.map(n=>[n.id,n]));
  for(const id of ['transfer_need','transfer_purchase','transfer_need_retry','transfer_purchase_retry']){
   const callback=by[id].edges.find(e=>e.destination_node_id==='followup');
   assert.ok(callback);
   assert.match(callback.transition_condition.prompt,/including staff/);
   assert.match(callback.transition_condition.prompt,/No DNC/);
   assert.ok(by[id].finetune_transition_examples.some(e=>e.destination_node_id==='followup'));
  }
  assert.equal(by.finish_followup_end.type,'end');
  assert.match(by.finish_followup_end.instruction.text,/no callback is booked or guaranteed/);
 }
});
