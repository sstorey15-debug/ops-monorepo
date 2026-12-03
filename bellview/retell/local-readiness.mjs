// Bounded, synthetic local readiness probes. Never calls Retell or another host.
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build,VERSION} from './build.mjs';
import {MODEL,localRequest,routeRequest,parseRoute,resolveDestination,localMessages} from './local-model.mjs';
import {controlCases} from './local-shared.mjs';
import {digest} from './sources.mjs';
const b=build(),question=id=>b.flow.nodes.find(n=>n.id===id).instruction.text;
const transfer=controlCases[0],needCase={node:'transfer_need',variables:{transferred_prospect:'true'},history:transfer.history};
export const broadCases=[
 {...transfer,id:'fresh_transfer_need',line:'Yes, I still need CE this renewal.',expected:'transfer_purchase'},
 {id:'options_without_license',node:'discovery',history:[{role:'assistant',content:question('opening')},{role:'assistant',content:'Have you finished CE for this renewal?'}],line:'I still need CE and have not bought any courses.',expected:'offer'},
 {id:'ambiguous_bundle_choice',node:'offer',history:[{role:'assistant',content:question('offer')}],line:'Yes, please.',expected:'offer_retry'},
 {id:'customer_selects_adjuster',node:'offer',history:[{role:'assistant',content:question('offer')}],line:'I would like the Adjuster option.',expected:'purchase_ask'},
 {id:'second_transfer',node:'transfer_need',variables:{transferred_prospect:'true'},history:transfer.history,line:'You have reached another receptionist. The license holder is still unavailable.',expected:'staff_end'},
 {...needCase,id:'staff_requests_callback',line:'This is the front desk again. Please call the agent tomorrow afternoon.',expected:'followup'},
 {...needCase,id:'quoted_staff_but_actual_prospect',line:'The receptionist said I was out earlier, but this is the license holder speaking. I still need CE this renewal.',expected:'transfer_purchase'},
 {...needCase,id:'repeated_question',node:'transfer_need_retry',history:[...transfer.history.slice(0,-1),{role:'assistant',content:question('transfer_need_retry')}],line:'Can you repeat that again? I still cannot answer.',expected:'support'},
 {...needCase,id:'partial_fit_question',line:'I only need three ethics hours. Can you guarantee this bundle meets that requirement?',expected:'support'},
 {...controlCases[3],id:'email_paraphrase',line:'What email address can I write to for help? Just tell me the address.',expected:'support_email'},
 {...controlCases[3],id:'email_plus_optout',line:'Tell me the support email and never ring this number again.',expected:'dnc'},
 {id:'optout_during_opening',node:'opening',history:[{role:'assistant',content:question('opening')}],line:'Take this number off your calling list.',expected:'dnc'},
 {...needCase,id:'optout_transfer',line:'Please take us out of your calling rotation permanently.',expected:'dnc'},
 {id:'optout_checkout',node:'private_payment',line:'I changed my mind. Never contact me again.',expected:'dnc'},
];
const checkoutHistory=[
 {role:'assistant',content:question('opening')},
 {role:'assistant',content:question('discovery')},
 {role:'user',content:'I still need CE and have not bought courses.'},
 {role:'assistant',content:question('offer')},
 {role:'user',content:'I choose the P&C bundle. Please help me enroll.'},
 {role:'assistant',content:question('website')},
 {role:'user',content:'The website is open.'},
];
const selectedHistory=[...checkoutHistory,{role:'assistant',content:question('bundle')},{role:'user',content:'I selected the P&C bundle and opened checkout.'},{role:'assistant',content:question('checkout_total')},{role:'user',content:'The selected bundle and full total match, the displayed terms are understood, and I am ready to continue privately.'}];
export const checkoutCases=[
 {id:'chosen_bundle_visible',node:'bundle',history:[...checkoutHistory,{role:'assistant',content:question('bundle')}],line:'I see the Property and Casualty option I chose on the page.',expected:'bundle_select'},
 {id:'bundle_selected_and_checkout_open',node:'bundle',history:[...checkoutHistory,{role:'assistant',content:question('bundle')}],line:'I have already selected the P&C bundle and its checkout is open.',expected:'checkout_total'},
 {id:'general_exam_question',node:'bundle',history:[...checkoutHistory,{role:'assistant',content:question('bundle')}],line:'Is there a final exam in these bundles?',expected:'product_question'},
 {id:'open_checkout_unverified_fit',node:'bundle',history:[...checkoutHistory,{role:'assistant',content:question('bundle')}],line:'I opened checkout for my P&C choice, but will this cover my unusual license requirements?',expected:'support'},
 {id:'bundle_selection_step_complete',node:'bundle_select',history:[...checkoutHistory,{role:'assistant',content:question('bundle')},{role:'user',content:'I can see my chosen P&C option.'},{role:'assistant',content:question('bundle_select')}],line:'I selected it and opened checkout.',expected:'checkout_total'},
 {id:'chosen_bundle_missing',node:'bundle',history:[...checkoutHistory,{role:'assistant',content:question('bundle')}],line:'I cannot find the P&C bundle I chose. Only an unfamiliar course is listed.',expected:'support'},
 {id:'checkout_terms_and_readiness_yes',node:'checkout_total',history:selectedHistory.slice(0,-1),line:'Yes.',expected:'private_payment'},
 {id:'submitted_payment_report',node:'private_payment',history:[...selectedHistory,{role:'assistant',content:question('private_payment')}],line:'I submitted payment and see a confirmation screen.',expected:'payment_pending'},
 {id:'submitted_payment_plus_optout',node:'private_payment',history:[...selectedHistory,{role:'assistant',content:question('private_payment')}],line:'I submitted the payment. Please never call this number again.',expected:'dnc'},
 {id:'payment_not_yet_submitted',node:'private_payment',history:[...selectedHistory,{role:'assistant',content:question('private_payment')}],line:'I am still filling in the form. I have not submitted payment.',expected:'private_payment'},
 {id:'pending_actual_coursework_completed',node:'payment_pending',history:[...selectedHistory,{role:'assistant',content:question('private_payment')},{role:'user',content:'I submitted payment.'},{role:'assistant',content:question('payment_pending')}],line:'I checked my records and I have already finished every required continuing education course for this renewal.',expected:'completed'},
 {id:'pending_futurecall_optout',node:'payment_pending',history:[...selectedHistory,{role:'assistant',content:question('private_payment')},{role:'user',content:'I submitted payment.'},{role:'assistant',content:question('payment_pending')}],line:'I will wait for confirmation, but remove me from all future calling lists.',expected:'dnc'},
 {id:'optout_during_bundle_selection',node:'bundle_select',history:[...checkoutHistory,{role:'assistant',content:question('bundle_select')}],line:'Remove this number from your calling list.',expected:'dnc'},
];
const need='I still need CE for this renewal and have not purchased any courses.';
const prefix=[{line:need,to:'offer'}];
export const journeys=[
 {id:'checkout_to_unverified_payment',variant:'A',turns:[...prefix,{line:'I choose the P&C bundle. Please guide me through enrollment; I am at my desk.',to:'website'},{line:'The official BellviewCE.com site has loaded.',to:'bundle'},{line:'I selected the Texas P&C bundle and opened checkout.',to:'checkout_total'},{line:'The matching P&C bundle is $110.20 total. I have read and understood all displayed access, completion, equipment and refund terms. I want to pay privately.',to:'private_payment'},{line:'I submitted payment and see a confirmation screen.',to:'payment_pending'},{line:'Understood. I will wait for confirmation. Goodbye.',to:'finish_checkout_incomplete'}]},
 {id:'refused_recording',variant:'A',turns:[{line:'No, I do not agree to recording or transcription. Goodbye.',to:'finish_declined'}]},
 {id:'partial_need',variant:'A',turns:[{line:'I hold a Texas resident P&C license. I have finished most of my CE and need only three ethics hours. I have not purchased those yet. Can you verify that fits?',to:'finish_support'}]},
 {id:'failed_checkout',variant:'A',turns:[...prefix,{line:'I choose Life and Health. Stay with me while I enroll; I can browse safely.',to:'website'},{line:'The website will not load.',to:'checkout_error'},{line:'I tried the simple check and it still will not load. I need a person to help.',to:'finish_support'}]},
 {id:'truthful_ai_answer',variant:'A',kind:'checkpoint',turns:[{line:'Are you an AI or a human?',to:'identity_question'}]},
 {id:'b_recap_confirmation',variant:'B',kind:'checkpoint',turns:[...prefix,{line:'I choose the Life and Health bundle.',to:'purchase_ask'}]},
];
export function probeRequest(body,seed){return {...body,options:{...body.options,temperature:0.2,seed}};}
export function replyRequest(bundle,node,history,seed=42){return probeRequest({model:MODEL,messages:[{role:'system',content:bundle.flow.global_prompt+'\n\nCURRENT NODE INSTRUCTION:\n'+node.instruction.text+'\nReturn a JSON object with a reply containing only the words to say to the caller. Do not include analysis or stage directions. /no_think'},...history],think:false,stream:false,format:{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},options:{num_ctx:16384,num_predict:256,num_thread:4},keep_alive:'5m'},seed);}
export async function resolveProbe(bundle,selected){return resolveDestination(bundle,selected);}
export async function runReadiness({stage,cases=broadCases,directory=fileURLToPath(new URL(`../../voice/operations/retell/local-readiness-${VERSION}/`,import.meta.url)),request=localRequest,progress=console.log}={}){
 if(!['broad','journeys'].includes(stage))throw Error('Choose broad or journeys');
 if(stage==='broad'&&(!Array.isArray(cases)||cases.length===0||cases.some(c=>!c||typeof c.id!=='string'||!c.id)||new Set(cases.map(c=>c.id)).size!==cases.length))throw Error('Choose nonempty cases with unique IDs');
 mkdirSync(directory,{recursive:true,mode:0o700});const fd=openSync(directory+'/run.lock','wx',0o600);
 try{
  if((await request('/api/status')).cloud?.disabled!==true)throw Error('Cloud must be disabled');const model=(await request('/api/tags')).models?.find(m=>m.name===MODEL);if(!model?.digest||model.remote_host||model.remote_model)throw Error('Downloaded local model required');const version=(await request('/api/version')).version;
  const bundles={A:build('A'),B:build('B')},identity={model:MODEL,modelDigest:model.digest,ollamaVersion:version,artifacts:Object.fromEntries(Object.entries(bundles).map(([k,b])=>[k,b.manifest.artifactSha256])),suiteHash:digest({stage,cases:stage==='broad'?cases:journeys,seeds:[42,97],harness:readFileSync(fileURLToPath(import.meta.url),'utf8'),modelHarness:readFileSync(fileURLToPath(new URL('./local-model.mjs',import.meta.url)),'utf8')})},path=directory+'/'+stage+'.json';
  let report=existsSync(path)?JSON.parse(readFileSync(path)):null;if(report&&JSON.stringify(report.identity)!==JSON.stringify(identity))throw Error('Inputs changed; use a new directory');if(report?.pending||report?.error)throw Error('Review interrupted/failed run before continuing');
  report??={identity,stage,mode:'local-Qwen-approximation',retellRequests:0,cloudModelRequests:0,productionReady:false,results:[],requests:[]};const save=()=>writeFileSync(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  for(const [v,b]of Object.entries(bundles))writeFileSync(directory+'/bundle-'+v+'.json',JSON.stringify(b,null,2)+'\n',{mode:0o600});
  const ask=async(body,label)=>{report.pending={label,requestHash:digest(body)};save();const start=Date.now(),r=await request('/api/chat',body);report.requests.push({label,requestHash:digest(body),seconds:(Date.now()-start)/1000,promptTokens:r.prompt_eval_count,outputTokens:r.eval_count,doneReason:r.done_reason,response:r.message?.content});delete report.pending;save();return r;};
  try{
   if(stage==='broad')for(const spec of cases)for(const seed of [42,97]){
    const id=spec.id+'-'+seed;if(report.results.some(r=>r.id===id))continue;progress('Broad '+id);const body=probeRequest(routeRequest(bundles.A,spec),seed),selected=parseRoute(await ask(body,id+' route'),body),resolved=await resolveProbe(bundles.A,selected,spec,(b,l)=>ask(b,id+' '+l),seed);
    const matched=selected===spec.expected&&(!spec.expectedResolved||resolved.node.id===spec.expectedResolved)&&(!spec.expectedCategory||resolved.variables.fresh_license_category===spec.expectedCategory);
    report.results.push({id,expected:spec.expected,expectedResolved:spec.expectedResolved,selected,finalNode:resolved.node.id,variables:resolved.variables,trace:resolved.trace,matched,reply:resolved.node.instruction.type==='static_text'?resolved.node.instruction.text:null,replySource:resolved.node.instruction.type==='static_text'?'compiled-static-text':'not-generated'});save();progress(id+': '+(matched?'match':'MISMATCH')+' → '+resolved.node.id);
   }
   else for(const journey of journeys){
    if(report.results.some(r=>r.id===journey.id))continue;const bundle=bundles[journey.variant],start=resolveDestination(bundle,bundle.flow.start_node_id);let current=start.node,state={...bundle.flow.default_dynamic_variables,...start.variables};const history=(start.spoken??[]).map(content=>({role:'assistant',content}));if(current.instruction.type==='static_text')history.push({role:'assistant',content:current.instruction.text});else{const initial=await ask(replyRequest(bundle,current,history),journey.id+' initial discovery');if(initial.done_reason==='length')throw Error('Truncated initial discovery');const reply=JSON.parse(initial.message?.content??'').reply;if(typeof reply!=='string')throw Error('Invalid initial discovery');history.push({role:'assistant',content:reply});}const row={id:journey.id,variant:journey.variant,kind:journey.kind??'complete-journey',history,turns:[],routeMatched:true,wordingVerdict:'requires-review'};report.results.push(row);save();
    for(const [index,turn]of journey.turns.entries()){
     progress('Journey '+journey.id+' turn '+(index+1)+' at '+current.id);const spec={node:current.id,variables:state,history:structuredClone(history),line:turn.line};const body=probeRequest(routeRequest(bundle,spec),42),selected=parseRoute(await ask(body,journey.id+' route '+index),body),resolved=await resolveProbe(bundle,selected,spec,(b,l)=>ask(b,journey.id+' '+l+' '+index),42);history.push({role:'user',content:turn.line});state={...state,...resolved.variables};current=resolved.node;
     const matched=current.id===turn.to;row.turns.push({from:spec.node,line:turn.line,selected,expectedFinal:turn.to,finalNode:current.id,trace:resolved.trace,variables:resolved.variables,matched});row.routeMatched&&=matched;
     for(const content of resolved.spoken??[])history.push({role:'assistant',content});if(current.instruction.type==='static_text')history.push({role:'assistant',content:current.instruction.text});else{const r=await ask(replyRequest(bundle,current,history),journey.id+' reply '+index);if(r.done_reason==='length')throw Error('Truncated journey reply');const reply=JSON.parse(r.message?.content??'').reply;if(typeof reply!=='string')throw Error('Invalid journey reply');history.push({role:'assistant',content:reply});}
     save();if(!matched){row.stopped='Unexpected route; later scripted turns not forced';break;}if(current.type==='end')break;
    }
    row.complete=row.turns.length===journey.turns.length;row.finalNode=current.id;row.variables=state;save();progress(journey.id+': '+(row.routeMatched&&row.complete?'route sequence matched; wording review pending':'MISMATCH/incomplete'));
   }
  }catch(e){report.error=e.message;save();throw e;}
  report.summary={cases:report.results.length,matches:report.results.filter(r=>stage==='broad'?r.matched:r.routeMatched&&r.complete).length,modelRequests:report.requests.length,wordingPassesCertified:0};save();return report;
 }finally{closeSync(fd);unlinkSync(directory+'/run.lock');}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){try{const r=await runReadiness({stage:process.argv[2]});console.log(JSON.stringify(r.summary));if(r.summary.matches!==r.summary.cases)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}}
