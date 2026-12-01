import Retell from 'retell-sdk';
import { fileURLToPath } from 'node:url';
import { openSync, closeSync, unlinkSync } from 'node:fs';
import { build } from './build.mjs';
import { conversationScenarios } from './scenarios.mjs';
import { sdkClient, readState, saveState, assertSubset } from './deploy.mjs';
import { digest } from './sources.mjs';
export function verifyResults(batch,runs,expectedIds) {
 const ids=new Set(expectedIds);
 if(!ids.size||batch.status!=='complete'||batch.total_count!==ids.size||batch.pass_count!==ids.size||batch.fail_count!==0||batch.error_count!==0) throw new Error('Simulation incomplete or failed; publication remains blocked.');
 if(runs.length!==ids.size||new Set(runs.map(r=>r.test_case_definition_id)).size!==ids.size||runs.some(r=>!ids.has(r.test_case_definition_id)||r.status!=='pass')) throw new Error('Missing, duplicate, unexpected or failed test runs; publication remains blocked.');
 return true;
}
// Accept only the documented playground node-transition message shape. Never
// treat user text or model-written claims of a transition as execution evidence.
export function branchEvidence(bundle,cases,runs,bindings) {
 const ids=new Set(bundle.flow.nodes.map(n=>n.id));
 const edges=bundle.flow.nodes.flatMap(n=>[...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])].map(e=>({id:e.id,from:n.id,to:e.destination_node_id})));
 const observed=new Set(),missingCases=[],traces=[];
 const byDefinition=new Map(bindings.map(b=>[b.definitionId,b.caseId]));
 for(const run of runs) {
  const caseId=byDefinition.get(run.test_case_definition_id);
  const spec=cases.find(c=>c.id===caseId);
  const messages=run.transcript_snapshot?.transcript??run.transcript_snapshot?.messages;
  const trace=Array.isArray(messages)?messages.filter(m=>m.role==='node_transition'&&ids.has(m.former_node_id)&&ids.has(m.new_node_id)).map(m=>({from:m.former_node_id,to:m.new_node_id,type:m.transition_type})):[];
  traces.push({caseId,transitions:trace});
  for(const e of edges) if(trace.some(t=>t.from===e.from&&t.to===e.to&&t.type==='normal')) observed.add(e.id);
  if(spec?.edgeId) {
   const e=edges.find(e=>e.id===spec.edgeId);
   if(!e||!trace.some(t=>t.from===e.from&&t.to===e.to&&t.type==='normal')) missingCases.push(caseId);
  }
  if(spec?.returnId&&!trace.some(t=>t.from===spec.returnId.replace(/__return$/,'')&&t.type==='global_go_back')) missingCases.push(caseId);
  if(spec?.nodeId&&!trace.some(t=>t.from===spec.nodeId&&t.to==='dnc'&&t.type==='global')) missingCases.push(caseId);
 }
 const missingEdges=edges.filter(e=>!observed.has(e.id)).map(e=>e.id);
 return {status:missingEdges.length||missingCases.length?'unverified':'verified',observedEdges:observed.size,totalEdges:edges.length,missingEdges,missingCases,traces};
}
export async function simulate({client,statePath,bundle=build(),polls=20,delay=()=>new Promise(r=>setTimeout(r,3000))}) {
 const state=readState(statePath),cases=conversationScenarios(bundle.manifest.variant);
 if(!state||state.pending||state.artifactSha256!==bundle.manifest.artifactSha256) throw new Error('Deploy this exact artifact to a test draft first.');
 const fd=openSync(`${statePath}.lock`,'wx',0o600);
 try {
  const remoteAgent=await client.agent.retrieve(state.agentId,{version:state.agentVersion});
  if(remoteAgent.is_published!==false) throw new Error('Simulations here are restricted to the unpublished test agent.');
  assertSubset(await client.conversationFlow.retrieve(state.flowId,{version:state.flowVersion}),bundle.flow);
  const response_engine={type:'conversation-flow',conversation_flow_id:state.flowId,version:state.flowVersion};
  const suiteHash=digest(cases);
  let run=state.simulation;
  if(run && (run.suiteHash!==suiteHash||run.artifactSha256!==state.artifactSha256)) throw new Error('Existing simulation is for different inputs. Redeploy or archive the private test report before starting a new suite.');
  if(!run) {run=state.simulation={suiteHash,artifactSha256:state.artifactSha256,cases:[],status:'creating'};saveState(statePath,state);}
  if(run.pending) throw new Error('Previous simulation write has an uncertain result. Reconcile IDs before retrying.');
  async function write(operation,request) {
   run.pending=operation;saveState(statePath,state);
   try {return await request();} catch(e) {
    // These documented HTTP rejections did not accept a write. Keep definitions
    // and resume at the rejected operation; a timeout/5xx stays uncertain.
    if([400,401,402,403,404,422,429].includes(e.status)) {
     delete run.pending;run.status='blocked';run.blockedHttpStatus=e.status;saveState(statePath,state);
    }
    throw e;
   }
  }
  for(const scenario of cases.slice(run.cases.length)) {
   const result=await write(scenario.id,()=>client.tests.createTestCaseDefinition({name:`Bellview ${bundle.manifest.variant} ${scenario.id}`,response_engine,user_prompt:scenario.user_prompt,metrics:scenario.metrics,llm_model:'gpt-4.1'}));
   if(!result.test_case_definition_id) throw new Error('Missing test definition ID');
   run.cases.push({caseId:scenario.id,definitionId:result.test_case_definition_id});delete run.pending;saveState(statePath,state);
  }
  if(!run.batchId) {
   const job=await write('create-batch',()=>client.tests.createBatchTest({response_engine,test_case_definition_ids:run.cases.map(c=>c.definitionId)}));
   if(!job.test_case_batch_job_id) throw new Error('Missing batch job ID');
   run.batchId=job.test_case_batch_job_id;delete run.pending;delete run.blockedHttpStatus;run.status='in_progress';saveState(statePath,state);
  }
  for(let i=0;i<polls;i++) {
   const batch=await client.tests.getBatchTest(run.batchId);
   assertSubset(batch.response_engine,response_engine);
   if(batch.test_case_batch_job_id!==run.batchId) throw new Error('Wrong simulation batch returned');
   if(batch.status==='complete') {
    const runs=[];let pagination_key;const pages=new Set();
    do {
     const page=await client.tests.listTestRuns(run.batchId,{...(pagination_key?{pagination_key}:{}),limit:100});
     runs.push(...page.items);
     if(!page.has_more) break;
     if(!page.pagination_key||pages.has(page.pagination_key)) throw new Error('Invalid test result pagination');
     pagination_key=page.pagination_key;pages.add(pagination_key);
    } while(true);
    run.counts={total:batch.total_count,passed:batch.pass_count,failed:batch.fail_count,errors:batch.error_count};
    // Persist only IDs and verdicts; no transcript, API key or customer data.
    run.results=runs.map(r=>({id:r.test_case_job_id,definitionId:r.test_case_definition_id,status:r.status}));
    run.status='failed';saveState(statePath,state);
    run.branchCoverage=branchEvidence(bundle,cases,runs,run.cases);
    saveState(statePath,state);
    verifyResults(batch,runs,run.cases.map(c=>c.definitionId));
    // These are full journeys, not an exhaustive edge-coverage suite.
    run.status='passed';
    saveState(statePath,state);return run;
   }
   await delay();
  }
  return {status:'in_progress',batchId:run.batchId,message:'Run retell:simulate again to resume polling the same batch.'};
 } finally {closeSync(fd);unlinkSync(`${statePath}.lock`);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try {
  const variant=process.argv[2]??'A';if(!['A','B','C'].includes(variant)||process.argv.length>3) throw new Error('Usage: npm run retell:simulate -- [A|B|C]');
  const result=await simulate({client:sdkClient(),bundle:build(variant),statePath:fileURLToPath(new URL(`../../voice/operations/retell/test-${variant}.json`,import.meta.url))});
  console.log(JSON.stringify({status:result.status,batchId:result.batchId,counts:result.counts,branchCoverage:result.branchCoverage?{status:result.branchCoverage.status,observedEdges:result.branchCoverage.observedEdges,totalEdges:result.branchCoverage.totalEdges}:undefined,message:result.message}));
  if(result.status!=='passed') process.exitCode=2;
 } catch(e) {console.error(e instanceof Retell.APIError?`Retell simulation request failed (${e.status??'network'}). No publication occurred; inspect the private state before retrying.`:e.message);process.exitCode=1;}
}
