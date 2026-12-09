import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APPROVED_STEBO_REMOVALS, UNIFIED_TARGETS, unifiedSalesPlan, syncUnifiedSales } from './unified-sales-sync.mjs';
import { build } from './build.mjs';
import { validateRequest } from './openapi-check.mjs';

const clone=structuredClone;
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'unified-sales-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const targets=clone(UNIFIED_TARGETS),agents={},flows={},roots={},history={};
  const example={id:'opening_example',transcript:[{role:'user',content:'Goodbye'}],destination_node_id:'finish'};
  const bundle={manifest:{variant:'A',artifactSha256:'a'.repeat(64)},flow:{
    global_prompt:'You are Stephen Storey, an automated Bellview CE assistant.',
    nodes:[{id:'opening',type:'conversation',instruction:{type:'prompt',text:'Hey, this is Stephen Storey, an automated Bellview CE assistant.'},edges:[{id:'opening_finish',destination_node_id:'finish',transition_condition:{type:'prompt',prompt:'Goodbye'}}],finetune_transition_examples:[example]},
      {id:'finish',type:'end',instruction:{type:'prompt',text:'Goodbye'}}],
    notes:[{id:'bellview-overview',content:'Bellview CE Sales — Stephen Storey',display_position:{x:0,y:-200},size:{width:500,height:200}}],
    start_node_id:'opening',start_speaker:'user',begin_tag_display_position:{x:-240,y:0},
    default_dynamic_variables:{assistant_name:'Stephen Storey',prospect_name:'',script_version:'BV-A-1',closer_id:'A',assignment_id:'',campaign_id:'test',bv_disposition:'UNKNOWN',transferred_prospect:'false'},
  },agent:{post_call_analysis_data:[{name:'objections',type:'string',description:'Use CURRENT_PROVIDER_OTHER'}]}};
  for(const [index,target] of targets.entries()) {
    const version=index===0||index===3?2:1;
    agents[target.agentId]={agent_id:target.agentId,agent_name:target.name,version,is_published:false,voice_id:`custom_${index}`,webhook_url:'https://synthetic.invalid/webhook',webhook_events:['call_analyzed'],post_call_analysis_data:index===0?[{name:'Timeline',type:'string',description:'Keep owner analytics'}]:[{name:'objections',type:'string',required:false,description:'Use CURRENT_PROVIDER_WEBCE or CURRENT_PROVIDER_OTHER'},{name:'Timeline',type:'string',description:'Keep owner analytics'}],response_engine:{type:'conversation-flow',conversation_flow_id:target.flowId,version},last_modification_timestamp:1};
    flows[target.flowId]={conversation_flow_id:target.flowId,version,is_published:false,nodes:clone(bundle.flow.nodes),global_prompt:'Old reviewed prompt',start_node_id:'opening',start_speaker:'user',model_config:{type:'cascading',primary:{model:'gpt-4.1-mini'},temperature:0.65},tools:[{name:'owner_tool',type:'custom',url:'https://synthetic.invalid/tool'}],flex_mode:false,default_dynamic_variables:{assistant_name:target.name,closer_id:String(index),assignment_id:`assignment_${index}`,campaign_id:'owner_campaign',script_version:`BV-${index?'B':'A'}-1`,prospect_name:'Unsafe default',bv_disposition:'DNC'},last_modification_timestamp:1};
    if(index===0) {
      for(const [id,type] of Object.entries(APPROVED_STEBO_REMOVALS))flows[target.flowId].nodes.push({id,type,instruction:{type:'prompt',text:'Old template'},...(type==='transfer_call'?{transfer_destination:{type:'predefined',number:'+12125550111'},transfer_option:{type:'cold_transfer'},edge:{id:`${id}_failure`,destination_node_id:'finish',transition_condition:{type:'prompt',prompt:'Failed'}}}:{})});
      flows[target.flowId].notes=[{id:'note-flow-overview',content:'Outreach Dialer Flow\nOld template',display_position:{x:0,y:-200},size:{height:200,width:500}}];
    }
    roots[target.agentId]={agent_id:target.agentId,is_suspended:false,tags:{prod:{},staging:{}},latest_allocated_version:version,latest_published_version:version-1,user_modified_timestamp:1};
    for(let old=0;old<version;old++)history[`${target.agentId}:${old}`]={agent:{...clone(agents[target.agentId]),version:old,is_published:true,response_engine:{type:'conversation-flow',conversation_flow_id:target.flowId,version:old}},flow:{...clone(flows[target.flowId]),version:old,is_published:true}};
  }
  const phoneNumbers=[{phone_number:'+12125550101',outbound_agents:targets.map(target=>({agent_id:target.agentId,agent_version:'latest_published',weight:0.25}))}];
  const f={dir,statePath:join(dir,'sync.json'),targets,agents,flows,roots,history,phoneNumbers,bundle,calls:[],hooks:{}};
  f.client={agent:{
    list:async()=>({items:[...Object.values(agents),...(f.extraAgents??[])].map(a=>({agent_id:a.agent_id,channel:'voice'})),has_more:false}),
    listVersions:async id=>({items:id in agents?Array.from({length:agents[id].version+1},(_,version)=>({version})):[{version:1}],has_more:false}),
    retrieve:async(id,query)=>clone(id in agents?(query?.version!==undefined&&query.version!==agents[id].version?history[`${id}:${query.version}`].agent:agents[id]):f.extraAgents.find(a=>a.agent_id===id)),
    getRoot:async id=>clone(roots[id]),
    update:(id,patch,options)=>mutate('agent',id,patch,options),
    publish:(id,patch,options)=>mutate('publish',id,patch,options),
    create:()=>assert.fail('No new agents'),createVersion:()=>assert.fail('No new versions'),updateRoot:()=>assert.fail('No tag changes'),
  },conversationFlow:{
    retrieve:async(id,query)=>{
      f.hooks.read?.(id,query);
      if(query.version===flows[id].version)return clone(flows[id]);
      return clone(Object.values(history).find(pair=>pair.flow.conversation_flow_id===id&&pair.flow.version===query.version).flow);
    },update:(id,patch,options)=>mutate('flow',id,patch,options),create:()=>assert.fail('No new flows'),
  },phoneNumber:{list:async()=>({items:clone(phoneNumbers),has_more:false}),update:()=>assert.fail('No phone changes')}};
  function mutate(kind,id,patch,options) {
    return {withResponse:async()=>{
      f.calls.push({kind,id,patch:clone(patch),options});const journal=f.journal();
      assert.equal(journal.pending.phase,'update');assert.equal(journal.pending.kind,kind);assert.equal(options.maxRetries,0);
      assert.equal(statSync(f.statePath).mode&0o777,0o600);f.hooks.before?.(kind,id,patch);
      let data;
      if(kind==='flow'){Object.assign(flows[id],clone(patch));for(const node of flows[id].nodes)node.skippable??=false;data=clone(flows[id]);}
      else if(kind==='agent'){Object.assign(agents[id],clone(patch));data=clone(agents[id]);}
      else {agents[id].is_published=true;flows[agents[id].response_engine.conversation_flow_id].is_published=true;roots[id].latest_published_version=patch.version;data=undefined;}
      f.hooks.after?.(kind,id,patch);return {data,response:{status:200,headers:new Headers({'x-request-id':`request_${f.calls.length}`})}};
    }};
  }
  f.journal=()=>JSON.parse(readFileSync(f.statePath,'utf8'));
  f.run=options=>syncUnifiedSales({client:f.client,bundle,targets,statePath:f.statePath,dryRun:false,...options});
  return f;
}

test('all four drafts receive the same architecture before publication; exact versions/settings/history survive',async t=>{
  const f=fixture(t),history=clone(f.history),phones=clone(f.phoneNumbers),beforeAgents=clone(f.agents);
  f.hooks.before=(kind)=>{if(kind==='publish')for(const target of f.targets){
    assert.equal(f.flows[target.flowId].global_prompt,f.bundle.flow.global_prompt);
    assert.equal(f.flows[target.flowId].nodes.length,2);assert.deepEqual(f.flows[target.flowId].notes,f.bundle.flow.notes);
    assert.equal(f.flows[target.flowId].default_dynamic_variables.assistant_name,'Stephen Storey');
    assert.doesNotMatch(JSON.stringify(f.agents[target.agentId]),/webce/i);
  }};
  const result=await f.run();assert.equal(result.status,'published');
  assert.deepEqual(result.targets.map(target=>target.agentVersion),[2,1,1,2]);
  assert.deepEqual(f.calls.slice(-4).map(call=>call.kind),['publish','publish','publish','publish']);
  assert.equal(f.calls.filter(call=>call.kind==='agent').length,3);
  assert.deepEqual(f.history,history);assert.deepEqual(f.phoneNumbers,phones);
  for(const [index,target] of f.targets.entries()) {
    const flow=f.flows[target.flowId],agent=f.agents[target.agentId];
    assert.equal(flow.nodes.some(node=>node.type==='subagent'||node.type==='transfer_call'),false);
    assert.equal(flow.default_dynamic_variables.closer_id,String(index));assert.equal(flow.default_dynamic_variables.assignment_id,`assignment_${index}`);
    assert.equal(flow.default_dynamic_variables.script_version,'BV-A-1');assert.equal(flow.default_dynamic_variables.prospect_name,'');
    assert.equal(agent.voice_id,beforeAgents[target.agentId].voice_id);assert.equal(agent.webhook_url,beforeAgents[target.agentId].webhook_url);
    assert.equal(flow.model_config.primary.model,'gpt-4.1-mini');assert.equal(flow.tools[0].name,'owner_tool');
  }
  assert.ok(result.actions.every(action=>action.httpStatus===200&&action.requestId));
  assert.equal(f.journal().pending,undefined);assert.ok(f.journal().migration.allDraftsVerifiedAt);
  assert.doesNotMatch(JSON.stringify(result),/12125550111|synthetic.invalid/);
  const count=f.calls.length;assert.equal((await f.run()).status,'unchanged-published');assert.equal(f.calls.length,count);
});

test('only reviewed Stebo extras and retired provider node IDs can be removed',t=>{
  const f=fixture(t),target={...f.targets[0],agentVersion:2,flowVersion:2};
  const plan=()=>unifiedSalesPlan({target,flow:f.flows[target.flowId],agent:f.agents[target.agentId],bundle:f.bundle});
  assert.equal(plan().removed.length,6);
  f.flows[target.flowId].nodes.push({id:'owner_unreviewed',type:'subagent'});assert.throws(plan,/unreviewed node removal/);
  f.flows[target.flowId].nodes.pop();f.flows[target.flowId].nodes.find(n=>n.id==='node-1796830891079').type='conversation';assert.throws(plan,/unreviewed node removal/);
});

test('custom owner notes cannot be discarded and canonical notes are idempotent',t=>{
  const f=fixture(t),target=f.targets[0],flow=f.flows[target.flowId],agent=f.agents[target.agentId];
  flow.notes=[{id:'owner_note',content:'Keep my note'}];assert.throws(()=>unifiedSalesPlan({target,flow,agent,bundle:f.bundle}),/owner canvas notes/);
  flow.notes=clone(f.bundle.flow.notes);assert.deepEqual(unifiedSalesPlan({target,flow,agent,bundle:f.bundle}).patch.notes,f.bundle.flow.notes);
});

test('unreviewed embedded components cannot be discarded',t=>{
  const f=fixture(t),target=f.targets[0],flow=f.flows[target.flowId],agent=f.agents[target.agentId];
  flow.components=[{id:'owner_component',nodes:[{id:'owner_node',type:'end'}]}];
  assert.throws(()=>unifiedSalesPlan({target,flow,agent,bundle:f.bundle}),/unreviewed local components/);
});

test('the temporary clearing request omits server-only false node defaults without dropping true',t=>{
  const f=fixture(t),target=f.targets[0],flow=f.flows[target.flowId];
  for(const node of flow.nodes)node.skippable=false;flow.nodes[0].skippable=true;
  const plan=unifiedSalesPlan({target,flow,agent:f.agents[target.agentId],bundle:f.bundle});
  assert.equal(plan.stages[0].name,'clear-existing-examples');assert.equal(plan.stages[0].patch.nodes[0].skippable,true);
  assert.ok(plan.stages[0].patch.nodes.slice(1).every(node=>!Object.hasOwn(node,'skippable')));
  assert.equal(flow.nodes[1].skippable,false,'the backup remains untouched');
});

test('dry-run pins exact drafts and private backups without publishing or updating',async t=>{
  const f=fixture(t);const result=await f.run({dryRun:true});assert.equal(result.status,'dry-run');assert.equal(f.calls.length,0);
  assert.equal(statSync(f.dir).mode&0o777,0o700);assert.equal(statSync(f.statePath).mode&0o777,0o600);
  assert.equal(Object.keys(f.journal().migration.before.history).length,6);
  f.flows[f.targets[0].flowId].global_prompt='Concurrent edit';await assert.rejects(()=>f.run(),/Configuration mismatch/);assert.equal(f.calls.length,0);
});

test('non-A candidates, shared flow versions and published initial selections fail closed',async t=>{
  for(const mutate of [
    f=>f.bundle.manifest.variant='B',
    f=>f.extraAgents=[{...clone(f.agents[f.targets[1].agentId]),agent_id:'agent_unrelated'}],
    f=>f.agents[f.targets[0].agentId].is_published=true,
  ]){const f=fixture(t);mutate(f);await assert.rejects(()=>f.run());assert.equal(f.calls.length,0);}
});

test('configuration failure prevents every publication',async t=>{
  const f=fixture(t);f.hooks.before=kind=>{if(kind==='agent'){const error=new Error('Rejected');error.status=422;throw error;}};
  await assert.rejects(()=>f.run(),/422/);assert.equal(f.calls.some(call=>call.kind==='publish'),false);
  assert.equal(f.journal().runs.at(-1).status,'partially-applied');assert.equal(f.journal().pending,undefined);
  delete f.hooks.before;await f.run();assert.equal(f.calls.filter(call=>call.kind==='publish').length,4);
});

test('definitive partial publication resumes only remaining versions without reapplying configuration',async t=>{
  const f=fixture(t);f.hooks.before=(kind,id)=>{if(kind==='publish'&&id===f.targets[1].agentId){const error=new Error('Rejected');error.status=422;throw error;}};
  await assert.rejects(()=>f.run(),/422/);assert.equal(f.agents[f.targets[0].agentId].is_published,true);
  const configs=f.calls.filter(call=>call.kind!=='publish').length;delete f.hooks.before;await f.run();
  assert.equal(f.calls.filter(call=>call.kind!=='publish').length,configs);
  assert.equal(f.calls.filter(call=>call.kind==='publish'&&call.id===f.targets[0].agentId).length,1);
});

test('an uncertain publication retains pending state and blocks retries even when remote is published',async t=>{
  const f=fixture(t);f.hooks.after=kind=>{if(kind==='publish')throw new Error('PRIVATE_UNKNOWN_PUBLISH');};
  await assert.rejects(()=>f.run(),error=>{assert.doesNotMatch(error.message,/PRIVATE_UNKNOWN/);return true;});
  assert.equal(f.journal().pending.kind,'publish');assert.equal(f.journal().pending.phase,'update');
  const count=f.calls.length;await assert.rejects(()=>f.run(),/no blind retry/);assert.equal(f.calls.length,count);
  assert.equal(existsSync(f.statePath+'.lock'),false);
});

test('publication readback rejects voice, root tag/allocation, historical and phone changes',async t=>{
  for(const mutate of [
    f=>f.agents[f.targets[0].agentId].voice_id='unexpected',
    f=>f.roots[f.targets[0].agentId].tags.prod={version:2},
    f=>f.roots[f.targets[0].agentId].latest_allocated_version=3,
    f=>Object.values(f.history)[0].flow.global_prompt='Changed history',
    f=>f.phoneNumbers[0].outbound_agents[0].agent_version=2,
  ]) {
    const f=fixture(t);f.hooks.after=kind=>{if(kind==='publish')mutate(f);};
    await assert.rejects(()=>f.run(),/Configuration mismatch/);assert.equal(f.journal().pending.kind,'publish');assert.equal(f.journal().pending.phase,'readback');
    assert.equal(f.calls.filter(call=>call.kind==='publish').length,1);
  }
});

test('native defaults are tolerated but missing reviewed examples block publication',async t=>{
  const f=fixture(t);f.hooks.after=(kind,id)=>{
    if(kind==='flow'&&f.journal().pending.name==='attach-reviewed-examples')f.flows[id].nodes[0].finetune_transition_examples=[];
  };
  await assert.rejects(()=>f.run(),/exact reviewed dialogue patch/);assert.equal(f.calls.some(call=>call.kind==='publish'),false);
});

test('a flow publication marker cannot change during a configuration update',async t=>{
  const f=fixture(t);f.hooks.after=(kind,id)=>{if(kind==='flow')f.flows[id].is_published=true;};
  await assert.rejects(()=>f.run(),/protected flow settings/);
  assert.equal(f.journal().pending.kind,'flow');assert.equal(f.journal().pending.phase,'readback');
  assert.equal(f.calls.some(call=>call.kind==='publish'),false);
});

test('malformed journal releases its lock and modified candidate cannot resume a pinned plan',async t=>{
  const f=fixture(t);writeFileSync(f.statePath,'{',{mode:0o600});await assert.rejects(()=>f.run());assert.equal(existsSync(f.statePath+'.lock'),false);
  rmSync(f.statePath);await f.run({dryRun:true});f.bundle.flow.global_prompt+=' Revised';
  await assert.rejects(()=>f.run(),/reviewed candidate\/target plan/);assert.equal(f.calls.length,0);
});

test('the real reviewed common candidate and all stages match the official update schema',()=>{
  const bundle=build('A'),target={...UNIFIED_TARGETS[1],agentVersion:1,flowVersion:1};
  const flow={...clone(bundle.flow),conversation_flow_id:target.flowId,version:1,global_prompt:'Old prompt'};
  const agent={...clone(bundle.agent),agent_id:target.agentId,version:1};
  const plan=unifiedSalesPlan({target,flow,agent,bundle});
  assert.equal(plan.patch.nodes.length,98);assert.equal(plan.patch.nodes.filter(node=>node.type==='subagent').length,0);
  for(const stage of plan.stages)if(stage.kind==='flow')validateRequest('update-conversation-flow',{...stage.patch,version:1});
});
