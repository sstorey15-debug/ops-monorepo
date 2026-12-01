import Retell from 'retell-sdk';
import { readFileSync, writeFileSync, mkdirSync, renameSync, openSync, closeSync, unlinkSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, validate } from './build.mjs';
import { digest } from './sources.mjs';
export function sdkClient(key=process.env.RETELL_API_KEY) {
 if(!key?.trim()) throw new Error('RETELL_API_KEY is missing. Supply it through secure runtime settings, never a file or CLI argument.');
 return new Retell({apiKey:key,baseURL:'https://api.retellai.com',maxRetries:0,timeout:30000});
}
export function assertSubset(actual,expected,path='response') {
 if(expected===null||typeof expected!=='object') {if(actual!==expected) throw new Error(`Remote configuration mismatch: ${path}`);return;}
 if(!actual||typeof actual!=='object'||(Array.isArray(expected)&&(!Array.isArray(actual)||actual.length!==expected.length))) throw new Error(`Remote configuration mismatch: ${path}`);
 for(const key of Object.keys(expected)) assertSubset(actual[key],expected[key],`${path}.${key}`);
}
function identity(value,label) {if(typeof value!=='string'||!/^[-\w]+$/.test(value)) throw new Error(`Invalid ${label}`);return value;}
function version(v) {if(!Number.isSafeInteger(v)||v<0) throw new Error('Invalid remote version');return v;}
export function readState(path) {return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;}
export function saveState(path,state) {
 mkdirSync(dirname(path),{recursive:true,mode:0o700});
 const temp=`${path}.${process.pid}.tmp`;writeFileSync(temp,JSON.stringify(state,null,2)+'\n',{mode:0o600});renameSync(temp,path);
}
export async function deploy({client,bundle=build(),statePath,approvedSha256}) {
 validate(bundle);
 if(approvedSha256!==bundle.manifest.artifactSha256) throw new Error('Owner approval must name the exact artifact SHA-256. Run retell:plan and review before deploying.');
 mkdirSync(dirname(statePath),{recursive:true,mode:0o700});
 const lock=`${statePath}.lock`;const fd=openSync(lock,'wx',0o600);
 let s=readState(statePath)??{schema:1,scope:'bellview-unpublished-test',variant:bundle.manifest.variant};
 const persist=()=>saveState(statePath,s);
 async function mutate(operation,fn) {
  s.pending={operation};persist();
  try {const r=await fn();delete s.pending;return r;} catch(e) {
   if([400,401,402,403,404,422,429].includes(e.status)) {delete s.pending;persist();}
   throw new Error(`Retell ${operation} failed (${e.status??'network/timeout'}). ${s.pending?'Outcome uncertain; inspect Retell and reconcile the private state before retrying to prevent duplicates.':'Correct the prerequisite, then retry.'}`);
  }
 }
 try {
  if(s.scope!=='bellview-unpublished-test'||s.variant!==bundle.manifest.variant) throw new Error('State scope/variant mismatch');
  if(s.pending) throw new Error(`Unresolved previous ${s.pending.operation}; reconcile private state with Retell before retrying.`);
  // Authentication is always read-only before the first mutation.
  await client.agent.list();
  if(s.agentId) {
   identity(s.agentId,'agent ID');identity(s.flowId,'flow ID');
   const a=await client.agent.retrieve(s.agentId,{version:version(s.agentVersion)});
   if(a.is_published!==false||a.agent_name!==s.agentName||a.response_engine?.conversation_flow_id!==s.flowId) throw new Error('Refusing to modify a published, renamed or unrelated agent. Use a new test state.');
   const f=await client.conversationFlow.retrieve(s.flowId,{version:version(s.flowVersion)});
   if(s.lastFlow) assertSubset(f,s.lastFlow);
   if(s.lastAgent) assertSubset(a,s.lastAgent);
   if(s.artifactSha256===bundle.manifest.artifactSha256) return {status:'unchanged',...s};
   if(s.simulation?.batchId) {
    const batch=await client.tests.getBatchTest(s.simulation.batchId);
    if(batch.status!=='complete') throw new Error('Wait for the active simulation batch before changing its draft version.');
    s.simulation.counts={total:batch.total_count,passed:batch.pass_count,failed:batch.fail_count,errors:batch.error_count};
    s.simulation.status=batch.fail_count||batch.error_count?'failed':'vendor_passed';
   }
   if(s.simulation?.pending) throw new Error('Reconcile the uncertain simulation write before changing its draft.');
   if(s.simulation) {s.simulations??=[];s.simulations.push(s.simulation);delete s.simulation;persist();}
  }
  // Read-only check before any writes; never silently substitute a different experiment voice.
  const v=await client.voice.retrieve(bundle.agent.voice_id);
  if(v.voice_id!==bundle.agent.voice_id) throw new Error('Configured test voice is unavailable');
  if(!s.flowId) {
   const f=await mutate('create-flow',()=>client.conversationFlow.create(bundle.flow));
   s.flowId=identity(f.conversation_flow_id,'flow ID');s.flowVersion=version(f.version);s.lastFlow=bundle.flow;persist();
  } else {
   const f=await mutate('update-flow',()=>client.conversationFlow.update(s.flowId,{...bundle.flow,version:s.flowVersion}));
   if(f.conversation_flow_id!==s.flowId) throw new Error('Wrong flow returned');s.flowVersion=version(f.version);s.lastFlow=bundle.flow;persist();
  }
  const payload={...bundle.agent,response_engine:{type:'conversation-flow',conversation_flow_id:s.flowId,version:s.flowVersion}};
  const a=s.agentId?await mutate('update-agent',()=>client.agent.update(s.agentId,{...payload,version:s.agentVersion})):await mutate('create-agent',()=>client.agent.create(payload));
  s.agentId=identity(a.agent_id,'agent ID');s.agentVersion=version(a.version);s.agentName=payload.agent_name;s.lastAgent=payload;persist();
  if(a.is_published!==false) throw new Error('Retell did not confirm an unpublished draft; do not attach it to any phone number.');
  const actualFlow=await client.conversationFlow.retrieve(s.flowId,{version:s.flowVersion});
  const actualAgent=await client.agent.retrieve(s.agentId,{version:s.agentVersion});
  assertSubset(actualFlow,bundle.flow);assertSubset(actualAgent,payload);
  if(actualAgent.is_published!==false) throw new Error('Expected unpublished draft');
  s.history??=[];
  if(!s.history.some(h=>h.artifactSha256===bundle.manifest.artifactSha256)) s.history.push({artifactSha256:bundle.manifest.artifactSha256,deployedAt:new Date().toISOString(),bundle});
  s.artifactSha256=bundle.manifest.artifactSha256;s.scriptVersion=bundle.manifest.scriptVersion;s.sourceFingerprint=digest(bundle.manifest.sources);s.validation='local-and-remote-schema-readback';delete s.simulation;persist();
  return {status:'deployed-unpublished',...s};
 } finally {closeSync(fd);unlinkSync(lock);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try {
  const args=process.argv.slice(2);const variant=['A','B','C'].includes(args[0])?args.shift():'A';
  if(args.length!==2||args[0]!=='--approve'||! /^[a-f0-9]{64}$/.test(args[1])) throw new Error('Usage: npm run retell:deploy -- [A|B|C] --approve SHA256. Review retell:plan first.');
  const statePath=fileURLToPath(new URL(`../../voice/operations/retell/test-${variant}.json`,import.meta.url));
  const r=await deploy({client:sdkClient(),bundle:build(variant),statePath,approvedSha256:args[1]});
  console.log(JSON.stringify({status:r.status,agentId:r.agentId,agentVersion:r.agentVersion,flowId:r.flowId,flowVersion:r.flowVersion,artifactSha256:r.artifactSha256}));
 } catch(e) {console.error(e instanceof Retell.APIError?`Retell request failed (${e.status??'network'}). Check runtime credentials and API permissions.`:e.message);process.exitCode=1;}
}
