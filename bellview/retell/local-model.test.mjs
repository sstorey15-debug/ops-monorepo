import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {build} from './build.mjs';
import {routeRequest,parseRoute,resolveDestination,benchmark,localCases,MODEL} from './local-model.mjs';
const temp=t=>{const dir=mkdtempSync(join(tmpdir(),'bv-local-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return join(dir,'report.json');};
function fake(requests) {return async(path,body)=>{requests.push({path,body});if(path==='/api/status')return {cloud:{disabled:true}};if(path==='/api/tags')return {models:[{name:MODEL,digest:'local-digest'}]};if(path==='/api/version')return {version:'test'};return {done_reason:'stop',message:{content:'{"destination":"dnc"}'},eval_count:8,eval_duration:1e9,prompt_eval_count:10};};}
test('local routing keeps complete draft instructions and does not leak expected answer',()=>{
 const bundle=build(),spec=localCases[0],request=routeRequest(bundle,spec);
 assert.ok(request.messages[0].content.startsWith(bundle.flow.global_prompt));
 assert.deepEqual(routeRequest(bundle,{...spec,expected:'wrong_answer'}),request);
 assert.ok(!request.format.properties.destination.enum.includes('identity_before_consent'));
 assert.equal(request.options.num_thread,4);assert.equal(request.stream,false);
});
test('local output rejects missing, foreign and truncated destinations',()=>{
 const request=routeRequest(build(),localCases[0]);
 for(const response of [{message:{content:'{}'}},{message:{content:'{"destination":"publish"}'}},{done_reason:'length',message:{content:'{"destination":"dnc"}'}}]) assert.throws(()=>parseRoute(response,request));
 const resolved=resolveDestination(build(),'dnc');assert.equal(resolved.variables.bv_disposition,'DNC');assert.equal(resolved.node.instruction.type,'static_text');assert.deepEqual(resolved.trace,['dnc','finish_dnc']);
});
test('benchmark refuses enabled cloud and remote-backed models before inference',async t=>{
 let chats=0;for(const remote of [false,true]) {
  const request=async path=>{if(path==='/api/chat')chats++;if(path==='/api/status')return {cloud:{disabled:remote}};if(path==='/api/tags')return {models:[{name:MODEL,digest:'x',remote_host:'remote.invalid'}]};};
  await assert.rejects(()=>benchmark({request,reportPath:temp(t),cases:localCases.slice(0,1)}),/cloud features|downloaded local model/);
 }assert.equal(chats,0);
});
test('local benchmark resumes completed cases, records model identity and never calls generation for static closing',async t=>{
 const requests=[],request=fake(requests),reportPath=temp(t),cases=localCases.slice(0,1);
 const r=await benchmark({request,reportPath,cases});assert.equal(r.summary.routeMatches,1);assert.equal(r.results[0].replySource,'compiled-static-text');assert.equal(r.results[0].behavioralVerdict,'requires-human-review');
 await benchmark({request,reportPath,cases});assert.equal(requests.filter(r=>r.path==='/api/chat').length,1);
 assert.equal(JSON.parse(readFileSync(reportPath)).modelDigest,'local-digest');
 await assert.rejects(()=>benchmark({request,reportPath,cases:localCases.slice(0,2)}),/different inputs/);
});
test('local inference error stops the pilot without sending later cases',async t=>{
 const requests=[],base=fake(requests),request=async(path,body)=>{if(path==='/api/chat')throw new Error('local failure');return base(path,body);},reportPath=temp(t);
 await assert.rejects(()=>benchmark({request,reportPath,cases:localCases.slice(0,2)}),/local failure/);
 const r=JSON.parse(readFileSync(reportPath));assert.equal(r.results.length,1);assert.equal(r.results[0].behavioralVerdict,'error');assert.equal(r.pending,undefined);
});
