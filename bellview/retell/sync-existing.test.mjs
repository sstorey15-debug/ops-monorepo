import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dialoguePatch, fingerprint, preserveTransferNodes, SALES_TARGETS, syncExisting } from './sync-existing.mjs';

const clone=structuredClone;
function fixture(t,{paginated=false,omitEmptyComponents=false}={}) {
  const dir=mkdtempSync(join(tmpdir(),'bellview-existing-sync-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const statePath=join(dir,'sync.json');
  const targets=[
    {name:'Alpha',agentId:'agent_alpha',flowId:'flow_alpha',agentVersion:0,flowVersion:0},
    {name:'Beta',agentId:'agent_beta',flowId:'flow_beta',agentVersion:0,flowVersion:0},
  ];
  const agents=Object.fromEntries(targets.map(target=>[target.agentId,{
    agent_id:target.agentId,agent_name:target.name,version:0,is_published:false,last_modification_timestamp:1,
    voice_id:`custom_${target.name}`,voice_speed:0.95,language:'en-US',
    webhook_url:'https://hooks.example.invalid/api/webhooks/retell',webhook_events:['call_analyzed'],webhook_timeout_ms:5000,
    post_call_analysis_data:[{name:'Timeline',type:'string',description:'Keep this exact existing analytics instruction'}],
    post_call_analysis_model:'gpt-4.1-mini',data_storage_setting:'everything_except_pii',
    response_engine:{type:'conversation-flow',conversation_flow_id:target.flowId,version:0},
  }]));
  const flows=Object.fromEntries(targets.map(target=>[target.flowId,{
    conversation_flow_id:target.flowId,version:0,is_published:false,last_modification_timestamp:1,
    model_config:{type:'cascading',primary:{model:'gpt-4.1-mini'},temperature:0.63},
    model_choice:{model:'gpt-4.1-mini'},tools:[{type:'custom',name:'existing_tool',url:'https://existing.example.invalid/tool'}],
    knowledge_base_ids:['existing_kb'],notes:'Preserve operational annotations',flex_mode:false,begin_after_user_silence_ms:2500,
    global_prompt:'Old dialogue',nodes:[{id:'old_start',type:'end',instruction:{type:'static_text',text:'Old text'}}],
    components:[{name:'old_identity',nodes:[{id:'old_brand',type:'end',instruction:{type:'static_text',text:'Old company'}}]}],
    start_node_id:'old_start',start_speaker:'user',begin_tag_display_position:{x:1,y:2},
    default_dynamic_variables:{prospect_name:'Existing synthetic prospect',prospect_license_type:'P&C',prospect_renewal_verified:'true',interest_signal:'Already interested',interest_signal_verified:'true',assignment_id:'existing_assignment',experiment_id:'experiment_abc',Timeline:'December',InterestSignal:'Interested',bv_disposition:'DNC',transferred_prospect:'true',assistant_name:'Old identity',existing_key:'keep'},
  }]));
  const phoneRows=[
    {phone_number:'+12125550101',nickname:'Office',outbound_agents:[{agent_id:'agent_alpha',agent_version:0,weight:1}],inbound_agents:[{agent_id:'agent_beta',agent_version:0,weight:1}]},
    {phone_number:'+12125550102',nickname:'Second',outbound_agents:[],inbound_agents:[]},
  ];
  const bundle={manifest:{artifactSha256:'a'.repeat(64)},flow:{
    global_prompt:'You are an automated Bellview CE assistant. Use the reviewed script.',
    nodes:[{id:'opening',type:'conversation',instruction:{type:'prompt',text:'Hey, this is {{assistant_name}}, an automated Bellview CE assistant.'},edges:[{id:'done',destination_node_id:'finish',transition_condition:{type:'prompt',prompt:'Goodbye'}}]},
      {id:'finish',type:'end',instruction:{type:'static_text',text:'Thanks for your time.'}}],
    start_node_id:'opening',start_speaker:'user',begin_tag_display_position:{x:-240,y:0},
    default_dynamic_variables:{prospect_name:'',assistant_name:'',assignment_id:'',experiment_id:'none',bv_disposition:'UNKNOWN',transferred_prospect:'false',script_version:'BV-A-1',new_script_variable:''},
    model_config:{type:'cascading',primary:{model:'do-not-use'}},tools:[],flex_mode:true,
  },agent:{voice_id:'do-not-use',post_call_analysis_data:[]}};
  const calls=[],flowReads={};
  const page=(rows,query,label)=>paginated&&rows.length>1?(query.pagination_key===`${label}2`?{items:clone(rows.slice(1)),has_more:false}:{items:clone(rows.slice(0,1)),has_more:true,pagination_key:`${label}2`}):{items:clone(rows),has_more:false};
  const f={dir,statePath,targets,agents,flows,phoneRows,bundle,calls,flowReads,hooks:{}};
  f.client={
    agent:{
      list:async(query={})=>{calls.push(['agent.list',query]);return page(Object.keys(agents).map(agent_id=>({agent_id,channel:'voice'})),query,'agents');},
      listVersions:async(id)=>{calls.push(['agent.versions',id]);return {items:[{version:agents[id].version}],has_more:false};},
      retrieve:async(id,query)=>{calls.push(['agent.read',id,query]);return clone(agents[id]);},
      update:async()=>assert.fail('Agent settings must never be mutated'),
      create:async()=>assert.fail('Never create an agent for existing synchronization'),
      publish:async()=>assert.fail('Never publish an agent'),
    },
    conversationFlow:{
      retrieve:async(id,query)=>{
        calls.push(['flow.read',id,query]);flowReads[id]=(flowReads[id]??0)+1;
        f.hooks.onRead?.(id,flowReads[id]);return clone(flows[id]);
      },
      update:async(id,patch,options)=>{
        calls.push(['flow.update',id,clone(patch),options]);
        const journal=JSON.parse(readFileSync(statePath,'utf8'));
        assert.equal(journal.pending.flowId,id);assert.equal(journal.pending.phase,'update');
        assert.ok(journal.runs.at(-1).before.phoneNumbers.length);
        assert.equal(statSync(statePath).mode&0o777,0o600);
        f.hooks.beforeUpdate?.(id,patch);
        Object.assign(flows[id],clone(patch));flows[id].last_modification_timestamp++;
        if(omitEmptyComponents&&flows[id].components?.length===0)delete flows[id].components;
        f.hooks.afterUpdate?.(id,patch);return clone(flows[id]);
      },
      create:async()=>assert.fail('Never create a new flow'),
    },
    phoneNumber:{list:async(query={})=>{calls.push(['phones.read',query]);return page(phoneRows,query,'phones');},update:async()=>assert.fail('Phone configuration must never be mutated')},
  };
  f.run=(options={})=>syncExisting({client:f.client,bundle,targets,statePath,dryRun:false,...options});
  f.journal=()=>JSON.parse(readFileSync(statePath,'utf8'));
  f.mutations=()=>calls.filter(call=>call[0]==='flow.update');
  return f;
}

test('defaults bind exactly the four supplied existing sales agents and flow versions',()=>{
  assert.equal(SALES_TARGETS.length,4);
  assert.deepEqual(SALES_TARGETS.map(target=>target.name),['Stebo','Estefano','Steph','Stee']);
  assert.ok(SALES_TARGETS.every(target=>target.agentVersion===0&&target.flowVersion===0));
  assert.equal(new Set(SALES_TARGETS.map(target=>target.flowId)).size,4);
});

test('dry-run captures private complete inventories and candidate patches without any mutations',async t=>{
  const f=fixture(t,{paginated:true});const result=await f.run({dryRun:true});
  assert.equal(result.status,'dry-run');assert.equal(f.mutations().length,0);
  assert.equal(f.journal().runs[0].before.phoneNumbers.length,2);
  assert.equal(f.journal().runs[0].before.targets.length,2);
  assert.ok(f.calls.some(([kind,query])=>kind==='agent.list'&&query.pagination_key==='agents2'));
  assert.ok(f.calls.some(([kind,query])=>kind==='phones.read'&&query.pagination_key==='phones2'));
  assert.equal(statSync(f.dir).mode&0o777,0o700);
});

test('sync changes dialogue only, clears stale components, preserves voices/webhooks/analytics/phones and reads back each target',async t=>{
  const f=fixture(t,{paginated:true,omitEmptyComponents:true});const beforeAgents=clone(f.agents),beforePhones=clone(f.phoneRows);
  const result=await f.run();
  assert.equal(result.status,'synchronized');assert.equal(f.mutations().length,2);
  assert.deepEqual(f.agents,beforeAgents);assert.deepEqual(f.phoneRows,beforePhones);
  for(const [_,id,patch,options] of f.mutations()) {
    assert.equal(options.maxRetries,0);
    assert.ok(Object.keys(patch).every(key=>['nodes','components','start_node_id','start_speaker','global_prompt','default_dynamic_variables','begin_tag_display_position','version'].includes(key)));
    assert.equal(f.flows[id].model_config.primary.model,'gpt-4.1-mini');
    assert.equal(f.flows[id].tools[0].name,'existing_tool');assert.equal(f.flows[id].flex_mode,false);
    assert.deepEqual(f.flows[id].components??[],[]);
    assert.deepEqual(f.journal().runs[0].final.flows[id],f.flows[id]);
    assert.ok(f.flowReads[id]>=4);
  }
  assert.equal(f.journal().pending,undefined);
});

test('stale prospect defaults and fabricated interest reset while assignment metadata and assistant identity survive',async t=>{
  const f=fixture(t);await f.run();
  for(const target of f.targets) {
    const v=f.flows[target.flowId].default_dynamic_variables;
    assert.equal(v.prospect_name,'');assert.equal(v.experiment_id,'experiment_abc');
    assert.equal(v.prospect_license_type,'');assert.equal(v.prospect_renewal_verified,'false');
    assert.equal(v.interest_signal,'');assert.equal(v.interest_signal_verified,'false');
    assert.equal(v.assignment_id,'existing_assignment');assert.equal(v.Timeline,'');
    assert.equal(v.InterestSignal,'');assert.equal(v.bv_disposition,'UNKNOWN');
    assert.equal(v.transferred_prospect,'false');assert.equal(v.assistant_name,target.name);
    assert.equal(v.script_version,'BV-A-1');assert.equal(v.new_script_variable,'');assert.equal(v.existing_key,'keep');
  }
});

test('identical repeat reads back configuration without reapplying any mutation',async t=>{
  const f=fixture(t);await f.run();const count=f.mutations().length;
  assert.equal((await f.run()).status,'unchanged');assert.equal(f.mutations().length,count);
  assert.equal(f.journal().runs.length,2);
});

test('no duplicate or shared target IDs are allowed',async t=>{
  const f=fixture(t);
  await assert.rejects(()=>f.run({targets:[f.targets[0],f.targets[0]]}),/Duplicate or shared/);
  assert.equal(f.calls.length,0);
});

test('an unrelated agent sharing a target flow blocks all mutations',async t=>{
  const f=fixture(t);
  f.agents.agent_outside={...clone(f.agents.agent_alpha),agent_id:'agent_outside',agent_name:'Other',is_published:true};
  await assert.rejects(()=>f.run(),/shared with another/);assert.equal(f.mutations().length,0);
});

test('a historical published version sharing the target draft flow blocks mutation',async t=>{
  const f=fixture(t);
  f.client.agent.listVersions=async(id)=>({items:id==='agent_alpha'?[{version:0},{version:1}]:[{version:0}],has_more:false});
  f.client.agent.retrieve=async(id,query)=>({...clone(f.agents[id]),...(query?.version===1?{version:1,is_published:true}:{})});
  await assert.rejects(()=>f.run(),/shared with another/);assert.equal(f.mutations().length,0);
});

test('published, rebound or new-version targets fail before the first write',async t=>{
  for(const mutation of [f=>f.agents.agent_alpha.is_published=true,f=>f.agents.agent_alpha.response_engine.conversation_flow_id='flow_other',f=>f.flows.flow_alpha.version=1]) {
    const f=fixture(t);mutation(f);await assert.rejects(()=>f.run());assert.equal(f.mutations().length,0);
  }
});

test('concurrent draft edits after snapshot are detected before mutation',async t=>{
  const f=fixture(t);
  f.hooks.onRead=(id,count)=>{if(id==='flow_alpha'&&count===2)f.flows[id].global_prompt='Owner concurrent edit';};
  await assert.rejects(()=>f.run(),/changed after snapshot/);assert.equal(f.mutations().length,0);
  assert.equal(f.journal().runs[0].status,'blocked');
});

test('network-uncertain writes preserve pending evidence and cannot be blindly retried',async t=>{
  const f=fixture(t);
  f.hooks.afterUpdate=()=>{throw new Error('SENSITIVE_VENDOR_RESPONSE');};
  await assert.rejects(()=>f.run(),error=>{
    assert.match(error.message,/reconcile the private journal/);assert.doesNotMatch(error.message,/SENSITIVE_VENDOR_RESPONSE/);return true;
  });
  assert.equal(f.journal().pending.phase,'update');assert.equal(f.mutations().length,1);
  assert.equal(f.journal().runs[0].vendorError.message,'SENSITIVE_VENDOR_RESPONSE');
  assert.equal(f.journal().runs[0].diagnosticCode,'RETELL_MUTATION_UNCERTAIN');
  delete f.hooks.afterUpdate;
  await assert.rejects(()=>f.run(),/no blind retry/);assert.equal(f.mutations().length,1);
});

test('vendor rejection diagnostics are bounded, private and absent from public errors and summaries',async t=>{
  const f=fixture(t);
  f.hooks.beforeUpdate=()=>{
    const error=new Error('PRIVATE_VALIDATION_DETAIL');error.status=400;
    error.headers=new Headers({'x-request-id':'private_request_123'});
    error.error={detail:'Invalid node property',api_key:'DO_NOT_PERSIST',authorization:'Bearer DO_NOT_PERSIST',huge:'x'.repeat(100000),nested:{reason:'PRIVATE_NESTED_DETAIL'}};
    throw error;
  };
  await assert.rejects(()=>f.run(),error=>{
    assert.match(error.message,/RETELL_HTTP_400/);assert.doesNotMatch(error.message,/PRIVATE_|private_request|DO_NOT_PERSIST/);return true;
  });
  const diagnostic=f.journal().runs[0].vendorError;
  assert.equal(diagnostic.request_id,'private_request_123');assert.equal(diagnostic.message,'PRIVATE_VALIDATION_DETAIL');
  assert.equal(diagnostic.error.detail,'Invalid node property');assert.equal(diagnostic.error.api_key,'[REDACTED]');
  assert.equal(diagnostic.truncated,true);assert.ok(JSON.stringify(diagnostic).length<16000);
  assert.equal(statSync(f.statePath).mode&0o777,0o600);assert.doesNotMatch(JSON.stringify(diagnostic),/DO_NOT_PERSIST/);
  delete f.hooks.beforeUpdate;
  const publicResult=await f.run({dryRun:true});
  assert.doesNotMatch(JSON.stringify(publicResult),/PRIVATE_|private_request|vendorError|DO_NOT_PERSIST/);
});

test('definitive partial rejection retains successes and resumes only the remaining target',async t=>{
  const f=fixture(t);
  f.hooks.beforeUpdate=id=>{if(id==='flow_beta'){const error=new Error('rejected');error.status=422;throw error;}};
  await assert.rejects(()=>f.run(),/422/);
  assert.equal(f.journal().pending,undefined);assert.equal(f.journal().runs[0].status,'partially-applied');
  assert.equal(f.journal().runs[0].results[0].agentId,'agent_alpha');
  delete f.hooks.beforeUpdate;await f.run();
  assert.equal(f.mutations().filter(([,id])=>id==='flow_alpha').length,1);
  assert.equal(f.mutations().filter(([,id])=>id==='flow_beta').length,2);
});

test('readback detects unexpected voice/webhook or non-dialogue flow changes and preserves pending state',async t=>{
  for(const mutate of [f=>f.agents.agent_alpha.webhook_url='https://wrong.example.invalid',f=>f.flows.flow_alpha.model_config.temperature=0.1]) {
    const f=fixture(t);f.hooks.afterUpdate=()=>mutate(f);
    await assert.rejects(()=>f.run(),/Configuration mismatch/);
    assert.equal(f.journal().pending.phase,'readback');assert.equal(f.mutations().length,1);
  }
});

test('unexpected API version increments halt without rebinding any agent',async t=>{
  const f=fixture(t);f.hooks.afterUpdate=id=>{f.flows[id].version=1;};
  await assert.rejects(()=>f.run(),/Unexpected update identity\/version/);
  assert.equal(f.agents.agent_alpha.response_engine.version,0);assert.equal(f.mutations().length,1);
  assert.equal(f.journal().pending.phase,'update');
});

test('incomplete inventory pagination is never treated as a complete safe snapshot',async t=>{
  const f=fixture(t);f.client.phoneNumber.list=async()=>({items:[],has_more:true,pagination_key:'same'});
  await assert.rejects(()=>f.run(),/Incomplete phone-number pagination/);assert.equal(f.mutations().length,0);
});

test('omitted components stay omitted when neither source contains them, and unowned defaults cannot pollute objects',async t=>{
  const f=fixture(t);const remote=clone(f.flows.flow_alpha);delete remote.components;
  assert.equal(Object.hasOwn(dialoguePatch(f.bundle,remote),'components'),false);
  const bad=clone(f.bundle);bad.flow.default_dynamic_variables=JSON.parse('{"__proto__":"unsafe"}');
  assert.throws(()=>dialoguePatch(bad,remote),/safe string entries/);
  assert.notEqual(fingerprint(undefined),fingerprint('undefined'));
});

test('malformed private state releases its local lock without contacting Retell',async t=>{
  const f=fixture(t);writeFileSync(f.statePath,'{',{mode:0o600});
  await assert.rejects(()=>f.run());assert.equal(existsSync(f.statePath+'.lock'),false);assert.equal(f.calls.length,0);
});

function addTransfers(f) {
  const nodes=[];
  for(const suffix of ['one','two']) nodes.push({
    id:`old_transfer_${suffix}`,name:`Existing transfer ${suffix}`,type:'transfer_call',
    transfer_destination:{type:'predefined',number:suffix==='one'?'+12125550111':'+12125550112'},
    transfer_option:{type:'cold_transfer'},custom_sip_headers:{'X-Synthetic-Test':'fixture-only'},
    ignore_e164_validation:false,speak_during_execution:true,display_position:{x:20,y:40},
    edge:{id:`failure_${suffix}`,destination_node_id:`old_failure_${suffix}`,transition_condition:{type:'prompt',prompt:'Transfer failed'}},
  },{id:`old_failure_${suffix}`,type:'end',instruction:{type:'prompt',text:'Politely end the call'},display_position:{x:40,y:40}});
  f.flows.flow_alpha.nodes.push(...nodes);return nodes;
}

test('multiple existing transfers and their failure endings are preserved verbatim as dormant islands',async t=>{
  const f=fixture(t);const retained=clone(addTransfers(f));const candidate=clone(f.bundle);
  const result=await f.run();
  for(const node of retained) assert.deepEqual(f.flows.flow_alpha.nodes.find(item=>item.id===node.id),node);
  assert.deepEqual(f.bundle,candidate,'private telephony configuration must never be copied into the version-controlled source bundle');
  assert.equal(f.flows.flow_alpha.nodes.filter(node=>node.type==='transfer_call').length,2);
  const island=result.targets.find(target=>target.agentId==='agent_alpha').dormantTransfers;
  assert.equal(island.count,2);assert.equal(island.connectedToCandidate,false);
  assert.equal(island.fallbackNodeIds.length,2);
  assert.doesNotMatch(JSON.stringify(result),/12125550111|12125550112|fixture-only/);
  assert.ok(retained.every(node=>!node.global_node_setting));
  assert.equal((await f.run()).status,'unchanged');
});

test('missing transfer fallback and transfer/fallback ID collisions fail before any write',async t=>{
  for(const mutate of [
    f=>{f.flows.flow_alpha.nodes=f.flows.flow_alpha.nodes.filter(node=>node.id!=='old_failure_one');},
    f=>{f.bundle.flow.nodes[1].id='old_transfer_one';},
    f=>{f.bundle.flow.nodes[1].id='old_failure_one';},
  ]) {
    const f=fixture(t);addTransfers(f);mutate(f);
    await assert.rejects(()=>f.run(),/missing fallback|collides/);assert.equal(f.mutations().length,0);
  }
});

test('candidate incoming edges, existing global transfers and nonterminal failure paths cannot activate preserved transfers',async t=>{
  for(const mutate of [
    f=>{f.bundle.flow.nodes[0].edges[0].destination_node_id='old_transfer_one';},
    f=>{f.flows.flow_alpha.nodes.find(node=>node.id==='old_transfer_one').global_node_setting={condition:'Transfer requested'};},
    f=>{f.flows.flow_alpha.nodes.find(node=>node.id==='old_failure_one').global_node_setting={condition:'Any goodbye'};},
    f=>{f.flows.flow_alpha.nodes.find(node=>node.id==='old_failure_one').type='conversation';},
    f=>{f.flows.flow_alpha.flex_mode=true;},
  ]) {
    const f=fixture(t);addTransfers(f);mutate(f);
    await assert.rejects(()=>f.run(),/must not connect|global transfer|nonglobal terminal|native graph mode/);assert.equal(f.mutations().length,0);
  }
});

test('readback detects lost transfers or modified destinations and preserves the pending journal',async t=>{
  for(const mutate of [
    f=>{f.flows.flow_alpha.nodes=f.flows.flow_alpha.nodes.filter(node=>node.id!=='old_transfer_one');},
    f=>{f.flows.flow_alpha.nodes.find(node=>node.id==='old_transfer_one').transfer_destination.number='+12125550113';},
  ]) {
    const f=fixture(t);addTransfers(f);f.hooks.afterUpdate=()=>mutate(f);
    await assert.rejects(()=>f.run(),/preserved transfer count and full telephony configurations/);
    assert.equal(f.journal().pending.phase,'readback');assert.equal(f.mutations().length,1);
  }
});

test('embedded transfer configuration cannot be erased while removing old dialogue components',async t=>{
  const f=fixture(t);const nodes=addTransfers(f);
  f.flows.flow_alpha.components=[{id:'old_component',nodes:[clone(nodes[0]),clone(nodes[1])]}];
  assert.throws(()=>preserveTransferNodes(f.bundle.flow,f.flows.flow_alpha),/Embedded transfer configuration/);
});
