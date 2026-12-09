// Existing draft dialogue synchronization only. No agent, phone, call, email,
// payment, publish, model, tool, webhook or analytics mutations are exposed.
import { createHash, randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SALES_TARGETS = Object.freeze([
  { name:'Stebo', agentId:'agent_e014503c073adb424a49599e64', flowId:'conversation_flow_eae5e2ca8215', agentVersion:0, flowVersion:0 },
  { name:'Estefano', agentId:'agent_3b2b51eaf0cdcd276e87592d1c', flowId:'conversation_flow_e2fa2781cdb0', agentVersion:0, flowVersion:0 },
  { name:'Steph', agentId:'agent_dde6287cc0fe2fe1c9bacbcfdd', flowId:'conversation_flow_d26023343d74', agentVersion:0, flowVersion:0 },
  { name:'Stee', agentId:'agent_0c6dfa4f4ca8ff64505fd4ca70', flowId:'conversation_flow_5ea8e143414f', agentVersion:0, flowVersion:0 },
].map(Object.freeze));
export const DIALOGUE_FIELDS = Object.freeze(['nodes','components','start_node_id','start_speaker','global_prompt','default_dynamic_variables','begin_tag_display_position']);
const TIMESTAMP_FIELDS = new Set(['last_modification_timestamp','user_modified_timestamp']);
const DEFINITIVE_REJECTIONS = new Set([400,401,402,403,404,409,422,429]);
const FINETUNE_ARRAYS = new Set(['finetune_transition_examples','finetune_conversation_examples','positive_finetune_examples','negative_finetune_examples']);
const scope = 'bellview-existing-sales-dialogue';
class SyncError extends Error { constructor(message) { super(message); this.name='SyncError'; } }

// Diagnostic evidence belongs only in the 0600 journal, never the CLI summary.
// Bound depth/entries/text and redact credential-bearing fields before saving.
function privateVendorError(error) {
  let remaining=8192,truncated=false;const seen=new WeakSet();
  const clean=(value,depth=0)=>{
    if (typeof value==='string') {
      const text=value.replace(/\bBearer\s+[^\s"',;]+/gi,'Bearer [REDACTED]');
      const result=text.slice(0,Math.max(0,Math.min(2048,remaining)));
      remaining-=result.length;truncated||=result.length<text.length;return result;
    }
    if (value===null||typeof value==='boolean'||typeof value==='number') return value;
    if (!value||typeof value!=='object') return undefined;
    if (depth>=5||remaining<=0||seen.has(value)) {truncated=true;return '[truncated]';}
    seen.add(value);const entries=Object.entries(value);truncated||=entries.length>32;
    const result=Array.isArray(value)?[]:{};
    for (const [key,item] of entries.slice(0,32)) {
      if (remaining<=0) {truncated=true;break;}
      remaining-=key.length;
      result[key]=/authorization|cookie|api[_-]?key|access[_-]?token|refresh[_-]?token|password|secret/i.test(key)?'[REDACTED]':clean(item,depth+1);
    }
    return result;
  };
  let requestId;
  try {requestId=error.request_id??error.requestID??error.headers?.get?.('x-request-id')??error.headers?.['x-request-id']??error.error?.request_id;} catch { /* optional header evidence */ }
  const diagnostic=clean({name:error.name,status:Number.isInteger(error.status)?error.status:null,request_id:requestId,message:error.message,error:error.error??error.body??error.response?.data});
  diagnostic.truncated=truncated;return diagnostic;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
export const fingerprint = value => createHash('sha256').update(JSON.stringify(canonical(value))??'undefined').digest('hex');
function assertEqual(actual,expected,label) {
  if (fingerprint(actual)!==fingerprint(expected)) throw new SyncError(`Configuration mismatch: ${label}`);
}
function without(value,keys) {
  return Object.fromEntries(Object.entries(value).filter(([key])=>!keys.has(key)));
}
const stable = value => without(value,TIMESTAMP_FIELDS);
const protectedFlow = (value,patch) => without(stable(value),new Set(Object.keys(patch)));
function dialogue(value) {
  return Object.fromEntries(DIALOGUE_FIELDS.filter(key=>Object.hasOwn(value,key)).map(key=>[key,value[key]]));
}
function validId(value,label) {
  if (typeof value!=='string'||!/^[-\w]{1,128}$/.test(value)) throw new SyncError(`Invalid ${label}`);
}
function checkTargets(targets) {
  if (!Array.isArray(targets)||!targets.length) throw new SyncError('Explicit existing targets are required');
  const agents=new Set(),flows=new Set();
  for (const target of targets) {
    validId(target.agentId,'agent ID');validId(target.flowId,'flow ID');
    if (![target.agentVersion,target.flowVersion].every(v=>Number.isSafeInteger(v)&&v>=0)) throw new SyncError('Explicit numeric draft versions are required');
    if (agents.has(target.agentId)||flows.has(target.flowId)) throw new SyncError('Duplicate or shared target binding');
    agents.add(target.agentId);flows.add(target.flowId);
  }
}
function variables(value) {
  if (value==null) return {};
  if (typeof value!=='object'||Array.isArray(value)) throw new SyncError('Invalid default dynamic variables');
  for (const [key,item] of Object.entries(value)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)||['__proto__','prototype','constructor'].includes(key)||typeof item!=='string') throw new SyncError('Default dynamic variables must be safe string entries');
  }
  return value;
}

function objects(value) {
  if (!value||typeof value!=='object') return [];
  return [value,...Object.values(value).flatMap(objects)];
}
function nodeReferences(value) {
  return objects(value).filter(item=>Object.hasOwn(item,'destination_node_id')).map(item=>item.destination_node_id);
}
// Retell materializes the native node default as skippable:false. Compare only
// this missing/default equivalence, without changing requests or nested fields.
function nativeNodeDefaults(node) {
  if (!node||typeof node.id!=='string'||typeof node.type!=='string'||node.skippable!==false) return node;
  const result={...node};delete result.skippable;return result;
}
function dialogueDefaults(key,value) {
  if (key==='nodes'&&Array.isArray(value)) return value.map(nativeNodeDefaults);
  if (key==='components'&&Array.isArray(value)) return value.map(component=>Array.isArray(component.nodes)?{...component,nodes:component.nodes.map(nativeNodeDefaults)}:component);
  return value;
}

// Existing transfer destinations are private telephony configuration, not new
// sales dialogue. Keep their original nodes and terminal failure edges intact,
// but isolate them from every entry and transition in the candidate graph.
export function preserveTransferNodes(candidateFlow,remoteFlow) {
  const original=remoteFlow.nodes??[];
  const transfers=original.filter(node=>node.type==='transfer_call');
  if (objects(remoteFlow.components??[]).some(item=>item.type==='transfer_call')) throw new SyncError('Embedded transfer configuration requires explicit preservation before component replacement');
  if (objects(candidateFlow).some(item=>item.type==='transfer_call')) throw new SyncError('Candidate dialogue must not introduce or activate transfer nodes');
  if (!transfers.length) return {nodes:structuredClone(candidateFlow.nodes),transferNodeIds:[],fallbackNodeIds:[]};
  if (remoteFlow.flex_mode===true) throw new SyncError('Dormant transfer isolation requires native graph mode');
  const oldById=new Map();
  for (const node of original) {
    if (oldById.has(node.id)) throw new SyncError('Duplicate existing node IDs prevent safe transfer preservation');
    oldById.set(node.id,node);
  }
  const retained=new Map(),fallbackIds=new Set();
  for (const transfer of transfers) {
    if (transfer.global_node_setting) throw new SyncError('Existing global transfer needs explicit routing review');
    if (!transfer.transfer_destination||!transfer.transfer_option||!transfer.edge?.destination_node_id) throw new SyncError('Existing transfer is missing its telephony configuration or failure destination');
    const references=nodeReferences(transfer);
    if (references.some(id=>typeof id!=='string'||!oldById.has(id))) throw new SyncError('Existing transfer has a missing fallback node');
    retained.set(transfer.id,transfer);
    for (const id of references) {
      const fallback=oldById.get(id);
      // Current production configuration uses terminal failure nodes. Anything
      // more complex needs deliberate review rather than preserving an old
      // sales path, tool execution, global route or company identity by accident.
      if (fallback.type!=='end'||fallback.global_node_setting||nodeReferences(fallback).length) throw new SyncError('Transfer fallback must remain a nonglobal terminal node');
      retained.set(id,fallback);fallbackIds.add(id);
    }
  }
  const candidateIds=new Set(candidateFlow.nodes.map(node=>node.id));
  if ([...retained.keys()].some(id=>candidateIds.has(id))) throw new SyncError('Dormant transfer or fallback ID collides with candidate dialogue');
  if (retained.has(candidateFlow.start_node_id)||nodeReferences(candidateFlow).some(id=>retained.has(id))) throw new SyncError('Candidate dialogue must not connect to preserved transfer islands');
  return {nodes:[...structuredClone(candidateFlow.nodes),...structuredClone([...retained.values()])],
    transferNodeIds:transfers.map(node=>node.id),fallbackNodeIds:[...fallbackIds]};
}

function transferPreservation(before,patch) {
  const original=(before.nodes??[]).filter(node=>node.type==='transfer_call');
  const expected=original.map(node=>[node.id,fingerprint(nativeNodeDefaults(node))]).sort(([a],[b])=>a.localeCompare(b));
  const actual=(patch.nodes??[]).filter(node=>node.type==='transfer_call').map(node=>[node.id,fingerprint(nativeNodeDefaults(node))]).sort(([a],[b])=>a.localeCompare(b));
  assertEqual(actual,expected,'preserved transfer count and full telephony configurations');
  const fallbackNodeIds=[...new Set(original.flatMap(nodeReferences))];
  for (const id of fallbackNodeIds) assertEqual(nativeNodeDefaults((patch.nodes??[]).find(node=>node.id===id)),nativeNodeDefaults((before.nodes??[]).find(node=>node.id===id)),'preserved transfer failure node');
  return {count:original.length,nodeIds:original.map(node=>node.id),fallbackNodeIds,connectedToCandidate:false};
}

export function dialoguePatch(bundle,remoteFlow,{assistantName}={}) {
  const flow=bundle?.flow;
  if (!flow||!Array.isArray(flow.nodes)||!flow.nodes.length||typeof flow.global_prompt!=='string'||!flow.global_prompt.trim()) throw new SyncError('A compiled dialogue bundle is required');
  const ids=flow.nodes.map(node=>node.id);
  if (new Set(ids).size!==ids.length||!ids.includes(flow.start_node_id)) throw new SyncError('Invalid node IDs or start node');
  if (!['agent','user'].includes(flow.start_speaker)) throw new SyncError('Invalid starting speaker');
  const patch=dialogue(flow);
  patch.nodes=preserveTransferNodes(flow,remoteFlow).nodes;
  // Keep operational assignment/context defaults, but never carry template
  // prospect identity or fabricated sales signals into a new conversation.
  const remoteDefaults=variables(remoteFlow.default_dynamic_variables),candidateDefaults=variables(flow.default_dynamic_variables);
  patch.default_dynamic_variables={...candidateDefaults,...remoteDefaults};
  const controls=new Set(['processing_consent','fresh_license_category','transferred_prospect','script_version']);
  for (const [key,value] of Object.entries(candidateDefaults)) if(key.startsWith('bv_')||controls.has(key)) patch.default_dynamic_variables[key]=value;
  const prospectAliases=new Set(['ProspectName','InterestSignal','PainPoint','CurrentSolution','Timeline','DecisionMaker','QualificationStatus','interest_signal','interest_signal_verified']);
  for (const key of Object.keys(patch.default_dynamic_variables)) {
    if (key.startsWith('prospect_')||prospectAliases.has(key)) {
      patch.default_dynamic_variables[key]=Object.hasOwn(candidateDefaults,key)?candidateDefaults[key]:key.endsWith('_verified')?'false':'';
    }
  }
  if (assistantName!==undefined) {
    if(typeof assistantName!=='string'||!assistantName.trim()||assistantName.length>128) throw new SyncError('Invalid configured assistant name');
    patch.default_dynamic_variables.assistant_name=assistantName;
  }
  // Components are dialogue too: remove old branding, but do not inject an empty
  // field where neither the candidate nor the remote response contains one.
  if(Object.hasOwn(flow,'components')||Object.hasOwn(remoteFlow,'components')) {
    patch.components=flow.components??[];
    if (!Array.isArray(patch.components)) throw new SyncError('Invalid dialogue components');
  }
  return structuredClone(patch);
}

async function paginate(read,label) {
  const results=[],seen=new Set();let cursor;
  for (let page=0;page<100;page++) {
    const result=await read({limit:100,...(cursor?{pagination_key:cursor}:{})});
    // Older SDK responses were unpaginated arrays. Current official responses
    // are objects; never mistake the object for an empty or complete inventory.
    if (Array.isArray(result)) { if (cursor) throw new SyncError(`Inconsistent ${label} pagination`);return result; }
    if (!result||!Array.isArray(result.items)||typeof result.has_more!=='boolean') throw new SyncError(`Unrecognized ${label} inventory`);
    results.push(...result.items);
    if (!result.has_more) return results;
    if (typeof result.pagination_key!=='string'||!result.pagination_key||seen.has(result.pagination_key)) throw new SyncError(`Incomplete ${label} pagination`);
    cursor=result.pagination_key;seen.add(cursor);
  }
  throw new SyncError(`${label} inventory exceeds pagination bound`);
}

async function inventory(client) {
  const summaries=await paginate(query=>client.agent.list(query),'agent');
  const ids=new Set(),latest={},bindings=[];
  for (const summary of summaries) {
    validId(summary.agent_id,'listed agent ID');
    if (ids.has(summary.agent_id)) throw new SyncError('Duplicate agent inventory entry');
    ids.add(summary.agent_id);
    const resource=summary.channel==='chat'?client.chatAgent:client.agent;
    if (!resource?.retrieve) throw new SyncError('Cannot inspect an agent channel for shared bindings');
    const current=await resource.retrieve(summary.agent_id);
    if (current.agent_id!==summary.agent_id) throw new SyncError('Wrong agent returned by inventory');
    latest[summary.agent_id]=current;
    const versions=await paginate(query=>client.agent.listVersions(summary.agent_id,query),'agent version');
    if (!versions.some(item=>item.version===current.version)) throw new SyncError('Latest agent missing from complete version inventory');
    const seenVersions=new Set();
    for (const item of versions) {
      if (!Number.isSafeInteger(item.version)||item.version<0||seenVersions.has(item.version)) throw new SyncError('Invalid or duplicate agent version inventory');
      seenVersions.add(item.version);
      const agent=item.version===current.version?current:await resource.retrieve(summary.agent_id,{version:item.version});
      if (agent.agent_id!==summary.agent_id||agent.version!==item.version) throw new SyncError('Wrong agent version returned');
      bindings.push({agent_id:agent.agent_id,version:agent.version,is_published:agent.is_published,response_engine:agent.response_engine});
    }
  }
  bindings.sort((a,b)=>a.agent_id.localeCompare(b.agent_id)||a.version-b.version);
  return {latest,bindings};
}
async function phones(client) {
  const rows=await paginate(query=>client.phoneNumber.list(query),'phone-number');
  const seen=new Set();
  for (const row of rows) {
    if (typeof row.phone_number!=='string'||!row.phone_number||seen.has(row.phone_number)) throw new SyncError('Invalid phone-number inventory');
    seen.add(row.phone_number);
  }
  return rows.sort((a,b)=>a.phone_number.localeCompare(b.phone_number));
}
function validateBinding(target,agent,flow,allBindings) {
  if (!agent||agent.agent_id!==target.agentId||agent.version!==target.agentVersion||agent.is_published!==false) throw new SyncError('Target must remain its existing unpublished draft version');
  const engine=agent.response_engine;
  if (engine?.type!=='conversation-flow'||engine.conversation_flow_id!==target.flowId||engine.version!==target.flowVersion) throw new SyncError('Existing agent/flow binding changed');
  if (flow.conversation_flow_id!==target.flowId||flow.version!==target.flowVersion||flow.is_published===true) throw new SyncError('Existing flow version changed or is published');
  for (const binding of allBindings) {
    const other=binding.response_engine;
    if (other?.conversation_flow_id!==target.flowId) continue;
    // A named/latest version can resolve to this draft, so treat it as shared
    // unless this is the exact explicitly selected unpublished binding.
    if (typeof other.version==='number'&&other.version!==target.flowVersion) continue;
    if (binding.agent_id!==target.agentId||binding.version!==target.agentVersion||binding.is_published!==false) throw new SyncError('Target flow is shared with another agent or version');
  }
}

function prepareState(path) {
  if (!isAbsolute(path??'')) throw new SyncError('Use an absolute private state path');
  const dir=dirname(path);mkdirSync(dir,{recursive:true,mode:0o700});
  const folder=lstatSync(dir);
  if (!folder.isDirectory()||(folder.mode&0o077)) throw new SyncError('State directory must be private (0700)');
  const existing=lstatSync(path,{throwIfNoEntry:false});
  if (existing&&(!existing.isFile()||(existing.mode&0o077))) throw new SyncError('State must be a private regular file (0600)');
}
function save(path,value) {
  const temp=`${path}.${randomUUID()}.tmp`;
  const fd=openSync(temp,'wx',0o600);
  try { writeFileSync(fd,JSON.stringify(value,null,2)+'\n');fsyncSync(fd); }
  finally { closeSync(fd); }
  renameSync(temp,path);
  const parent=openSync(dirname(path),'r');try {fsyncSync(parent);}finally{closeSync(parent);}
}
function assertPhoneInventory(actual,expected) {
  assertEqual(actual.map(stable),expected.map(stable),'phone-number settings and bindings');
}
function assertAgentInventory(actual,expected) {
  assertEqual(actual.bindings,expected.bindings,'all agent/version bindings');
  assertEqual(Object.fromEntries(Object.entries(actual.latest).map(([id,a])=>[id,stable(a)])),Object.fromEntries(Object.entries(expected.latest).map(([id,a])=>[id,stable(a)])),'agent settings, voices, webhooks and analytics');
}
// Combined graph/example replacement can trigger Retell reference validation.
// Clear old examples, replace the graph, then attach examples as a compatibility
// workaround; the vendor's internal validation order is not documented.
// Telephony islands are immutable, including any nested optional fields.
function exampleArrays(value,{clear=false,preservedIds=new Set()}={}) {
  if (Array.isArray(value)) return value.map(item=>exampleArrays(item,{clear,preservedIds}));
  if (!value||typeof value!=='object') return value;
  if (preservedIds.has(value.id)) return structuredClone(value);
  return Object.fromEntries(Object.entries(value).flatMap(([key,item])=>{
    if (FINETUNE_ARRAYS.has(key)&&Array.isArray(item)) {
      if (clear) return [[key,[]]];
      if (!item.length) return []; // Only absent versus empty known arrays.
    }
    return [[key,exampleArrays(item,{clear,preservedIds})]];
  }));
}
function patchMatches(actual,patch,normalizeEmptyExamples=false) {
  const normalize=(key,value)=>normalizeEmptyExamples?exampleArrays(dialogueDefaults(key,value)):dialogueDefaults(key,value);
  return Object.entries(patch).every(([key,value])=>fingerprint(normalize(key,key==='components'?(actual[key]??[]):actual[key]))===fingerprint(normalize(key,value)));
}
function stagePlan(before,patch) {
  if (patchMatches(before,patch)) return [];
  const transfers=transferPreservation(before,patch);
  const preservedIds=new Set([...transfers.nodeIds,...transfers.fallbackNodeIds]);
  const oldGraph={nodes:before.nodes,...(Array.isArray(before.components)?{components:before.components}:{})};
  const clearedOld=exampleArrays(oldGraph,{clear:true,preservedIds});
  const clearedNew=exampleArrays(patch,{clear:true,preservedIds});
  const stages=[];
  if (fingerprint(oldGraph)!==fingerprint(clearedOld)) stages.push({name:'clear-existing-examples',patch:clearedOld,normalizeEmptyExamples:true});
  const hasNewExamples=fingerprint(patch)!==fingerprint(clearedNew);
  stages.push({name:'install-dialogue',patch:hasNewExamples?clearedNew:patch,normalizeEmptyExamples:hasNewExamples});
  if (hasNewExamples) stages.push({name:'attach-examples',patch,normalizeEmptyExamples:false});
  return stages;
}
const hasApplied = run => run.stages?.some(stage=>stage.status==='synchronized')||run.results.some(result=>result.status==='synchronized');
function verifyFlow(actual,before,patch,normalizeEmptyExamples=false) {
  if (actual.conversation_flow_id!==before.conversation_flow_id||actual.version!==before.version) throw new SyncError('Unexpected flow identity/version; do not rebind the agent');
  assertEqual(protectedFlow(actual,patch),protectedFlow(before,patch),'non-dialogue and unmodified flow settings');
  transferPreservation(before,actual);
  for (const [key,value] of Object.entries(patch)) {
    const actualValue=dialogueDefaults(key,key==='components'?(actual[key]??[]):actual[key]),expectedValue=dialogueDefaults(key,value);
    assertEqual(normalizeEmptyExamples?exampleArrays(actualValue):actualValue,normalizeEmptyExamples?exampleArrays(expectedValue):expectedValue,`flow.${key}`);
  }
}

export async function syncExisting({client,bundle,targets=SALES_TARGETS,statePath,dryRun=true}) {
  checkTargets(targets);prepareState(statePath);
  const lock=`${statePath}.lock`,fd=openSync(lock,'wx',0o600);
  let state,run;
  try {
    state=existsSync(statePath)?JSON.parse(readFileSync(statePath,'utf8')):{schema:1,scope,runs:[]};
    if (state.schema!==1||state.scope!==scope||!Array.isArray(state.runs)) throw new SyncError('Sync state scope mismatch');
    if (state.pending) throw new SyncError('Prior flow mutation needs read-only reconciliation; no blind retry');
    const [beforeInventory,beforePhones]=await Promise.all([inventory(client),phones(client)]);
    const captures=[];
    for (const target of targets) {
      const agent=beforeInventory.latest[target.agentId];
      const flow=await client.conversationFlow.retrieve(target.flowId,{version:target.flowVersion});
      validateBinding(target,agent,flow,beforeInventory.bindings);
      const patch=dialoguePatch(bundle,flow,{assistantName:target.name??agent.agent_name});
      captures.push({target,agent,flow,patch,dormantTransfers:transferPreservation(flow,patch),stageNames:stagePlan(flow,patch).map(stage=>stage.name)});
    }
    run={id:randomUUID(),startedAt:new Date().toISOString(),status:dryRun?'dry-run':'prepared',
      candidateArtifactSha256:bundle.manifest?.artifactSha256??null,
      patchSha256:fingerprint(captures.map(c=>({target:c.target,patch:c.patch}))),
      before:{inventory:beforeInventory,phoneNumbers:beforePhones,targets:captures},results:[],stages:[]};
    state.runs.push(run);save(statePath,state); // durable snapshots before any write
    if (dryRun) return summary(run);
    for (const capture of captures) {
      const {target,agent,flow,patch}=capture;
      let [currentInventory,currentPhones,currentFlow]=await Promise.all([
        inventory(client),phones(client),client.conversationFlow.retrieve(target.flowId,{version:target.flowVersion}),
      ]);
      assertAgentInventory(currentInventory,beforeInventory);assertPhoneInventory(currentPhones,beforePhones);
      validateBinding(target,currentInventory.latest[target.agentId],currentFlow,currentInventory.bindings);
      assertEqual(stable(currentFlow),stable(flow),'draft changed after snapshot');
      if (patchMatches(currentFlow,patch)) {
        run.results.push({agentId:target.agentId,flowId:target.flowId,version:target.flowVersion,status:'unchanged',agentFingerprint:fingerprint(stable(agent))});save(statePath,state);continue;
      }
      let expectedFlow=currentFlow;
      const stages=stagePlan(currentFlow,patch);
      for (let index=0;index<stages.length;index++) {
        const planned=stages[index];
        if (index) {
          [currentInventory,currentPhones,currentFlow]=await Promise.all([
            inventory(client),phones(client),client.conversationFlow.retrieve(target.flowId,{version:target.flowVersion}),
          ]);
          assertAgentInventory(currentInventory,beforeInventory);assertPhoneInventory(currentPhones,beforePhones);
          validateBinding(target,currentInventory.latest[target.agentId],currentFlow,currentInventory.bindings);
          assertEqual(stable(currentFlow),stable(expectedFlow),'draft changed after verified stage');
        }
        if (patchMatches(currentFlow,planned.patch,planned.normalizeEmptyExamples)) continue;
        const stage={name:planned.name,agentId:target.agentId,flowId:target.flowId,version:target.flowVersion,
          status:'prepared',before:currentFlow,patch:planned.patch,patchSha256:fingerprint(planned.patch),startedAt:new Date().toISOString()};
        run.stages.push(stage);
        state.pending={runId:run.id,agentId:target.agentId,flowId:target.flowId,version:target.flowVersion,
          stage:stage.name,stageIndex:run.stages.length-1,phase:'update',patchSha256:stage.patchSha256};save(statePath,state);
        let updated;
        try {
          updated=await client.conversationFlow.update(target.flowId,{...planned.patch,version:target.flowVersion},{maxRetries:0});
        } catch (error) {
          const status=Number.isInteger(error.status)&&error.status>=100&&error.status<=599?error.status:undefined;
          if (DEFINITIVE_REJECTIONS.has(status)) {
            delete state.pending;stage.status='rejected';run.status=hasApplied(run)?'partially-applied':'rejected';
          } else {stage.status='uncertain';run.status='uncertain';}
          run.errorCode=status??'NETWORK_OR_TIMEOUT';run.diagnosticCode=status?`RETELL_HTTP_${status}`:'RETELL_MUTATION_UNCERTAIN';
          run.vendorError=privateVendorError(error);stage.errorCode=run.errorCode;stage.vendorError=run.vendorError;save(statePath,state);
          throw new SyncError(`Flow update failed (${status??'network/timeout'}); ${state.pending?'reconcile the private journal before retrying':'the rejection and any completed stages were retained'}. Private diagnostic: ${run.diagnosticCode}`);
        }
        if (updated.conversation_flow_id!==target.flowId||updated.version!==target.flowVersion) throw new SyncError('Unexpected update identity/version; preserve state and reconcile without rebinding');
        stage.status='verification-required';state.pending.phase='readback';save(statePath,state);
        const [actualFlow,actualInventory,actualPhones]=await Promise.all([
          client.conversationFlow.retrieve(target.flowId,{version:target.flowVersion}),inventory(client),phones(client),
        ]);
        verifyFlow(actualFlow,currentFlow,planned.patch,planned.normalizeEmptyExamples);
        assertAgentInventory(actualInventory,beforeInventory);assertPhoneInventory(actualPhones,beforePhones);
        stage.status='synchronized';stage.after=actualFlow;stage.completedAt=new Date().toISOString();
        currentFlow=actualFlow;expectedFlow=actualFlow;currentInventory=actualInventory;
        run.after??={};run.after[target.agentId]={agent:actualInventory.latest[target.agentId],flow:actualFlow};
        delete state.pending;save(statePath,state);
      }
      verifyFlow(currentFlow,flow,patch);
      run.results.push({agentId:target.agentId,flowId:target.flowId,version:target.flowVersion,status:'synchronized',flowFingerprint:fingerprint(stable(currentFlow)),agentFingerprint:fingerprint(stable(currentInventory.latest[target.agentId]))});save(statePath,state);
    }
    // Capture every final configuration together, including targets skipped as
    // already current. No claims about model behavior or paid testing are made.
    const [finalInventory,finalPhones]=await Promise.all([inventory(client),phones(client)]);
    assertAgentInventory(finalInventory,beforeInventory);assertPhoneInventory(finalPhones,beforePhones);
    run.final={inventory:finalInventory,phoneNumbers:finalPhones,flows:{}};
    for (const capture of captures) {
      const actual=await client.conversationFlow.retrieve(capture.target.flowId,{version:capture.target.flowVersion});
      verifyFlow(actual,capture.flow,capture.patch);run.final.flows[capture.target.flowId]=actual;
    }
    run.status=run.results.every(result=>result.status==='unchanged')?'unchanged':'synchronized';run.completedAt=new Date().toISOString();save(statePath,state);
    return summary(run);
  } catch (error) {
    if (run&& !['rejected','partially-applied','uncertain'].includes(run.status)) {
      run.status=state.pending?'verification-required':hasApplied(run)?'partially-applied':'blocked';save(statePath,state);
    }
    throw error;
  } finally { closeSync(fd);unlinkSync(lock); }
}
function summary(run) {
  return {status:run.status,runId:run.id,candidateArtifactSha256:run.candidateArtifactSha256,patchSha256:run.patchSha256,
    targets:run.before.targets.map(({target,agent,patch,dormantTransfers,stageNames})=>({agentId:target.agentId,name:agent.agent_name,agentVersion:target.agentVersion,flowId:target.flowId,flowVersion:target.flowVersion,dialogueFields:Object.keys(patch),patchSha256:fingerprint(patch),dormantTransfers,stages:stageNames})),results:run.results,
    stages:run.stages.map(({name,agentId,flowId,version,status})=>({name,agentId,flowId,version,status})),
    agentSettingsPreserved:true,phoneBindingsPreserved:true,paidTestsRun:false,callsPlaced:0};
}

// Shared read/verification primitives for narrowly scoped existing-draft migrations.
export { assertEqual, assertAgentInventory, assertPhoneInventory, checkTargets, inventory, phones,
  patchMatches, prepareState, privateVendorError, save, stable, validateBinding, exampleArrays };

async function main() {
  const args=process.argv.slice(2),mode=args.shift();
  if (!['--dry-run','--apply'].includes(mode)) throw new SyncError('Usage: sync-existing.mjs --dry-run|--apply [A|B|C] [--state ABSOLUTE_PRIVATE_PATH]');
  const variant=['A','B','C'].includes(args[0])?args.shift():'A';
  let statePath=fileURLToPath(new URL('../../voice/operations/retell/existing-sales-sync.json',import.meta.url));
  if (args.length) {
    if (args.length!==2||args[0]!=='--state') throw new SyncError('Use --state with one absolute private path');
    statePath=args[1];
  }
  const [{build,validate},{sdkClient}]=await Promise.all([import('./build.mjs'),import('./deploy.mjs')]);
  const bundle=build(variant);validate(bundle);
  console.log(JSON.stringify(await syncExisting({client:sdkClient(),bundle,statePath,dryRun:mode==='--dry-run'}),null,2));
}
if (process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) main().catch(error=>{
  // Vendor response bodies can contain secrets or customer data. Never print them.
  console.error(Number.isInteger(error.status)?`Retell read failed (${error.status}); no unverified continuation.`:error.name==='SyncError'?error.message:'Synchronization failed; inspect private state and read-only resource bindings.');process.exitCode=1;
});
