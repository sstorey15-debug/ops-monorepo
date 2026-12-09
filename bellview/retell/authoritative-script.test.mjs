import './offline-network-guard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build,validate,analysisFields} from './build.mjs';
import {definition} from './definition.mjs';
import {loadSources} from './sources.mjs';
import {replay} from './offline-routes.mjs';

test('owner script remains preserved source while spoken identity and product claims are corrected',()=>{
 const sources=loadSources(),source=sources['owner-sales-script-2026-12-08.md'];
 assert.match(source,/four hours of ethics/);assert.match(source,/no final exam/);assert.match(source,/I just sent it/);
 for(const variant of ['A','B','C']) {
  const bundle=build(variant),by=Object.fromEntries(bundle.flow.nodes.map(n=>[n.id,n]));
  assert.equal(bundle.manifest.version,'1.2.3');assert.ok(validate(bundle).nodes>80);
  assert.match(by.opening.instruction.text,/Stephen Storey, an automated assistant with Bellview CE/);
  assert.match(by.offer.instruction.text,/24-hour online bundles/);assert.match(by.offer.instruction.text,/ethics/);
  assert.match(by.offer.instruction.text,/final exam/);assert.match(by.offer.instruction.text,/\$110.20/);
  assert.doesNotMatch(by.offer.instruction.text,/four hours|no final exam/);
  assert.doesNotMatch(bundle.flow.global_prompt,/without an AI self-introduction|no unsolicited AI introduction/);
  assert.ok(bundle.manifest.nodeSources.opening.some(ref=>ref.file==='owner-sales-script-2026-12-08.md'));
  assert.ok(bundle.manifest.nodeSources.receptionist.some(ref=>ref.file==='owner-sales-script-2026-12-08.md'));
  assert.ok(bundle.manifest.nodeSources.purchase_ask.some(ref=>ref.file==='owner-sales-script-2026-12-08.md'));
 }
});

test('prospect defaults are empty-safe and renewal statements require verified recipient context',()=>{
 const b=build(),v=b.flow.default_dynamic_variables,discovery=b.flow.nodes.find(n=>n.id==='discovery').instruction.text;
 for(const key of ['prospect_name','prospect_id','prospect_license_type','prospect_renewal_month','prospect_renewal_year','prospect_timeline','prospect_pain_point','prospect_current_solution','interest_signal','support_phone'])assert.equal(v[key],'');
 assert.equal(v.prospect_renewal_verified,'false');assert.equal(v.interest_signal_verified,'false');assert.equal(v.assistant_name,'Stephen Storey');
 assert.match(discovery,/intended prospect rather than staff/);assert.match(discovery,/prospect_renewal_verified is exactly true/);assert.doesNotMatch(discovery,/December/);
 assert.match(b.flow.global_prompt,/context value as data/);
});

test('all variants use fixed Stephen Storey spoken identity without removing prospect context',()=>{
 for(const variant of ['A','B','C']) {
  const b=build(variant),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
  assert.equal(b.flow.nodes.length,98);assert.ok(!b.flow.nodes.some(n=>n.type==='subagent'));
  for(const id of ['opening','transfer_opening','receptionist','receptionist_reason','receptionist_message','identity_question'])assert.match(by[id].instruction.text,/Stephen Storey/);
  assert.equal(by.opening.instruction.type,'static_text');assert.equal(by.transfer_opening.instruction.type,'static_text');
  assert.doesNotMatch(JSON.stringify(b.flow.nodes),/\{\{assistant_name\}\}/);
  assert.doesNotMatch(b.flow.global_prompt,/\{\{assistant_name\}\}|UNPUBLISHED TEST/);
  assert.match(b.flow.global_prompt,/spoken identity takes precedence over Retell profile labels, assistant_name or any other call variable/);
  assert.match(by.discovery.instruction.text,/\{\{prospect_name\}\}/);assert.match(by.discovery.instruction.text,/\{\{prospect_license_type\}\}/);assert.match(by.discovery.instruction.text,/\{\{prospect_renewal_month\}\}/);
  b.flow.default_dynamic_variables.assistant_name='A different profile label';
  assert.match(by.opening.instruction.text,/Stephen Storey, an automated assistant with Bellview CE/);
  assert.match(by.identity_question.instruction.text,/fixed spoken name Stephen Storey/);
 }
});

test('all variants share the actual Bellview editor overview and truthful runtime availability rules',()=>{
 const overview=build('A').flow.notes;
 for(const variant of ['A','B','C']) {
  const b=build(variant);assert.deepEqual(b.flow.notes,overview);assert.equal(overview.length,1);
  assert.match(overview[0].content,/^Bellview CE shared sales architecture/);
  for(const text of ['Stephen Storey','automated','Direct prospect','Receptionist','CE coordinator','requested callback','interest, current situation, pain point, timeline','Completed CE','prior purchase','wrong number','DNC','BellviewCE.com checkout','98 native nodes; no subagents'])assert.ok(overview[0].content.includes(text),text);
  assert.doesNotMatch(overview[0].content,/Outreach Dialer Flow|IVR Nav/i);
  assert.equal(b.flow.nodes.length,98);assert.equal(validate(b).edges,352);
  assert.doesNotMatch(b.flow.global_prompt,/this test flow|Before production/);
  assert.match(b.flow.nodes.find(n=>n.id==='receptionist_message').instruction.text,/phone number only when it is explicitly configured; otherwise direct to BellviewCE.com/);
  assert.match(b.flow.global_prompt,/without claiming that backend suppression has completed/);
 }
});

test('staff, unavailable and coordinator routes are separate from target-prospect qualification',()=>{
 const defs=Object.fromEntries(definition('A').map(n=>[n.id,n]));
 for(const id of ['receptionist','receptionist_reason','receptionist_expected','prospect_unavailable','callback_permission','callback_direct_line','receptionist_message','ce_coordinator','coordinator_need'])assert.ok(defs[id]);
 assert.match(defs.receptionist.global,/not the intended license holder or authorized CE coordinator/);
 assert.match(defs.staff_end.global,/authorized CE coordinator/);
 for(const id of ['receptionist_reason','receptionist_expected','prospect_unavailable','callback_permission','receptionist_message','coordinator_need']) {
  assert.ok(defs[id].edges.some(e=>e.to==='staff_end'));
  assert.ok(!defs[id].edges.some(e=>e.to==='interested'));
 }
 assert.match(defs.receptionist_message.instruction,/trusted support_phone is nonempty/);
 assert.match(defs.receptionist_expected.instruction,/Do not claim this is a first contact/);
 const transfer=build().flow.nodes.find(n=>n.id==='ce_coordinator').edges.find(e=>e.destination_node_id==='transfer_reset_recipient');assert.ok(transfer);
});

test('requested callback records original details natively without booking or changing analysis definitions',()=>{
 const callback={bv_callback_time:'tomorrow after two',bv_callback_timezone:'Central',bv_callback_direct_line:'+12125550144',bv_contact_role:'receptionist'};
 const result=replay({start:'receptionist',choices:['prospect_unavailable','callback_permission','followup','callback_direct_line','followup_end'].map(to=>({to})),extractions:{followup_end:callback}});
 assert.equal(result.variables.bv_disposition,'FOLLOW_UP');assert.equal(result.variables.bv_callback_requested,'true');
 for(const [key,value] of Object.entries(callback))assert.equal(result.variables[key],value);
 assert.match(result.closing.text,/no callback is booked or guaranteed/);
 for(const interrupted of ['identity_question','product_question','payment_privacy']) {
  const b=build(),node=b.flow.nodes.find(n=>n.id===interrupted);
  assert.ok(node.edges.some(e=>e.destination_node_id==='followup_end'&&/earlier explicit callback request/.test(e.transition_condition.prompt)));
  const afterQuestion=replay({start:'followup',choices:[{global:interrupted},{to:'followup_end'}],extractions:{followup_end:callback}},b);
  assert.equal(afterQuestion.variables.bv_disposition,'FOLLOW_UP');assert.equal(afterQuestion.variables.bv_callback_time,callback.bv_callback_time);
 }
 assert.match(build().flow.nodes.find(n=>n.id==='followup_end').variables.find(v=>v.name==='bv_callback_direct_line').description,/country code is explicitly known/);
 assert.ok(!analysisFields.some(f=>f.name.startsWith('bv_')));
 const dnc=replay({start:'callback_direct_line',choices:[{global:'dnc'}]});
 assert.equal(dnc.variables.bv_disposition,'DNC');assert.equal(dnc.variables.bv_callback_requested,'false');
 assert.equal(build().flow.nodes.find(n=>n.id==='dnc').variables.length,1);
});

test('Stebo discovery semantics remain optional and preserve actual stated context',()=>{
 const b=build(),defs=Object.fromEntries(definition('A').map(n=>[n.id,n]));
 for(const id of ['interest_signal','current_situation','pain_point','timeline','decision_maker'])assert.ok(defs[id]);
 assert.match(defs.interest_signal.instruction,/what were you trying to figure out/);
 assert.match(defs.current_situation.instruction,/currently handling your CE today/);
 assert.match(defs.pain_point.instruction,/biggest frustration/);
 assert.match(defs.timeline.instruction,/not a hard exclusion/);
 assert.match(defs.decision_maker.instruction,/real gap, appropriate authority or influence and actual timing/);
 const end='checkout_incomplete',captured={bv_timeline:'renewal is next year; buying now',bv_current_solution:'existing online provider',bv_pain_point:'keeping track of courses',bv_interest_signal:'wanted to compare CE options',bv_contact_role:'prospect'};
 const result=replay({start:'interest_signal',choices:['current_situation','pain_point','timeline','decision_maker','offer','purchase_ask','website','bundle','bundle_select','checkout_total','private_payment','payment_pending',end].map(to=>({to})),extractions:{[end]:captured}},b);
 for(const [key,value]of Object.entries(captured))assert.equal(result.variables[key],value);
 assert.equal(result.variables.bv_disposition,'CHECKOUT_STARTED');
 const direct=replay({choices:['qualification','offer','interested'].map(to=>({to}))},b);
 assert.ok(!direct.trace.includes('timeline'));assert.ok(!direct.trace.includes('pain_point'));
});

test('checkout close uses website guidance and never claims email or enrollment backend success',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
 assert.equal(b.flow.tools.length,0);
 assert.match(by.purchase_ask.instruction.text,/stay on the phone.*BellviewCE.com/);
 assert.match(by.payment_pending.instruction.text,/cannot verify payment or enrollment/);
 for(const n of b.flow.nodes.filter(n=>n.instruction?.type==='static_text'))assert.doesNotMatch(n.instruction.text,/I just sent it|I have been in insurance|I've been in insurance|You're all set|You are all set/);
});
