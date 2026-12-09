// Install the reviewed common dialogue on four existing drafts, then publish
// those exact versions. This command never creates agents/versions or calls.
import { closeSync, existsSync, openSync, readFileSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SALES_TARGETS, DIALOGUE_FIELDS, dialoguePatch, fingerprint, assertEqual, assertAgentInventory,
  assertPhoneInventory, checkTargets, inventory, phones, patchMatches, prepareState, privateVendorError,
  save, stable, validateBinding, exampleArrays } from './sync-existing.mjs';

export const UNIFIED_TARGETS=Object.freeze(SALES_TARGETS.map(({name,agentId,flowId})=>Object.freeze({name,agentId,flowId})));
export const APPROVED_STEBO_REMOVALS=Object.freeze({
  'node-od-transfer-call':'transfer_call','node-od-escalation-transfer':'transfer_call',
  'end-call-od-transfer-failed':'end','end-call-od-escalation':'end',
  'node-1796830891079':'subagent','node-1796830892645':'subagent',
});
const scope='bellview-unified-reviewed-sales';
const definitive=new Set([400,401,402,403,404,409,422,429]);
const hasBrand=value=>/webce/i.test(JSON.stringify(value));
function fail(message){throw new Error(`Unified sales sync: ${message}`);}
function checkCandidate(bundle) {
  if(bundle?.manifest?.variant!=='A')fail('the common architecture must be reviewed variant A');
  if(!Array.isArray(bundle.flow?.nodes)||bundle.flow.nodes.some(node=>['subagent','transfer_call'].includes(node.type)))fail('the reviewed common architecture must contain no template subagents or transfers');
  if(!bundle.flow.global_prompt?.includes('Stephen Storey')||hasBrand(bundle.flow)||/UNPUBLISHED TEST/.test(bundle.flow.global_prompt))fail('the reviewed Stephen Storey dialogue is required');
}
function flowStages(before,patch) {
  if(patchMatches(before,patch))return [];
  const original={nodes:before.nodes,...(Array.isArray(before.components)?{components:before.components}:{})};
  const cleared=exampleArrays(original,{clear:true}),graph=exampleArrays(patch,{clear:true});
  // Retell includes this false default even on response node types whose SDK
  // update type omits it. Missing and false are already equivalent on readback.
  cleared.nodes=cleared.nodes.map(node=>{
    if(node.skippable!==false)return node;
    const {skippable,...requestNode}=node;return requestNode;
  });
  const stages=[];
  if(!patchMatches(original,cleared,true))stages.push({kind:'flow',name:'clear-existing-examples',patch:cleared,normalizeEmptyExamples:true});
  const finalExamples=fingerprint(graph)!==fingerprint(patch);
  stages.push({kind:'flow',name:'install-common-architecture',patch:finalExamples?graph:patch,normalizeEmptyExamples:finalExamples});
  if(finalExamples)stages.push({kind:'flow',name:'attach-reviewed-examples',patch,normalizeEmptyExamples:false});
  return stages;
}
export function unifiedSalesPlan({target,flow,agent,bundle}) {
  checkCandidate(bundle);
  if(flow.components!=null&&(!Array.isArray(flow.components)||flow.components.length))fail('unreviewed local components require review before replacement');
  const candidateIds=new Set(bundle.flow.nodes.map(node=>node.id)),removed=[];
  for(const node of flow.nodes)if(!candidateIds.has(node.id)) {
    const providerRename=/^webce_[12]$/.test(node.id)&&candidateIds.has(node.id.replace('webce','current_provider'));
    const approved=target.agentId===SALES_TARGETS[0].agentId&&APPROVED_STEBO_REMOVALS[node.id]===node.type;
    if(!providerRename&&!approved)fail('unreviewed node removal; inspect the fresh draft before replacing its graph');
    removed.push({id:node.id,type:node.type});
  }
  // The user explicitly approved removal of the backed-up template transfer
  // islands. Do not invoke the older deployment's dormant-node retention path.
  const patch=dialoguePatch(bundle,{...flow,nodes:[],components:[]},{assistantName:'Stephen Storey'});
  patch.components=structuredClone(bundle.flow.components??[]);
  if(!Array.isArray(bundle.flow.notes)||bundle.flow.notes.length!==1)fail('one reviewed Bellview canvas overview is required');
  const oldNotes=flow.notes??[];
  if(!Array.isArray(oldNotes))fail('unreviewed owner canvas notes require review before replacement');
  if(fingerprint(oldNotes)!==fingerprint(bundle.flow.notes)&&oldNotes.length&&
      !(Array.isArray(oldNotes)&&oldNotes.length===1&&oldNotes[0].id==='note-flow-overview'&&/Outreach\s+Dialer\s+Flow/i.test(oldNotes[0].content??'')))fail('unreviewed owner canvas notes require review before replacement');
  patch.notes=structuredClone(bundle.flow.notes);
  const fields=agent.post_call_analysis_data;
  if(Array.isArray(fields)&&fields.filter(field=>field.name==='objections').length>1)fail('duplicate objections analysis fields');
  const replacement=bundle.agent?.post_call_analysis_data?.find(field=>field.name==='objections')?.description;
  let agentPatch=null;
  if(Array.isArray(fields)&&fields.some(field=>field.name==='objections'&&hasBrand(field.description))) {
    if(typeof replacement!=='string'||hasBrand(replacement))fail('neutral objections description required');
    agentPatch={post_call_analysis_data:fields.map(field=>field.name==='objections'?{...structuredClone(field),description:replacement}:structuredClone(field))};
  }
  if(hasBrand({...agent,...agentPatch}))fail('unreviewed provider-specific agent configuration');
  const stages=flowStages(flow,patch);
  if(agentPatch)stages.push({kind:'agent',name:'neutralize-existing-objections-description',patch:agentPatch});
  return {target,patch,agentPatch,removed,stages};
}

function pinTargets(requested,agents) {
  return requested.map(target=>{
    const agent=agents.latest[target.agentId];
    if(!agent||agent.is_published!==false)fail('each selected latest version must be an existing unpublished draft');
    const pinned={...target,agentVersion:agent.version,flowVersion:agent.response_engine?.version};
    checkTargets([pinned]);
    if(agent.response_engine?.conversation_flow_id!==target.flowId)fail('existing response-engine binding changed');
    return pinned;
  });
}
async function snapshot(client,targets,knownInventory) {
  const [agents,phoneNumbers]=await Promise.all([knownInventory??inventory(client),phones(client)]);
  const flows={},roots={},history={};
  for(const target of targets) {
    const agent=agents.latest[target.agentId];
    if(!agent||agent.version!==target.agentVersion||agent.response_engine?.conversation_flow_id!==target.flowId||agent.response_engine?.version!==target.flowVersion)fail('selected draft/version binding changed');
    const [flow,root]=await Promise.all([client.conversationFlow.retrieve(target.flowId,{version:target.flowVersion}),client.agent.getRoot(target.agentId)]);
    if(flow.conversation_flow_id!==target.flowId||flow.version!==target.flowVersion||root.agent_id!==target.agentId)fail('wrong flow or agent-root identity');
    flows[target.flowId]=flow;roots[target.agentId]=root;
    for(const binding of agents.bindings.filter(item=>item.agent_id===target.agentId&&item.version!==target.agentVersion)) {
      const oldAgent=await client.agent.retrieve(target.agentId,{version:binding.version}),engine=oldAgent.response_engine;
      if(oldAgent.agent_id!==target.agentId||oldAgent.version!==binding.version||engine?.type!=='conversation-flow'||!Number.isSafeInteger(engine.version))fail('unverifiable historical agent binding');
      const oldFlow=await client.conversationFlow.retrieve(engine.conversation_flow_id,{version:engine.version});
      if(oldFlow.conversation_flow_id!==engine.conversation_flow_id||oldFlow.version!==engine.version)fail('wrong historical flow');
      history[`${target.agentId}:${binding.version}`]={agent:oldAgent,flow:oldFlow};
    }
  }
  return {agents,phoneNumbers,flows,roots,history};
}
function compareFlow(actual,before,patch,normalizeEmptyExamples=false) {
  const protectedFields=value=>Object.fromEntries(Object.entries(stable(value)).filter(([key])=>!Object.hasOwn(patch,key)));
  assertEqual(protectedFields(actual),protectedFields(before),'protected flow settings');
  if(!patchMatches(actual,patch,normalizeEmptyExamples))fail('readback differs from the exact reviewed dialogue patch');
}
function verifySnapshot(actual,before,action) {
  const expectedAgents=structuredClone(before.agents),expectedRoots=structuredClone(before.roots);
  if(action?.kind==='agent')Object.assign(expectedAgents.latest[action.target.agentId],action.patch);
  if(action?.kind==='publish') {
    const target=action.target;expectedAgents.latest[target.agentId].is_published=true;
    expectedAgents.bindings.find(binding=>binding.agent_id===target.agentId&&binding.version===target.agentVersion).is_published=true;
    expectedRoots[target.agentId].latest_published_version=target.agentVersion;
  }
  assertAgentInventory(actual.agents,expectedAgents);assertPhoneInventory(actual.phoneNumbers,before.phoneNumbers);
  assertEqual(Object.fromEntries(Object.entries(actual.roots).map(([id,value])=>[id,stable(value)])),Object.fromEntries(Object.entries(expectedRoots).map(([id,value])=>[id,stable(value)])),'root tags, allocation and publication versions');
  assertEqual(Object.keys(actual.history).sort(),Object.keys(before.history).sort(),'historical version inventory');
  for(const [key,pair] of Object.entries(before.history)) {
    assertEqual(stable(actual.history[key].agent),stable(pair.agent),'historical agent configuration');
    assertEqual(stable(actual.history[key].flow),stable(pair.flow),'historical flow configuration');
  }
  for(const [id,flow] of Object.entries(before.flows)) {
    if(action?.kind==='flow'&&action.target.flowId===id)compareFlow(actual.flows[id],flow,action.patch,action.normalizeEmptyExamples);
    else if(action?.kind==='publish'&&action.target.flowId===id&&Object.hasOwn(flow,'is_published'))assertEqual(stable(actual.flows[id]),stable({...flow,is_published:true}),'selected flow publication marker');
    else assertEqual(stable(actual.flows[id]),stable(flow),'unchanged/concurrent flow');
  }
}
function verifyCommonConfiguration(actual,migration) {
  for(const plan of migration.plans) {
    const originalFlow=migration.before.flows[plan.target.flowId],current=actual.agents.latest[plan.target.agentId];
    const publicationState=Object.hasOwn(originalFlow,'is_published')?{is_published:current.is_published}:{};
    compareFlow(actual.flows[plan.target.flowId],{...originalFlow,...publicationState},plan.patch);
    const expectedAgent={...migration.before.agents.latest[plan.target.agentId],...plan.agentPatch};
    // Publication state is checked separately, after every publish operation.
    assertEqual(stable({...current,is_published:expectedAgent.is_published}),stable(expectedAgent),'approved agent configuration');
  }
  const architecture=flow=>Object.fromEntries([...DIALOGUE_FIELDS,'notes'].filter(key=>key!=='default_dynamic_variables').map(key=>[key,flow[key]??null]));
  for(const plan of migration.plans.slice(1))assertEqual(architecture(plan.patch),architecture(migration.plans[0].patch),'common architecture across all agents');
}
async function mutationResult(request) {
  if(typeof request?.withResponse==='function') {
    const {data,response}=await request.withResponse();
    const requestId=response.headers?.get?.('x-request-id')??response.headers?.get?.('request-id')??null;
    return {data,httpStatus:response.status,requestId:typeof requestId==='string'?requestId.slice(0,256):null};
  }
  return {data:await request,httpStatus:null,requestId:null};
}
const safeRequestId=value=>typeof value==='string'&&/^[\w.:/-]{1,256}$/.test(value)?value:null;
function summary(run,migration) {
  return {status:run.status,runId:run.id,artifactSha256:migration.artifactSha256,targets:migration.plans.map(({target,removed,patch})=>({...target,nodeCount:patch.nodes.length,subagentCount:patch.nodes.filter(node=>node.type==='subagent').length,removedNodeIds:removed.map(node=>node.id)})),
    actions:run.actions.map(({target,name,kind,status,httpStatus,requestId})=>({agentId:target.agentId,version:target.agentVersion,name,kind,status,httpStatus:httpStatus??null,requestId:safeRequestId(requestId)})),
    priorVersionsPreserved:true,phoneBindingsPreserved:true,callsPlaced:0,paidTestsRun:false};
}

export async function syncUnifiedSales({client,bundle,targets=UNIFIED_TARGETS,statePath,dryRun=true}) {
  checkCandidate(bundle);prepareState(statePath);const lock=`${statePath}.lock`,fd=openSync(lock,'wx',0o600);
  let state,run,migration;
  try {
    state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{schema:1,scope,runs:[]};
    if(state.schema!==1||state.scope!==scope||!Array.isArray(state.runs))fail('private journal scope mismatch');
    if(state.pending)fail('uncertain mutation requires read-only reconciliation; no blind retry');
    const signature=fingerprint({targets,flow:bundle.flow,agent:bundle.agent});
    migration=state.migration;
    if(migration) {
      assertEqual(signature,migration.signature,'reviewed candidate/target plan');
      const current=await snapshot(client,migration.targets);verifySnapshot(current,migration.expected);
      if(migration.status==='complete') {
        verifyCommonConfiguration(current,migration);
        return summary({id:randomUUID(),status:'unchanged-published',actions:migration.actions},migration);
      }
    } else {
      const agents=await inventory(client),pinned=pinTargets(targets,agents);checkTargets(pinned);
      const before=await snapshot(client,pinned,agents);
      for(const target of pinned)validateBinding(target,before.agents.latest[target.agentId],before.flows[target.flowId],before.agents.bindings);
      const plans=pinned.map(target=>unifiedSalesPlan({target,flow:before.flows[target.flowId],agent:before.agents.latest[target.agentId],bundle}));
      const configActions=plans.flatMap(plan=>plan.stages.map(stage=>({...stage,target:plan.target,status:'ready'})));
      const publishActions=pinned.map(target=>({kind:'publish',name:'publish-reviewed-version',target,status:'ready'}));
      migration={signature,artifactSha256:bundle.manifest.artifactSha256??null,targets:pinned,before,expected:before,plans,actions:[...configActions,...publishActions],next:0,status:'prepared'};
      state.migration=migration;
    }
    run={id:randomUUID(),startedAt:new Date().toISOString(),status:dryRun?'dry-run':'prepared',actions:structuredClone(migration.actions)};
    state.runs.push(run);save(statePath,state);
    if(dryRun)return summary(run,migration);
    while(migration.next<migration.actions.length) {
      const index=migration.next,action=migration.actions[index],before=await snapshot(client,migration.targets);
      verifySnapshot(before,migration.expected);
      // Keep the shared-binding/draft guard until the selected version is published.
      for(const target of migration.targets)if(!before.agents.latest[target.agentId].is_published)validateBinding(target,before.agents.latest[target.agentId],before.flows[target.flowId],before.agents.bindings);
      if(action.kind==='publish') {
        verifyCommonConfiguration(before,migration);
        if(before.agents.latest[action.target.agentId].is_published!==false)fail('publication target is no longer the verified draft');
        migration.allDraftsVerifiedAt??=new Date().toISOString();
      }
      action.before=before;action.status='pending';run.actions[index]=action;
      state.pending={runId:run.id,index,kind:action.kind,name:action.name,agentId:action.target.agentId,flowId:action.target.flowId,agentVersion:action.target.agentVersion,flowVersion:action.target.flowVersion,phase:'update',patchSha256:action.patch?fingerprint(action.patch):null};save(statePath,state);
      let result;
      try {
        const options={maxRetries:0},target=action.target;
        const request=action.kind==='flow'?client.conversationFlow.update(target.flowId,{...action.patch,version:target.flowVersion},options)
          :action.kind==='agent'?client.agent.update(target.agentId,{...action.patch,version:target.agentVersion},options)
          :client.agent.publish(target.agentId,{version:target.agentVersion},options);
        result=await mutationResult(request);action.httpStatus=result.httpStatus;action.requestId=result.requestId;
      } catch(error) {
        const status=Number.isInteger(error.status)?error.status:null;action.httpStatus=status;action.vendorError=privateVendorError(error);
        action.requestId=action.vendorError.request_id??null;action.status=definitive.has(status)?'rejected':'uncertain';
        if(definitive.has(status)){delete state.pending;run.status=migration.next?'partially-applied':'rejected';}else run.status='uncertain';
        save(statePath,state);fail(`API ${action.kind} failed (${status??'network/timeout'}); private stage evidence retained${state.pending?'; reconcile before retrying':''}`);
      }
      if(action.kind==='flow'&&(result.data?.conversation_flow_id!==action.target.flowId||result.data?.version!==action.target.flowVersion))fail('unexpected flow update identity/version');
      if(action.kind==='agent'&&(result.data?.agent_id!==action.target.agentId||result.data?.version!==action.target.agentVersion))fail('unexpected agent update identity/version');
      if(action.kind==='publish'&&result.httpStatus!==null&&result.httpStatus!==200)fail('unexpected publish HTTP status; reconcile before retrying');
      state.pending.phase='readback';save(statePath,state);
      const after=await snapshot(client,migration.targets);verifySnapshot(after,before,action);
      action.after=after;action.status='verified';migration.expected=after;migration.next++;
      delete state.pending;save(statePath,state);
    }
    const final=await snapshot(client,migration.targets);verifySnapshot(final,migration.expected);verifyCommonConfiguration(final,migration);
    if(migration.targets.some(target=>final.agents.latest[target.agentId].is_published!==true))fail('a selected version is not published');
    migration.status='complete';run.status='published';run.final=final;run.completedAt=new Date().toISOString();save(statePath,state);
    return summary(run,migration);
  } catch(error) {
    if(run&&!['rejected','partially-applied','uncertain'].includes(run.status)) {
      run.status=state.pending?'verification-required':migration?.next?'partially-applied':'blocked';save(statePath,state);
    }
    throw error;
  } finally {closeSync(fd);unlinkSync(lock);}
}

async function main() {
  const [mode,...args]=process.argv.slice(2);
  if(!['--dry-run','--apply'].includes(mode)||!(args.length===0||(args.length===2&&args[0]==='--state')))fail('usage: unified-sales-sync.mjs --dry-run|--apply [--state ABSOLUTE_PRIVATE_PATH]');
  const [{build,validate},{sdkClient}]=await Promise.all([import('./build.mjs'),import('./deploy.mjs')]);
  const bundle=build('A');validate(bundle);
  const statePath=args[1]??fileURLToPath(new URL('../../voice/operations/retell/unified-sales-2026-12-09/sync.json',import.meta.url));
  console.log(JSON.stringify(await syncUnifiedSales({client:sdkClient(),bundle,statePath,dryRun:mode==='--dry-run'}),null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{
  console.error(error.message?.startsWith('Unified sales sync:')?error.message:'Unified sales synchronization halted; inspect private journal and exact remote versions.');process.exitCode=1;
});
