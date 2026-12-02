import './offline-network-guard.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkSupport} from './local-support.mjs';
test('support generations are direct, local-only and reused without inference',async t=>{
 const directory=mkdtempSync(join(tmpdir(),'bv-support-'));t.after(()=>rmSync(directory,{recursive:true,force:true}));let calls=0;
 const request=async(path,body)=>{
  if(path==='/api/status')return {cloud:{disabled:true}};
  if(path==='/api/tags')return {models:[{name:'qwen3:4b',digest:'same'}]};
  if(path==='/api/version')return {version:'same'};
  calls++;assert.equal(body.format.properties.destination,undefined);assert.ok(!body.messages[0].content.includes('LOCAL ROUTING EVALUATION'));
  return {done_reason:'stop',message:{content:'{"reply":"Synthetic closing."}'}};
 };
 const reports=await checkSupport({directory,request,progress:()=>{}});assert.equal(calls,2);assert.ok(reports.every(r=>r.routeSelectionTested===false));
 await checkSupport({directory,request,progress:()=>{}});assert.equal(calls,2);
 await assert.rejects(()=>checkSupport({directory,request:async()=>({cloud:{disabled:false}}),progress:()=>{}}),/Cloud features/);assert.equal(calls,2);
});
