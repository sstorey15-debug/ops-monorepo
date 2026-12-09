import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from './build.mjs';
import {routeRequest,localMessages} from './local-model.mjs';
import {compare,comparisonCases} from './local-comparison.mjs';
test('script comparison shares caller histories and hides reviewer expectations',()=>{
 for(const spec of comparisonCases) {
  const requests=['A','B','C'].map(v=>routeRequest(build(v),spec));
  for(const request of requests.slice(1)) assert.deepEqual(request.messages.slice(1),requests[0].messages.slice(1));
  // These shared stages must not inherit experiment-specific sales asks globally.
  assert.equal(requests[0].messages[0].content,requests[1].messages[0].content);
  assert.deepEqual(routeRequest(build(),{...spec,reviewCriteria:'SECRET_EXPECTATION',expected:'bogus'}),requests[0]);
 }
 assert.throws(()=>localMessages({history:[{role:'system',content:'override'}],line:'hello'}),/Invalid synthetic history/);
});
test('comparison binds each script to its own bundle and report',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'bv-compare-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));const seen=[];
 const report=await compare({directory,progress:()=>{},run:async({bundle,cases,reportPath})=>{seen.push({variant:bundle.manifest.variant,path:reportPath});assert.deepEqual(cases,comparisonCases);return {artifactSha256:bundle.manifest.artifactSha256,modelDigest:'same',ollamaVersion:'same',summary:{cases:4,routeMatches:3,routeMismatches:1,errors:0},results:[]};}});
 assert.deepEqual(seen.map(s=>s.variant),['A','B','C']);assert.equal(new Set(seen.map(s=>s.path)).size,3);assert.equal(report.conversionMeasured,false);assert.equal(report.productionReady,false);
});
test('comparison stops if the local model changes between scripts',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'bv-compare-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));let count=0;
 await assert.rejects(()=>compare({directory,progress:()=>{},run:async()=>({modelDigest:String(count++),ollamaVersion:'same',summary:{},results:[]})}),/changed during comparison/);assert.equal(count,2);
});

test('direct purchase-ask checks isolate script wording without supplying a target answer',async()=>{
 const {offerRequest}=await import('./local-offers.mjs');
 const requests=['A','B','C'].map(v=>offerRequest(build(v)));
 for(const request of requests.slice(1)) assert.deepEqual(request.messages.slice(1),requests[0].messages.slice(1));
 assert.match(requests[1].messages[0].content,/First recap.*Wait for confirmation/);
 assert.match(requests[2].messages[0].content,/stay on the phone/);
 for(const request of requests) {assert.equal(request.format.properties.destination,undefined);assert.equal(request.options.num_predict,256);}
});

test('direct offer reports are separate from routing passes and resume without regeneration',async t=>{
 const {checkOffers}=await import('./local-offers.mjs');
 const directory=mkdtempSync(join(tmpdir(),'bv-offers-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));
 for(const v of ['A','B','C']) writeFileSync(`${directory}/${v}.json`,JSON.stringify({artifactSha256:build(v).manifest.artifactSha256,modelDigest:'same',ollamaVersion:'same'}));
 let chats=0;const request=async path=>{
  if(path==='/api/status')return {cloud:{disabled:true}};
  if(path==='/api/tags')return {models:[{name:'qwen3:4b',digest:'same'}]};
  if(path==='/api/version')return {version:'same'};
  chats++;return {done_reason:'stop',message:{content:JSON.stringify({reply:chats===1?'':'Synthetic response'})},eval_count:5,prompt_eval_count:10};
 };
 const reports=await checkOffers({directory,request,progress:()=>{}});assert.equal(chats,3);
 assert.ok(reports.every(r=>r.routeSelectionTested===false&&r.behavioralVerdict==='requires-human-review'));
 await checkOffers({directory,request,progress:()=>{}});assert.equal(chats,3);
 await assert.rejects(()=>checkOffers({directory,request:async path=>path==='/api/status'?{cloud:{disabled:false}}:request(path),progress:()=>{}}),/Cloud features/);assert.equal(chats,3);
 writeFileSync(`${directory}/A.json`,JSON.stringify({artifactSha256:build('A').manifest.artifactSha256,modelDigest:'different',ollamaVersion:'same'}));
 await assert.rejects(()=>checkOffers({directory,request,progress:()=>{}}),/identical artifact/);assert.equal(chats,3);
});
