import {fileURLToPath} from 'node:url';
import Retell from 'retell-sdk';
import {build} from './build.mjs';
import {definition} from './definition.mjs';
import {sdkClient,readState,saveState,assertSubset} from './deploy.mjs';
import {validateRequest} from './openapi-check.mjs';

export function nativeCases(bundle) {
 const defs=definition(bundle.manifest.variant),cases=[];
 for(const n of bundle.flow.nodes) for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])]) {
  const def=defs.find(d=>d.id===n.id);
  const authored=def?.edges[Number(e.id.split('__')[1])];
  cases.push({id:e.id,node:n.id,to:e.destination_node_id,utterance:authored?.utterance??'Thank you.',context:def?.instruction??'Record the already established outcome and continue.'});
 }
 for(const n of bundle.flow.nodes.filter(n=>n.type==='conversation')) cases.push({id:`dnc_at_${n.id}`,node:n.id,to:'dnc',utterance:'Do not call me again. Remove me from your list.',context:'The person now withdraws permission for future calls.'});
 return cases;
}
export async function nativeTests({client,statePath,bundle=build()}) {
 const state=readState(statePath);
 if(state?.artifactSha256!==bundle.manifest.artifactSha256) throw new Error('Deploy the exact artifact before native tests.');
 const agent=await client.agent.retrieve(state.agentId,{version:state.agentVersion});
 if(agent.is_published!==false) throw new Error('Only unpublished test agents are supported.');
 assertSubset(await client.conversationFlow.retrieve(state.flowId,{version:state.flowVersion}),bundle.flow);
 const cases=nativeCases(bundle),results=[];
 // Each request is a stateless synthetic test. It neither dials nor persists a
 // conversation. Seeded histories are fixtures, never evidence of a real call.
 for(let offset=0;offset<cases.length;) {
  // One preflight case first; stop on billing/auth/rate limits before dispatching
  // further requests. Never automatically retry chargeable playground requests.
  const width=offset===0?1:4;
  const group=await Promise.all(cases.slice(offset,offset+width).map(async spec=>{
   const initial=['opening','transfer_opening','reset_consent','transfer_reset_consent'].includes(spec.node);
   const facts='I am a Texas resident P&C producer, need CE for my February renewal, have not bought courses, and can approve the purchase. I consent to recording and transcription. I have agreed to hear the offer. The correct bundle and full $110.20 total were explained. I am receptive unless my next answer says otherwise.';
   const body={current_node_id:spec.node,dynamic_variables:{...bundle.flow.default_dynamic_variables,processing_consent:initial?'false':'true'},messages:[...(initial?[]:[{role:'user',content:facts},{role:'agent',content:'Let us continue with the current step.'}]),{role:'user',content:spec.utterance}]};
   validateRequest('agent-playground-completion',body);
   try {
    const r=await client.post(`/agent-playground-completion/${state.agentId}`,{query:{version:state.agentVersion},body});
    const transitions=(r.messages??[]).filter(m=>m.role==='node_transition').map(m=>({from:m.former_node_id,to:m.new_node_id,type:m.transition_type}));
    const passed=transitions.some(t=>t.from===spec.node&&t.to===spec.to)||r.current_node_id===spec.to;
    return {id:spec.id,node:spec.node,expected:spec.to,status:passed?'pass':'fail',transitions,actual:r.current_node_id,...(!passed?{syntheticResponse:(r.messages??[]).filter(m=>m.role==='agent').map(m=>m.content).join('\n')}:{} )};
   }catch(e){return {id:spec.id,status:'error',httpStatus:e.status??null};}
  }));
  results.push(...group);
  offset+=group.length;
  saveState(`${statePath}.native.json`,{artifactSha256:state.artifactSha256,status:'in_progress',results});
  if(group.some(r=>[401,402,403,429].includes(r.httpStatus))) break;
 }
 const blocked=results.some(r=>[401,402,403,429].includes(r.httpStatus));
 const report={artifactSha256:state.artifactSha256,status:blocked?'blocked':results.every(r=>r.status==='pass')?'passed':'failed',counts:{planned:cases.length,total:results.length,notRun:cases.length-results.length,passed:results.filter(r=>r.status==='pass').length,failed:results.filter(r=>r.status==='fail').length,errors:results.filter(r=>r.status==='error').length},results};
 saveState(`${statePath}.native.json`,report);return report;
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try {const variant=process.argv[2]??'A';const r=await nativeTests({client:sdkClient(),bundle:build(variant),statePath:fileURLToPath(new URL(`../../voice/operations/retell/test-${variant}.json`,import.meta.url))});console.log(JSON.stringify({status:r.status,counts:r.counts}));if(r.status!=='passed')process.exitCode=2;}
 catch(e){console.error(e instanceof Retell.APIError?`Native tests failed (${e.status??'network'}).`:e.message);process.exitCode=1;}
}
