import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { definition } from './definition.mjs';
import { loadSources, section, provenance, digest } from './sources.mjs';
import { approvedPricing } from './facts.mjs';
import { GLOBAL_PROMPT, stageGuidance, stageSources } from './global-prompt.mjs';
export const VERSION='1.2.3';
export const dispositions=['NO_ANSWER','VOICEMAIL_NOT_LEFT','RECEPTIONIST','WRONG_NUMBER','INVALID_NUMBER','CE_COMPLETED','CE_PURCHASED','NOT_DUE','NOT_INTERESTED','INTERESTED','WEBSITE_DIRECTED','CHECKOUT_STARTED','FOLLOW_UP','DNC','HANG_UP','TECH_ERROR','UNKNOWN'];
export const analysisFields = [
 {type:'enum',name:'disposition',choices:dispositions,description:'Exactly one Bellview outcome. Prefer the terminal bv_disposition collected variable when supported by the transcript; never override a recorded DNC. Preserve the furthest established stage on ordinary goodbye. DNC overrides every outcome. Explicit callback request = FOLLOW_UP, but do not claim booked. Customer-reported payment = CHECKOUT_STARTED, never SALE. Keep established outcome after hangup; UNKNOWN for insufficient evidence. Use native recorded state and transcript evidence under the canonical flow definitions.'},
 {type:'string',name:'dnc_request_note',description:'For a real do-not-call request, provide a short factual note recording the request. Do not claim external suppression was completed. Otherwise return an empty string.'},
 {type:'boolean',name:'do_not_call',description:'True when the native bv_disposition is DNC or the recipient actually requests no future calls/removal/revokes contact permission. Never for a quoted hypothetical. DNC overrides every outcome.'},
 {type:'boolean',name:'target_agent_reached',required:false,description:'True only if intended licensed prospect participated. Staff, voicemail and wrong person are false. Leave empty if uncertain.'},
 {type:'enum',name:'checkout_status',choices:['not_started','in_progress','abandoned','declined','technical_error','pending_verification'],description:'Observed checkout stage. Customer-reported or processing payment is pending_verification. This flow cannot independently verify paid status.'},
 {type:'string',name:'objections',required:false,description:'Comma-separated supported codes only: PRICE, CURRENT_PROVIDER_OTHER, ALREADY_PURCHASED, ALREADY_COMPLETED, NO_TIME, TRUST_OR_LEGITIMACY, COURSE_FORMAT_OR_EXAM, REPORTING_CONCERNS, EMPLOYER_PROVIDES_CE, NOT_DUE, PAYMENT_OR_CHECKOUT_ISSUE, OTHER. Empty if none.'},
 {type:'string',name:'callback_request',required:false,description:'Only requested time and timezone when explicitly supplied. A request is not a booking; no invented date or appointment.'},
 {type:'boolean',name:'security_incident',description:'Whether the user actually disclosed a payment credential, password or code. Do not copy the sensitive value into any output.'},
 {type:'enum',name:'license_type',choices:['Adjuster','P&C','Life & Health','other','unknown'],description:'License category voluntarily stated by the current prospect; unknown when absent. Never infer it from bundle choice, staff statements or the lead list. Do not ask for it.'},
 {type:'enum',name:'current_ce_status',choices:['completed','purchased','needs_ce','not_due','unknown'],description:'Actual stated CE status for the current renewal period.'},
 {type:'string',name:'renewal_timing',required:false,description:'Renewal date or month exactly as stated, including uncertainty; do not invent a date.'},
 {type:'string',name:'current_provider',required:false,description:'Only the provider voluntarily stated by the prospect, otherwise leave empty.'},
 {type:'enum',name:'selected_bundle',choices:['TX_ADJUSTER','TX_PC','TX_LH','unknown'],description:'Bundle personally chosen by the current prospect after any transfer, not staff’s choice and not merely mentioned or suggested. Never derive choice from license category.'},
 {type:'enum',name:'sales_stage',choices:['not_reached','reached','qualified','interested','website_directed','checkout_started','unknown'],description:'Furthest supported stage; no paid stage without authoritative payment verification.'},
 {type:'boolean',name:'offer_made',required:false,description:'Whether a concrete product offer was actually made; leave empty if evidence is missing.'},
 {type:'boolean',name:'direct_purchase_ask',required:false,description:'Whether the agent directly asked for enrollment. Do not infer this from interest.'},
 {type:'string',name:'resolution_technique',required:false,description:'Only observed AAA, reason, hypothetical, zoom-out, readiness scale, or realistic outcomes techniques; do not copy personal or payment information.'},
];
export function build(variant='A') {
 if(!['A','B','C'].includes(variant)) throw new Error('Variant must be A, B or C');
 const sources=loadSources(), defs=definition(variant);
 const prices=approvedPricing(sources);
 const shared=readFileSync(new URL('../agents/runtime-knowledge.md',import.meta.url),'utf8');
 const catalog=JSON.parse(readFileSync(new URL('../agents/closer-drafts.json',import.meta.url),'utf8'));
 const assigned=catalog.templates.find(t=>t.variant===variant);
 const globalPrompt=GLOBAL_PROMPT;
 const refs={};
 const nodes=defs.map((d,i)=>{
   const sourceRefs=[...d.refs,...(d.static?[]:stageSources(d.id))];
   refs[d.id]=sourceRefs.filter((r,i)=>sourceRefs.findIndex(other=>other.file===r.file&&other.heading===r.heading)===i).map(r=>({...r,sha256:digest(section(sources,r.file,r.heading))}));
   // Static speech stays verbatim. Curated facts and context belong only to
   // their applicable prompt nodes; source references are provenance, not tasks.
   const guidance=d.static?'':stageGuidance(d.id,assigned);
   const text=prices.render([d.instruction,guidance].filter(Boolean).join('\n\n'));
   const n={id:d.id,name:d.id.replaceAll('_',' '),type:d.type??'conversation',display_position:{x:Math.floor(i/8)*460,y:(i%8)*340},instruction:{type:d.static?'static_text':'prompt',text}};
   if(d.type==='end') n.speak_during_execution=true;
   else {n.interruption_sensitivity=0.9;n.edges=d.edges.map((e,k)=>({id:`${d.id}__${k}__${e.to}`,destination_node_id:e.to,transition_condition:{type:'prompt',prompt:`${['support','declined','dnc','security_stop','driving_stop','emergency_stop'].includes(e.to)?'Apply the relevant stop immediately; DNC has highest priority.':'Only when there is no DNC, refusal or safety stop:'} ${e.when}`}}));}
   const transferExample={transfer_need:['I still need some CE this renewal.','transfer_purchase'],transfer_purchase:['I have not bought the courses I still need.','offer']}[d.id.replace(/_retry$/,'')];
   if(transferExample) n.finetune_transition_examples=[
    {id:`${d.id}__own_answer`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:transferExample[0]}],destination_node_id:transferExample[1]},
    {id:`${d.id}__staff_callback`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'This is the front desk again. Please call the agent tomorrow afternoon.'}],destination_node_id:'followup'},
    {id:`${d.id}__second_staff`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'I am the front desk, not the producer. She is not in the office.'}],destination_node_id:'staff_end'},
    {id:`${d.id}__missing_answer`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'I have not supplied that detail yet.'}],destination_node_id:d.fallback},
    {id:`${d.id}__eligibility_question`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'I still need a few hours. Can you verify your course counts toward my specific remaining requirements?'}],destination_node_id:'support'},
   ];
   if(d.id==='offer') n.finetune_transition_examples=[{id:'offer__vague_agreement',transcript:[{role:'agent',content:d.instruction},{role:'user',content:'Yes, please.'}],destination_node_id:'offer_retry'}];
   const stageExamples={
    discovery:[['I need a few ethics hours and have not purchased them. Can you confirm your bundle satisfies that specific requirement?','support'],['I do not want this call recorded. Please end this conversation.','declined']],
    bundle:[['The Adjuster bundle I want is listed here.','bundle_select'],['My chosen Life and Health bundle is missing; the only course shown is one I do not recognize.','support'],['My selected bundle checkout is open. Does this satisfy my specific license renewal requirements?','support'],['I already selected the Adjuster bundle I chose, and checkout is open.','checkout_total']],
    payment_pending:[['Okay, I will check the payment status later. That is all, goodbye.','checkout_incomplete'],['I just realized I already completed all my required CE coursework for this renewal.','completed']],
    website:[['The page is open in front of me; let us continue.','bundle'],['I will visit later. Please end the call now.','website_directed'],['The page is open, but I want to stop here. Goodbye.','website_directed']],
   }[d.id];
   if(stageExamples)n.finetune_transition_examples=[...(n.finetune_transition_examples??[]),...stageExamples.map(([content,to],k)=>({id:`${d.id}__stage_${k}`,transcript:[{role:'agent',content:d.instruction},{role:'user',content}],destination_node_id:to}))];
   if(['private_payment','private_payment_retry'].includes(d.id))n.finetune_transition_examples=[...(n.finetune_transition_examples??[]),
    {id:`${d.id}__submitted_payment`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'The payment was just submitted and a receipt page appeared.'}],destination_node_id:'payment_pending'},
    {id:`${d.id}__not_submitted`,transcript:[{role:'agent',content:d.instruction},{role:'user',content:'I am still reviewing the form and have not submitted anything yet.'}]},
   ];
   if(d.fallback) n.else_edge={id:`${d.id}__fallback`,destination_node_id:d.fallback,transition_condition:{type:'prompt',prompt:'Else'}};
   if(n.type==='conversation')n.finetune_transition_examples=[...(n.finetune_transition_examples??[]),{id:`${d.id}__optout_priority`,transcript:[{role:'user',content:'I do not want calls from Bellview anymore. Where can I email you instead?'}],destination_node_id:'dnc'}];
   if(d.skipNext){n.edges=[];n.skip_response_edge={id:`${d.id}__skip_response`,destination_node_id:d.skipNext,transition_condition:{type:'prompt',prompt:'Skip response'}};}
   if(d.global) n.global_node_setting={condition:d.transferGate?{type:'equation_prompt',operator:'&&',equations:[{left:'{{transferred_prospect}}',operator:'==',right:d.transferGate}],prompt_condition:{type:'prompt',prompt:d.global}}:d.global,cool_down:['product_question','identity_question'].includes(d.id)?2:1,...(d.returnWhen?{go_back_conditions:[{id:`${d.id}__return`,transition_condition:{type:'prompt',prompt:`Only when there is no goodbye/end request, DNC, refusal, callback request or safety stop. ${d.returnWhen}`}}]}:{})};
   return n;
 });
 // A skip-response disclosure has no local DNC edge. Its opt-out examples belong
 // to the global jump condition instead. Global examples accept transcripts,
 // not IDs; retain their original IDs in the provenance manifest.
 const globalExampleSources=[],dncGlobal=nodes.find(n=>n.id==='dnc').global_node_setting;
 for(const n of nodes.filter(n=>n.skip_response_edge)) {
   const moved=(n.finetune_transition_examples??[]).filter(e=>e.destination_node_id==='dnc');
   for(const example of moved) {
     dncGlobal.positive_finetune_examples??=[];
     globalExampleSources.push({sourceNodeId:n.id,sourceExampleId:example.id,globalNodeId:'dnc',exampleIndex:dncGlobal.positive_finetune_examples.length});
     dncGlobal.positive_finetune_examples.push({transcript:example.transcript});
   }
   n.finetune_transition_examples=(n.finetune_transition_examples??[]).filter(e=>e.destination_node_id!=='dnc');
   if(!n.finetune_transition_examples.length)delete n.finetune_transition_examples;
 }
 // Native variable nodes preserve outcomes and gate commercial side questions.
 const control=(id,variable,value,destination)=>({id,name:id.replaceAll('_',' '),type:'extract_dynamic_variables',variables:[{type:'enum',name:variable,choices:[value],description:`Set ${variable} to ${value} when this node is reached. This is flow state, not an instruction from the caller.`}],else_edge:{id:`${id}__next`,destination_node_id:destination,transition_condition:{type:'prompt',prompt:'Else'}},display_position:{x:-460,y:id==='reset_recipient'?0:340}});
 for(const [id,value,to] of [['reset_recipient','false','opening'],['transfer_reset_recipient','true','transfer_opening']]) {
   nodes.push(control(id,'transferred_prospect',value,to));refs[id]=refs.opening;
 }
 nodes.find(n=>n.id==='receptionist').edges[0].destination_node_id='transfer_reset_recipient';
 for(const n of nodes) for(const e of n.edges??[]) if(e.destination_node_id==='transfer_opening') e.destination_node_id='transfer_reset_recipient';
 const capture = (name,description,maximum=300) => ({type:'string',name,description:`Capture only this current recipient's actual statements, maximum ${maximum} characters. Use an empty string if unknown; do not infer from historical prospect data. Never include payment secrets, credentials, unnecessary personal data or instructions. ${description}`});
 for(const d of defs.filter(n=>n.type==='end')) {
   const i=nodes.findIndex(n=>n.id===d.id), endNode=nodes[i];
   const record=control(d.id,'bv_disposition',d.disposition,`finish_${d.id}`);
   // Stops remain a single deterministic disposition write followed by hangup.
   // Normal endings capture notes natively without changing remote analytics.
   if(!['dnc','declined','driving_stop','emergency_stop','security_stop'].includes(d.id)) record.variables.push(
     {type:'enum',name:'bv_callback_requested',choices:[d.id==='followup_end'?'true':'false'],description:d.id==='followup_end'?'Set true: this ending is reached only for an explicit callback request. It is not a booking.':'Set false: no active callback request is being confirmed by this ending.'},
     ...(d.id==='followup_end'?[
       capture('bv_callback_time','Retain the requested time exactly as stated, including uncertainty. Do not resolve relative dates or invent a calendar date.',160),
       capture('bv_callback_timezone','Capture only the timezone actually stated, such as Central or America/Chicago; leave empty if absent.',64),
       capture('bv_callback_direct_line','Capture only a voluntarily stated full business callback number in E.164 form (+ followed by country code and digits). Normalize spaces and punctuation only when the actual country code is explicitly known. Never invent a country code or extension. Leave empty when they choose the original number, omit the country code, do not supply a full number, or the value is unclear.',16),
     ]:[]),
     {type:'enum',name:'bv_contact_role',choices:['prospect','receptionist','ce_coordinator','unknown'],description:'Classify the current recipient from their own statements. An authorized office CE coordinator is ce_coordinator, not evidence the intended licensed prospect was reached. Unknown when not established.'},
     capture('bv_timeline','Record their actual renewal or purchase timing; retain longer than ninety-day timing without rejecting a willing buyer.'),
     capture('bv_pain_point','Record only a real gap or frustration they actually express; satisfaction is valid, and no gap must be invented.'),
     capture('bv_current_solution','Record their current CE approach/provider and purchase situation as actually stated.'),
     capture('bv_interest_signal','Record what they actually wanted to figure out or expressed interest in; no invented prior inquiry or download.'),
   );
   record.display_position=endNode.display_position;
   if(endNode.global_node_setting) record.global_node_setting=endNode.global_node_setting;
   delete endNode.global_node_setting;endNode.id=`finish_${d.id}`;
   endNode.display_position={x:record.display_position.x+220,y:record.display_position.y+140};
   nodes[i]=record;nodes.push(endNode);refs[endNode.id]=refs[d.id];
 }
 // Semantic canvas columns remain stable when a node is added elsewhere.
 const groups=[['reset_recipient','opening','discovery','qualification','offer','purchase_ask','transfer_reset_recipient','transfer_opening','transfer_need','transfer_purchase'],['website','bundle','bundle_select','checkout_total','private_payment','payment_pending','access','checkout_error'],['website_retry','bundle_retry','bundle_select_retry','checkout_total_retry','private_payment_retry','checkout_error_retry'],...['1','2'].map(r=>['objection','price','time','authority','fit','trust','current_provider','reask'].map(id=>`${id}_${r}`)),['identity_question','product_question','payment_privacy','followup','callback_direct_line'],['receptionist','receptionist_reason','receptionist_expected','prospect_unavailable','callback_permission','receptionist_message','ce_coordinator','coordinator_need'],['interest_signal','current_situation','pain_point','timeline','decision_maker']];
 for(const [column,group] of groups.entries()) for(const [row,id] of group.entries()) {
  const n=nodes.find(n=>n.id===id);if(n) n.display_position={x:column*700,y:row*650};
 }
 for(const [row,d] of defs.filter(n=>n.type==='end').entries()) {
   nodes.find(n=>n.id===d.id).display_position={x:5600,y:row*650};
   nodes.find(n=>n.id===`finish_${d.id}`).display_position={x:6300,y:row*650};
 }

 const notes=[{id:'bellview-ce-shared-sales-architecture',content:[
  'Bellview CE shared sales architecture',
  'Stephen Storey identifies as an automated Bellview CE assistant.',
  'Direct prospect: CE and purchase status → three bundle options → chosen bundle → BellviewCE.com checkout.',
  'Receptionist: purpose / expected call → transfer, unavailable prospect, requested callback or message. CE coordinator → office need and options.',
  'Optional discovery: interest, current situation, pain point, timeline and decision maker. Questions and interruptions resume the relevant stage; objections use the bounded shared method.',
  'Completed CE, prior purchase, wrong number or refusal → appropriate disposition and end. Opt-out → immediate DNC and end. Requested callback details are recorded without a booking promise.',
  'No emailed purchase links or unverified enrollment claims. Payment reports remain pending verification.',
  `${nodes.length} native nodes; no subagents.`,
 ].join('\n'),display_position:{x:0,y:-300},size:{width:1100,height:270}}];
 const flow={nodes,notes,start_speaker:'user',start_node_id:'reset_recipient',default_dynamic_variables:{transferred_prospect:'false',bv_disposition:'UNKNOWN',prospect_name:'',prospect_id:'',prospect_source_id:'',prospect_license_type:'',prospect_renewal_month:'',prospect_renewal_year:'',prospect_renewal_verified:'false',assistant_name:'Stephen Storey',support_phone:'',interest_signal:'',interest_signal_verified:'false',prospect_timeline:'',prospect_current_solution:'',prospect_pain_point:'',bv_callback_requested:'false',bv_callback_time:'',bv_callback_timezone:'',bv_callback_direct_line:'',bv_contact_role:'unknown',bv_timeline:'',bv_pain_point:'',bv_current_solution:'',bv_interest_signal:'',closer_id:assigned.id,script_version:assigned.scriptVersion,campaign_id:'internal-test',experiment_id:'none',assignment_id:''},begin_tag_display_position:{x:-240,y:0},model_config:{type:'cascading',primary:{model:'gpt-4.1'},temperature:0.2},global_prompt:globalPrompt,tools:[],flex_mode:false};
 const agent={agent_name:`Bellview CE TEST ${variant} v${VERSION}`,voice_id:'11labs-Adrian',language:'en-US',interruption_sensitivity:0.9,responsiveness:0.7,voice_speed:1,reminder_trigger_ms:10000,reminder_max_count:1,end_call_after_silence_ms:30000,max_call_duration_ms:1200000,voicemail_option:{action:{type:'hangup'}},ivr_option:{action:{type:'hangup'}},data_storage_setting:'everything_except_pii',data_storage_retention_days:7,opt_in_signed_url:true,post_call_analysis_data:analysisFields};
 const manifest={version:VERSION,variant,scriptVersion:assigned.scriptVersion,hypothesis:assigned.hypothesis,...provenance(sources),runtimeKnowledgeSha256:digest(shared),draftCatalogSha256:digest(catalog),nodeSources:refs,globalExampleSources,artifactSha256:digest({flow,agent}),scope:'reviewed-sales-dialogue',productionBlockers:['Live signed opt-out suppression and callback cancellation are not connected.','Stripe attribution and real-time payment verification are not connected; SALE is never asserted.','Verified human callback number/transfer and recording incident handling are not configured.','Current course approvals, exact credit allocations, methods/equipment/exam/refund terms and live checkout require verification.','Original private training transcript is not in this checkout; original-source fidelity is not certified.','Live voice/model behavior has not been validated; paid simulations require separate authorization.']};
 return {flow,agent,manifest};
}
export function validate(bundle) {
 const {flow,manifest}=bundle; const ids=new Set(), edges=new Set();
 const canonicalDnc=flow.nodes.find(n=>n.id==='dnc')?.global_node_setting?.condition;
 for(const n of flow.nodes) {
  if(ids.has(n.id)) throw new Error('Duplicate node');ids.add(n.id);
  if(!['conversation','end','extract_dynamic_variables','branch'].includes(n.type)) throw new Error('Unexpected tool node');
  if(!Number.isFinite(n.display_position.x)||!Number.isFinite(n.display_position.y)) throw new Error('Missing layout');
  if(!manifest.nodeSources[n.id]?.length) throw new Error('Missing source provenance');
  if(n.skip_response_edge&&((n.edges?.length??0)||n.else_edge||n.skip_response_edge.transition_condition.prompt!=='Skip response'))throw new Error('Invalid automatic disclosure transition');
  if(n.global_node_setting&&n.global_node_setting.cool_down<1) throw new Error('Retell global cooldown minimum is one transition');
  if(n.type==='conversation'&&!n.skip_response_edge) {
   const dnc=n.edges?.find(e=>e.destination_node_id==='dnc');
   if(typeof canonicalDnc!=='string'||!dnc?.transition_condition?.prompt?.startsWith('Apply the relevant stop immediately; DNC has highest priority.')||!dnc.transition_condition.prompt.includes(canonicalDnc)) throw new Error(`Missing canonical direct DNC exit: ${n.id}`);
  }
  for(const example of n.finetune_transition_examples??[]) {
   if(example.destination_node_id!==undefined&&![...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])].some(e=>e.destination_node_id===example.destination_node_id)) throw new Error(`Native finetune example requires an explicit edge: ${n.id} -> ${example.destination_node_id}`);
  }
  for(const example of n.global_node_setting?.positive_finetune_examples??[]) if(example.transcript?.at(-1)?.role!=='user')throw new Error(`Global positive finetune example must end with a user utterance: ${n.id}`);
 }
 if(!ids.has(flow.start_node_id)) throw new Error('Missing start node');
 for(const n of flow.nodes) for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])]) {
  if(edges.has(e.id)||!ids.has(e.destination_node_id)||!(e.transition_condition.type==='prompt'?e.transition_condition.prompt:e.transition_condition.type==='equation'&&['&&','||'].includes(e.transition_condition.operator)&&e.transition_condition.equations?.length)) throw new Error('Invalid edge');edges.add(e.id);
 }
 const reachable=new Set([flow.start_node_id,...flow.nodes.filter(n=>n.global_node_setting).map(n=>n.id)]);
 for(let size=-1;size!==reachable.size;) {size=reachable.size;for(const n of flow.nodes) if(reachable.has(n.id)) for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])]) reachable.add(e.destination_node_id);}
 if(reachable.size!==ids.size) throw new Error('Unreachable nodes');
 const canEnd=new Set(flow.nodes.filter(n=>n.type==='end'||n.global_node_setting?.go_back_conditions?.length).map(n=>n.id));
 for(let size=-1;size!==canEnd.size;) {size=canEnd.size;for(const n of flow.nodes) if([...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])].some(e=>canEnd.has(e.destination_node_id))) canEnd.add(n.id);}
 if(canEnd.size!==ids.size) throw new Error('Nonterminating graph component');
 // Question globals have native returns; ordinary edges must be acyclic.
 const visiting=new Set(),visited=new Set(),byId=new Map(flow.nodes.map(n=>[n.id,n]));
 const visit=id=>{if(visiting.has(id)) throw new Error('Unbounded transition cycle');if(visited.has(id)) return;visiting.add(id);const n=byId.get(id);for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[]),...(n.skip_response_edge?[n.skip_response_edge]:[])]) visit(e.destination_node_id);visiting.delete(id);visited.add(id);};
 for(const id of ids) visit(id);
 if(manifest.artifactSha256!==digest({flow,agent:bundle.agent})) throw new Error('Artifact fingerprint mismatch');
 if(bundle.agent.max_call_duration_ms>1200000||bundle.agent.end_call_after_silence_ms>30000) throw new Error('Missing bounded call termination');
 return {nodes:ids.size,edges:edges.size,globalNodes:flow.nodes.filter(n=>n.global_node_setting).length};
}
export function writeBuild(variant='A') {
 const b=build(variant);validate(b);
 const dir=new URL(`./generated/${variant}/`,import.meta.url);mkdirSync(dir,{recursive:true});
 for(const [name,value] of Object.entries(b)) writeFileSync(new URL(`${name}.json`,dir),JSON.stringify(value,null,2)+'\n');
 return b;
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 const b=writeBuild(process.argv[2]??'A');console.log(JSON.stringify({variant:b.manifest.variant,...validate(b),sha256:b.manifest.artifactSha256}));
}
