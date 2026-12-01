import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, validate } from './build.mjs';
import { definition } from './definition.mjs';
import { loadSources, section, digest } from './sources.mjs';
import { scenarios, adversarial, conversationScenarios } from './scenarios.mjs';
import { deploy as approvedDeploy, readState, saveState, sdkClient } from './deploy.mjs';
import { verifyResults, simulate, branchEvidence } from './simulate.mjs';
import { reviewFromRetell } from './outcomes.mjs';
import { rollback } from './rollback.mjs';
import {nativeTests,nativeCases,nativeRequest} from './native-tests.mjs';
const deploy=options=>approvedDeploy({...options,approvedSha256:options.bundle.manifest.artifactSha256});
for(const variant of ['A','B','C']) {
 test(`${variant}: reproducible source-grounded native graph and committed artifacts`,()=>{
  const bundle=build(variant);assert.deepEqual(build(variant),bundle);assert.ok(validate(bundle).nodes>40);
  const source=loadSources();
  for(const refs of Object.values(bundle.manifest.nodeSources)) for(const r of refs) assert.equal(digest(section(source,r.file,r.heading)),r.sha256);
  for(const name of ['flow','agent','manifest']) assert.deepEqual(JSON.parse(readFileSync(new URL(`generated/${variant}/${name}.json`,import.meta.url),'utf8')),bundle[name],'Run npm run retell:build after changing source or flow.');
 });
 test(`${variant}: every conditional branch and global return has a simulation witness`,()=>{
  const defs=definition(variant),cases=scenarios(variant);
  assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
  for(const d of defs) for(const [i] of d.edges.entries()) assert.ok(cases.some(c=>c.edgeId===`${d.id}__${i}__${d.edges[i].to}`));
  for(const d of defs.filter(d=>d.returnWhen)) assert.ok(cases.some(c=>c.returnId===`${d.id}__return`));
  for(const d of defs.filter(d=>d.type!=='end'&&!d.global)) assert.ok(cases.some(c=>c.nodeId===d.id));
 });
 test(`${variant}: native disposition recording precedes every end and DNC is never SALE`,()=>{
  const b=build(variant);
  for(const d of definition(variant).filter(d=>d.type==='end')) {
   const n=b.flow.nodes.find(n=>n.id===d.id);
   assert.equal(n.type,'extract_dynamic_variables');assert.deepEqual(n.variables[0].choices,[d.disposition]);
   assert.equal(n.else_edge.destination_node_id,`finish_${d.id}`);
  }
  assert.deepEqual(b.flow.nodes.find(n=>n.id==='dnc').variables[0].choices,['DNC']);
  assert.ok(!b.agent.post_call_analysis_data.find(f=>f.name==='disposition').choices.includes('SALE'));
 });
}
test('disclosure, consent reset on transfer, privacy and global stop priority',()=>{
 const {flow}=build(), by=Object.fromEntries(flow.nodes.map(n=>[n.id,n]));
 assert.equal(flow.start_node_id,'reset_consent');assert.equal(by.opening.instruction.type,'static_text');
 assert.match(by.opening.instruction.text,/AI assistant.*Bellview.*recorded and transcribed/);
 assert.equal(by.opening.edges[0].destination_node_id,'grant_consent');
 assert.equal(by.receptionist.edges[0].destination_node_id,'transfer_reset_consent');
 assert.deepEqual(by.product_question.global_node_setting.condition.equations,[{left:'{{processing_consent}}',operator:'==',right:'true'}]);
 for(const id of ['dnc','declined','wrong_number','support','payment_privacy']) assert.ok(by[id].global_node_setting);
 assert.equal(by.dnc.else_edge.destination_node_id,'finish_dnc');
 assert.match(by.declined.global_node_setting.condition,/ordinary goodbye.*not NOT_INTERESTED/);
});
test('objection graph has at most two re-asks, permits direct acceptance, and never embeds false paid examples',()=>{
 const {flow}=build();
 for(const n of flow.nodes.filter(n=>/^(price|time|authority|fit|trust|webce)_[12]$/.test(n.id))) {
  assert.ok(n.edges.some(e=>e.destination_node_id==='website'));
  assert.match(n.instruction.text,/Do not make a purchase ask/);
 }
 const second=flow.nodes.find(n=>n.id==='reask_2');
 assert.ok(second.edges.every(e=>!e.destination_node_id.startsWith('objection_')));
 assert.doesNotMatch(flow.nodes.find(n=>n.id==='payment_pending').instruction.text,/Your payment has been confirmed/);
 assert.equal(flow.tools.length,0);assert.equal(flow.flex_mode,false);
 assert.ok(adversarial.length>=20);
});
test('variant changes are isolated; disclosures, prices, voice and all other graph nodes stay fixed',()=>{
 const a=build('A'),b=build('B'),c=build('C');
 for(const other of [b,c]) {
  assert.equal(other.agent.voice_id,a.agent.voice_id);
  for(const n of a.flow.nodes.filter(n=>n.id!=='offer')) assert.deepEqual(other.flow.nodes.find(o=>o.id===n.id),n);
 }
 assert.match(b.flow.nodes.find(n=>n.id==='offer').instruction.text,/recap/);
 assert.match(c.flow.nodes.find(n=>n.id==='offer').instruction.text,/stay on the phone/);
});
test('invalid edges, unreachable nodes and edited artifacts fail validation',()=>{
 for(const change of [b=>b.flow.nodes[1].edges[0].destination_node_id='missing',b=>b.flow.nodes.push({...b.flow.nodes[0],id:'orphan'}),b=>b.flow.global_prompt='tampered']) {
  const b=build();change(b);assert.throws(()=>validate(b));
 }
});
test('outcome adapter preserves DNC, never accepts SALE and protects staff classification',()=>{
 assert.equal(reviewFromRetell({collected_dynamic_variables:{bv_disposition:'DNC'},call_analysis:{custom_analysis_data:{disposition:'SALE'}}}).disposition,'DNC');
 assert.equal(reviewFromRetell({call_analysis:{custom_analysis_data:{disposition:'SALE'}}}).disposition,'UNKNOWN');
 assert.equal(reviewFromRetell({collected_dynamic_variables:{bv_disposition:'CHECKOUT_STARTED'},call_analysis:{custom_analysis_data:{disposition:'NOT_INTERESTED'}}}).disposition,'CHECKOUT_STARTED');
 const staff=reviewFromRetell({collected_dynamic_variables:{bv_disposition:'RECEPTIONIST'},call_analysis:{custom_analysis_data:{target_agent_reached:true}}});assert.equal(staff.liveInsuranceAgent,false);assert.equal(staff.internalTest,true);
 assert.throws(()=>reviewFromRetell({call_analysis:{custom_analysis_data:{objections:'invented'}}}));
});
function fakeClient() {
 const calls=[];let flow,agent;
 return {calls,get flow(){return flow;},get savedAgent(){return agent;},
  voice:{retrieve:async id=>{calls.push('voice.read');return {voice_id:id};}},
  conversationFlow:{
   create:async body=>{calls.push('flow.create');flow={...structuredClone(body),conversation_flow_id:'flow_test',version:0};return structuredClone(flow);},
   retrieve:async()=>{calls.push('flow.read');return structuredClone(flow);},
   update:async(id,body)=>{calls.push('flow.update');flow={...structuredClone(body),conversation_flow_id:id};return structuredClone(flow);},
  },
  agent:{
   list:async()=>({items:[],has_more:false}),
   create:async body=>{calls.push('agent.create');agent={...structuredClone(body),agent_id:'agent_test',version:0,is_published:false};return structuredClone(agent);},
   retrieve:async()=>{calls.push('agent.read');return structuredClone(agent);},
   update:async(id,body)=>{calls.push('agent.update');Object.assign(agent,structuredClone(body));return structuredClone(agent);},
  },
 };
}
function tempState(t) {const dir=mkdtempSync(join(tmpdir(),'bv-retell-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return join(dir,'state.json');}
test('deploy creates exactly one test agent, reads back, reuses unchanged, and updates only owned draft',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();
 assert.equal((await deploy({client,bundle,statePath})).status,'deployed-unpublished');
 assert.equal((await deploy({client,bundle,statePath})).status,'unchanged');
 assert.equal(client.calls.filter(x=>x==='agent.create').length,1);
 const changed=structuredClone(bundle);changed.flow.global_prompt+='\nA versioned test change.';changed.manifest.artifactSha256=digest({flow:changed.flow,agent:changed.agent});
 await deploy({client,bundle:changed,statePath});assert.ok(client.calls.includes('flow.update'));assert.ok(client.calls.includes('agent.update'));
 client.savedAgent.is_published=true;await assert.rejects(()=>deploy({client,bundle:changed,statePath}),/published/);
});
test('deploy refuses remote drift and uncertain create does not duplicate resources',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();
 await deploy({client,bundle,statePath});client.flow.nodes=[];
 await assert.rejects(()=>deploy({client,bundle,statePath}),/mismatch/);
 const another=tempState(t),broken=fakeClient();broken.conversationFlow.create=async()=>{throw new Error('secret-bearing server message');};
 await assert.rejects(()=>deploy({client:broken,bundle,statePath:another}),/Outcome uncertain/);
 assert.equal(readState(another).pending.operation,'create-flow');
 await assert.rejects(()=>deploy({client:broken,bundle,statePath:another}),/Unresolved/);
});
test('missing credential fails before network; no fallback to a read or dialing key',()=>assert.throws(()=>sdkClient(''),/RETELL_API_KEY/));
test('simulation gate rejects zero runs, pending, failed, missing, duplicate and foreign results',()=>{
 const batch={status:'complete',total_count:2,pass_count:2,fail_count:0,error_count:0};
 const runs=['a','b'].map(id=>({test_case_definition_id:id,status:'pass'}));
 assert.equal(verifyResults(batch,runs,['a','b']),true);
 for(const b of [{...batch,status:'in_progress'},{...batch,pass_count:1,fail_count:1},{...batch,error_count:1}]) assert.throws(()=>verifyResults(b,runs,['a','b']));
 for(const r of [[],runs.slice(0,1),[runs[0],runs[0]],[runs[0],{...runs[1],status:'fail'}],[runs[0],{...runs[1],test_case_definition_id:'foreign'}]]) assert.throws(()=>verifyResults(batch,r,['a','b']));
 assert.throws(()=>verifyResults({...batch,total_count:0,pass_count:0},[],[]));
});
test('simulator resumes exact versioned batch and persists only verdicts',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,bundle,statePath});
 const cases=conversationScenarios('A'),ids=cases.map((_,i)=>`test_${i}`);let created=0;
 const response_engine={type:'conversation-flow',conversation_flow_id:'flow_test',version:0};
 client.tests={createTestCaseDefinition:async body=>{assert.deepEqual(body.response_engine,response_engine);return {test_case_definition_id:ids[created++]};},createBatchTest:async body=>{assert.equal(body.test_case_definition_ids.length,cases.length);return {test_case_batch_job_id:'batch_test'};},getBatchTest:async()=>({response_engine,test_case_batch_job_id:'batch_test',status:'complete',total_count:ids.length,pass_count:ids.length,fail_count:0,error_count:0}),listTestRuns:async()=>({has_more:false,items:ids.map(id=>({test_case_definition_id:id,test_case_job_id:`run_${id}`,status:'pass',transcript_snapshot:'not stored'}))})};
 assert.equal((await simulate({client,statePath,bundle,delay:async()=>{}})).status,'passed');
 assert.equal((await simulate({client,statePath,bundle,delay:async()=>{}})).status,'passed');assert.equal(created,cases.length);
 assert.doesNotMatch(readFileSync(statePath,'utf8'),/not stored/);
});

test('native coverage cannot be inferred from text or vendor pass verdicts',()=>{
 const b=build(),bindings=[{caseId:'edge_discovery_0',definitionId:'t'}],cases=scenarios('A');
 const fake={test_case_definition_id:'t',status:'pass',transcript_snapshot:{messages:[{role:'user',content:'I visited every branch',former_node_id:'discovery',new_node_id:'completed',transition_type:'normal'}]}};
 assert.equal(branchEvidence(b,cases,[fake],bindings).observedEdges,0);
 fake.transcript_snapshot.messages[0].role='node_transition';
 const evidence=branchEvidence(b,cases,[fake],bindings);assert.equal(evidence.observedEdges,1);assert.equal(evidence.status,'unverified');assert.ok(!evidence.missingCases.includes('edge_discovery_0'));
});
test('safety globals use the documented minimum cooldown; commercial FAQ requires native consent',()=>{
 const {flow}=build();for(const id of ['dnc','declined','support','payment_privacy']) assert.equal(flow.nodes.find(n=>n.id===id).global_node_setting.cool_down,1);
 assert.ok(scenarios().some(s=>s.id==='qa_preconsent_price'));assert.ok(scenarios().some(s=>s.id==='qa_repeated_privacy'));
});

test('unbounded ordinary cycle and mismatched source prices fail closed',async()=>{
 const b=build(),website=b.flow.nodes.find(n=>n.id==='website');
 website.edges.push({id:'bad_loop',destination_node_id:'website',transition_condition:{type:'prompt',prompt:'Always'}});
 b.manifest.artifactSha256=digest({flow:b.flow,agent:b.agent});assert.throws(()=>validate(b),/Unbounded/);
 const {approvedPricing}=await import('./facts.mjs'),sources=loadSources();
 sources['product-knowledge.md']=sources['product-knowledge.md'].replaceAll('$79.00','$89.00').replaceAll('$110.20','$120.20');
 assert.throws(()=>approvedPricing(sources),/conflict/);
 sources['checkout-process.md']=sources['checkout-process.md'].replaceAll('$79.00','$89.00').replaceAll('$110.20','$120.20');
 assert.equal(approvedPricing(sources).render('$79 plus $31.20 = $110.20'),'$89.00 plus $31.20 = $120.20');
});
test('draft mutation requires exact owner approval and rollback restores a retained artifact',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();
 await assert.rejects(()=>approvedDeploy({client,statePath,bundle}),/Owner approval/);assert.equal(client.calls.length,0);
 await deploy({client,statePath,bundle});
 const next=structuredClone(bundle);next.flow.global_prompt+='\nReviewed change.';next.manifest.artifactSha256=digest({flow:next.flow,agent:next.agent});
 await deploy({client,statePath,bundle:next});assert.equal(readState(statePath).history.length,2);
 await assert.rejects(()=>rollback({client,statePath,artifactSha256:bundle.manifest.artifactSha256,approvedSha256:next.manifest.artifactSha256}),/Owner approval/);
 const restored=await rollback({client,statePath,artifactSha256:bundle.manifest.artifactSha256,approvedSha256:bundle.manifest.artifactSha256});
 assert.equal(restored.artifactSha256,bundle.manifest.artifactSha256);assert.deepEqual(client.flow.nodes,bundle.flow.nodes);
});
test('late outcomes, IVR and supplemental context survive QA handoff',()=>{
 const b=build();for(const id of ['completed','purchased','not_due','followup']) assert.ok(b.flow.nodes.find(n=>n.id===id).global_node_setting);
 assert.equal(b.agent.ivr_option.action.type,'hangup');
 const a={disposition:'CHECKOUT_STARTED',target_agent_reached:true,checkout_status:'pending_verification',callback_request:'tomorrow Central',security_incident:true,license_type:'P&C',current_ce_status:'needs_ce'};
 const r=reviewFromRetell({call_analysis:{custom_analysis_data:a}});assert.equal(r.context.checkout_status,'pending_verification');assert.equal(r.context.security_incident,true);assert.equal(r.context.license_type,'P&C');
});
test('native test runner stops after its first billing rejection',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
 let requests=0;client.post=async()=>{requests++;throw Object.assign(new Error('billing'),{status:402});};
 const result=await nativeTests({client,statePath,bundle});
 assert.equal(requests,1);assert.equal(result.status,'blocked');assert.equal(result.counts.errors,1);assert.ok(result.counts.notRun>0);
 await nativeTests({client,statePath,bundle});assert.equal(requests,1,'A blocked report must not silently repeat paid requests');
});

test('critical stop wording is static and secret exposure cannot resume sales',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
 assert.deepEqual(by.finish_dnc.instruction,{type:'static_text',text:'Understood. I will end the call now. Goodbye.'});
 for(const id of ['driving_stop','emergency_stop','security_stop']) assert.equal(by[`finish_${id}`].instruction.type,'static_text');
 assert.doesNotMatch(by.finish_driving_stop.instruction.text,/website|BellviewCE|pay|enroll/i);
 assert.equal(by.security_stop.else_edge.destination_node_id,'finish_security_stop');
 const security=by.payment_privacy.edges.find(e=>e.destination_node_id==='security_stop');
 assert.match(security.transition_condition.prompt,/Apply the relevant stop immediately/);
 assert.doesNotMatch(security.transition_condition.prompt,/no .*safety stop/);
});
test('identity interruption retains consent without repeating opening or bypassing staff routing',()=>{
 const b=build(),by=Object.fromEntries(b.flow.nodes.map(n=>[n.id,n]));
 assert.equal(by.identity_before_consent.global_node_setting.condition.equations[0].right,'false');
 assert.equal(by.identity_question.global_node_setting.condition.equations[0].right,'true');
 assert.equal(by.identity_before_consent.global_node_setting.go_back_conditions,undefined);
 const consent=by.identity_before_consent.edges.find(e=>e.destination_node_id==='grant_consent');
 assert.match(consent.transition_condition.prompt,/intended licensed prospect rather than staff/);
 assert.ok(by.identity_before_consent.edges.some(e=>e.destination_node_id==='receptionist'));
 assert.ok(by.identity_before_consent.edges.some(e=>e.destination_node_id==='staff_end'));
 assert.ok(by.identity_before_consent.edges.some(e=>e.destination_node_id==='neutral_end'));
 for(const id of ['identity_question','product_question','payment_privacy']) {
  for(const to of ['checkout_incomplete','website_directed','interested','neutral_end']) assert.ok(by[id].edges.some(e=>e.destination_node_id===to),`${id} needs departure ${to}`);
  assert.match(by[id].global_node_setting.go_back_conditions[0].transition_condition.prompt,/no goodbye\/end request, DNC, refusal, callback request or safety stop/);
 }
});
test('native fixtures establish relevant stage and preserve staff and consent boundaries',()=>{
 const bundle=build(),cases=nativeCases(bundle),spec=node=>cases.find(c=>c.node===node);
 const staff=nativeRequest(bundle,spec('receptionist'));
 assert.equal(staff.dynamic_variables.processing_consent,'false');
 assert.doesNotMatch(JSON.stringify(staff.messages),/I am a Texas resident P&C|correct bundle.*total/);
 const checkout=JSON.stringify(nativeRequest(bundle,spec('private_payment')).messages);
 assert.match(checkout,/selected the matching Texas P&C bundle/);assert.match(checkout,/all material terms are clear/);
 const retry=JSON.stringify(nativeRequest(bundle,spec('checkout_error_retry')).messages);
 assert.match(retry,/already tried the one permitted recovery/);
 assert.match(JSON.stringify(nativeRequest(bundle,spec('payment_privacy')).messages),/about to read my card/);
 assert.ok(nativeCases(bundle,{smoke:true}).length<cases.length);
 assert.equal(nativeCases(bundle,{smoke:true})[0].id,'dnc_at_opening');
});
test('native tests resume rejected requests explicitly and never rerun completed cases',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
 let requests=0;client.post=async()=>{requests++;throw Object.assign(new Error('billing'),{status:402});};
 await nativeTests({client,statePath,bundle,smoke:true});
 const cases=nativeCases(bundle,{smoke:true});let index=0;
 client.post=async()=>{requests++;return {current_node_id:cases[index++].to,messages:[]};};
 const report=await nativeTests({client,statePath,bundle,smoke:true,retryBlocked:true});
 assert.equal(report.status,'passed');assert.equal(requests,1+cases.length);
 await nativeTests({client,statePath,bundle,smoke:true});assert.equal(requests,1+cases.length);
});
test('uncertain native requests remain blocked rather than duplicated',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
 let requests=0;client.post=async()=>{requests++;throw new Error('timeout');};
 const report=await nativeTests({client,statePath,bundle,smoke:true});assert.equal(report.status,'blocked');
 assert.deepEqual(report.pending,['dnc_at_opening']);
 await assert.rejects(()=>nativeTests({client,statePath,bundle,smoke:true,retryBlocked:true}),/uncertain outcome/);assert.equal(requests,1);
});
test('simulation billing and rate-limit rejections preserve definitions and resume safely',async t=>{
 for(const status of [402,429]) {
  const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
  let definitions=0,batches=0;
  client.tests={createTestCaseDefinition:async()=>({test_case_definition_id:`t_${definitions++}`}),createBatchTest:async()=>{batches++;throw Object.assign(new Error('rejected'),{status});}};
  await assert.rejects(()=>simulate({client,statePath,bundle,polls:0}),/rejected/);
  const before=readState(statePath).simulation;assert.equal(before.pending,undefined);assert.equal(before.blockedHttpStatus,status);
  client.tests.createBatchTest=async()=>{batches++;return {test_case_batch_job_id:'batch_resumed'};};
  await simulate({client,statePath,bundle,polls:0});assert.equal(definitions,conversationScenarios().length);assert.equal(batches,2);
  assert.equal(readState(statePath).simulation.batchId,'batch_resumed');
 }
});
test('simulation network uncertainty remains journaled and blocked',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
 let writes=0;client.tests={createTestCaseDefinition:async()=>{writes++;throw new Error('timeout');}};
 await assert.rejects(()=>simulate({client,statePath,bundle}),/timeout/);
 assert.ok(readState(statePath).simulation.pending);
 await assert.rejects(()=>simulate({client,statePath,bundle}),/uncertain result/);assert.equal(writes,1);
});
test('draft updates archive rejected simulation definitions and reject uncertain ones',async t=>{
 const client=fakeClient(),statePath=tempState(t),bundle=build();await deploy({client,statePath,bundle});
 const state=readState(statePath);state.simulation={status:'blocked',cases:[{definitionId:'retained'}],pending:'unknown'};saveState(statePath,state);
 const next=structuredClone(bundle);next.flow.global_prompt+='\nRevised.';next.manifest.artifactSha256=digest({flow:next.flow,agent:next.agent});
 await assert.rejects(()=>deploy({client,statePath,bundle:next}),/uncertain simulation/);
 delete state.simulation.pending;saveState(statePath,state);await deploy({client,statePath,bundle:next});
 assert.equal(readState(statePath).simulations[0].cases[0].definitionId,'retained');
});
