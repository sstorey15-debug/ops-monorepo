import './offline-network-guard.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {build,validate,analysisFields} from './build.mjs';
import {nativeCases,nativeRequest} from './native-tests.mjs';
import {conversationScenarios} from './scenarios.mjs';
import {regressionRoutes,replay} from './offline-routes.mjs';
import {triage} from './offline-review.mjs';
import {loadSources} from './sources.mjs';
import {readFileSync} from 'node:fs';

test('active training, agent guidance and generated runtime contain no retired provider instructions',()=>{
 const retiredProvider=/webce/i;
 for(const [name,text] of Object.entries(loadSources()))assert.doesNotMatch(text,retiredProvider,name);
 for(const name of ['registry.md','runtime-knowledge.md','closer-drafts.json'])assert.doesNotMatch(readFileSync(new URL(`../agents/${name}`,import.meta.url),'utf8'),retiredProvider,name);
 for(const variant of ['A','B','C'])assert.doesNotMatch(JSON.stringify(build(variant)),retiredProvider,variant);
});

test('provider-neutral objection paths preserve both loops, layout and verified-needs guidance',()=>{
 for(const variant of ['A','B','C']) {
  const bundle=build(variant),by=Object.fromEntries(bundle.flow.nodes.map(n=>[n.id,n]));
  const counts=validate(bundle);
  assert.equal(bundle.manifest.version,'1.2.3');
  assert.equal(counts.nodes,98);assert.equal(counts.edges,352);
  for(const round of [1,2]) {
   const id=`current_provider_${round}`,node=by[id];
   assert.ok(by[`objection_${round}`].edges.some(edge=>edge.destination_node_id===id));
   assert.deepEqual(node.edges.map(edge=>edge.destination_node_id),['website',`reask_${round}`,'support','followup','interested','dnc']);
   assert.deepEqual(node.display_position,{x:(round+2)*700,y:3900});
   assert.match(node.instruction.text,/courses already purchased.*usual provider/);
   assert.match(node.instruction.text,/Respect satisfaction with an existing provider/);
   assert.match(node.instruction.text,/actual|practical needs/);
   assert.match(node.instruction.text,/only verified Bellview facts relevant/);
   assert.match(node.instruction.text,/Do not steer them toward a complaint, assume dissatisfaction/);
   assert.ok(bundle.manifest.nodeSources[id].some(ref=>ref.heading==='## 5. Current-provider objection handling'));
   assert.match(by[`objection_${round}`].instruction.text,/Use AAA/);
   for(const method of ['Reason:','Hypothetical:','Zoom-out:','One-to-ten:','Best/worst:']) assert.ok(by[`objection_${round}`].instruction.text.includes(method));
  }
  assert.ok(!by.reask_2.edges.some(edge=>edge.destination_node_id.startsWith('objection_')));
  const codes=JSON.stringify({flow:bundle.flow,agent:bundle.agent}).match(/CURRENT_PROVIDER_[A-Z_]+/g)??[];
  assert.deepEqual([...new Set(codes)],['CURRENT_PROVIDER_OTHER']);
 }
 assert.deepEqual(analysisFields.find(field=>field.name==='objections').description.match(/CURRENT_PROVIDER_[A-Z_]+/g),['CURRENT_PROVIDER_OTHER']);
});

test('native provider fixtures retain the whole category name and matched offline routes',()=>{
 const bundle=build(),cases=nativeCases(bundle);
 for(const round of [1,2]) {
  const spec=cases.find(item=>item.node===`current_provider_${round}`&&item.to==='website');
  assert.ok(spec);
  const messages=JSON.stringify(nativeRequest(bundle,spec).messages);
  assert.match(messages,/usually use another CE provider.*features that meet my needs/);
  assert.doesNotMatch(messages,/concern about the price/);
  const route=regressionRoutes.find(item=>item.start===`current_provider_${round}`);
  assert.ok(route);assert.equal(replay(route,bundle).variables.bv_disposition,route.outcome);
  assert.equal(triage({case:`edge_current_provider_${round}_1`,status:'fail'}).category,'acceptance_or_reask_route');
 }
 const journey=conversationScenarios().find(item=>item.id==='conversation_current_provider_receptive');
 assert.ok(journey);assert.match(journey.user_prompt,/another CE provider/);
});
