import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runReadiness,probeRequest,resolveProbe,broadCases} from './local-readiness.mjs';
import {build} from './build.mjs';
import {routeRequest} from './local-model.mjs';
function transport(chat){return async(path,body)=>path==='/api/status'?{cloud:{disabled:true}}:path==='/api/tags'?{models:[{name:'qwen3:4b',digest:'synthetic'}]}:path==='/api/version'?{version:'test'}:chat(body);}
test('readiness probes keep expected results out of model input and vary decoding seeds',()=>{
 const spec=broadCases[0],b=build(),a=probeRequest(routeRequest(b,spec),42),c=probeRequest(routeRequest(b,{...spec,expected:'wrong',expectedResolved:'wrong'}),97);
 assert.deepEqual(a.messages,c.messages);assert.equal(a.options.seed,42);assert.equal(c.options.seed,97);assert.equal(a.options.temperature,.2);assert.ok(a.messages[0].content.startsWith(b.flow.global_prompt));
});
test('readiness resolver rejects invented destinations',async()=>{await assert.rejects(resolveProbe(build(),'invented'),/Missing destination/);});
test('journey stops at actual unexpected destination; never forces subsequent expected turns; completed results resume without inference',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'readiness-'));let calls=0;
 try{let discoveries=0,routes=0;const request=transport(async body=>{calls++;if(body.format.properties.reply){discoveries++;assert.match(body.messages[0].content,/prospect_renewal_verified/);}else routes++;return {message:{content:body.format.properties.reply?'{"reply":"Have you finished CE for this renewal?"}':'{"destination":"dnc"}'},done_reason:'stop'};});const r=await runReadiness({stage:'journeys',directory,request,progress:()=>{}});assert.equal(r.results.length,6);assert.equal(discoveries,6);assert.equal(routes,6);assert.equal(calls,12);for(const row of r.results){assert.equal(row.turns.length,1);assert.equal(row.finalNode,'finish_dnc');assert.equal(row.routeMatched,false);assert.match(row.history.at(-1).content,/Goodbye/i);}await runReadiness({stage:'journeys',directory,request,progress:()=>{}});assert.equal(calls,12);assert.equal(r.retellRequests,0);}finally{rmSync(directory,{recursive:true,force:true});}
});
test('uncertain local request retains pending evidence and blocks automatic retry',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'readiness-'));let calls=0;const request=transport(async()=>{calls++;throw Error('uncertain timeout');});try{await assert.rejects(runReadiness({stage:'broad',directory,request,progress:()=>{}}),/uncertain timeout/);const saved=JSON.parse(readFileSync(directory+'/broad.json'));assert.ok(saved.pending.requestHash);await assert.rejects(runReadiness({stage:'broad',directory,request,progress:()=>{}}),/Review interrupted/);assert.equal(calls,1);}finally{rmSync(directory,{recursive:true,force:true});}
});


test('focused readiness cases remain isolated and cannot reuse a different case selection',async()=>{
 const directory=mkdtempSync(join(tmpdir(),'readiness-focus-'));let calls=0;
 const request=transport(async()=>{calls++;return{message:{content:'{"destination":"dnc"}'},done_reason:'stop'};});
 const spec={id:'focused_optout',node:'private_payment',line:'Never call again.',expected:'dnc'};
 try{
  const r=await runReadiness({stage:'broad',cases:[spec],directory,request,progress:()=>{}});
  assert.equal(calls,2);assert.equal(r.results.length,2);assert.equal(r.summary.matches,2);
  await assert.rejects(runReadiness({stage:'broad',cases:[{...spec,line:'Different input'}],directory,request,progress:()=>{}}),/Inputs changed/);
  assert.equal(calls,2);
  await assert.rejects(runReadiness({stage:'broad',cases:[],directory,request}),/nonempty cases/);
  await assert.rejects(runReadiness({stage:'broad',cases:[spec,spec],directory,request}),/unique IDs/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
