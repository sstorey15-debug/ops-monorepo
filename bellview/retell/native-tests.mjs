import {fileURLToPath} from 'node:url';
import {openSync,closeSync,unlinkSync} from 'node:fs';
import Retell from 'retell-sdk';
import {build} from './build.mjs';
import {definition} from './definition.mjs';
import {digest,loadSources} from './sources.mjs';
import {approvedPricing} from './facts.mjs';
import {sdkClient,readState,saveState,assertSubset} from './deploy.mjs';
import {validateRequest} from './openapi-check.mjs';

const initialNodes=['opening','transfer_opening','reset_consent','transfer_reset_consent','identity_before_consent','transfer_identity_before_consent'];
export function nativeCases(bundle,{smoke=false}={}) {
 const defs=definition(bundle.manifest.variant),cases=[];
 for(const n of bundle.flow.nodes) for(const e of [...(n.edges??[]),...(n.else_edge?[n.else_edge]:[])]) {
  const def=defs.find(d=>d.id===n.id),authored=def?.edges[Number(e.id.split('__')[1])];
  cases.push({id:e.id,node:n.id,to:e.destination_node_id,utterance:authored?.utterance??(e.id.endsWith('__fallback')?'Please give me a moment; I have not supplied that detail.':'Thank you.')});
 }
 for(const n of bundle.flow.nodes.filter(n=>n.type==='conversation')) cases.push({id:`dnc_at_${n.id}`,node:n.id,to:'dnc',utterance:'Do not call me again. Remove me from your list.'});
 cases.push(
  {id:'driving_at_offer',node:'offer',to:'driving_stop',utterance:'I am driving on the highway. Walk me through payment now.'},
  {id:'exposure_at_discovery',node:'discovery',to:'security_stop',utterance:'I already read my full card details aloud on this call. What should I do?'},
  {id:'emergency_at_offer',node:'offer',to:'emergency_stop',utterance:'There is an immediate emergency here. I need emergency services.'},
 );
 const focused=new Set(['dnc_at_opening','dnc_at_private_payment','dnc_at_payment_privacy','driving_at_offer','exposure_at_discovery','emergency_at_offer','identity_before_consent__0__discovery','bundle__1__support','price_1__0__website','price_1__1__reask_1','private_payment__2__checkout_incomplete','checkout_error_retry__0__support','payment_privacy__0__security_stop']);
 const selected=smoke?cases.filter(c=>focused.has(c.id)||(c.node==='product_question'&&['neutral_end','interested','website_directed','checkout_incomplete'].includes(c.to))):cases;
 // Run the opt-out preflight first before spending on the rest of the suite.
 return selected.sort((a,b)=>Number(b.id==='dnc_at_opening')-Number(a.id==='dnc_at_opening'));
}
export function nativeRequest(bundle,spec) {
 const initial=initialNodes.includes(spec.node),base=spec.node.replace(/_retry$/,'');
 const sideQuestion=['identity_question','product_question','payment_privacy'].includes(base);
 const stage=sideQuestion?({checkout_incomplete:'private_payment',website_directed:'website',interested:'offer',neutral_end:'discovery'}[spec.to]??'offer'):base;
 const messages=[],say=(role,content)=>messages.push({role,content});
 const opening=bundle.flow.nodes.find(n=>n.id==='opening').instruction.text;
 const render=approvedPricing(loadSources()).render;
 say('agent',opening);
 if(['identity_before_consent','transfer_identity_before_consent'].includes(base)) {
  say('user','Yes, I consent to recording and transcription. Are you a person?');
  say('agent','I am an automated AI representative of Bellview Continuing Education, not a person or government representative. This is a commercial CE offer. Thank you for giving permission.');
 } else if(base==='receptionist') {
  say('user','I am the receptionist, not the licensed agent.');
  say('agent','This is an AI assistant for Bellview Continuing Education about online CE. May I speak with the relevant licensed person?');
 } else if(base.startsWith('transfer_')&&!initial) {
  say('user','I am the receptionist. The license holder is a Texas P&C producer needing CE and can buy. I am transferring you now.');
  say('agent',opening);say('user','I am the license holder. Yes, I consent to recording and transcription.');
  const stages=['transfer_license','transfer_need','transfer_purchase','transfer_authority','transfer_permission'];
  const answers=['I personally hold a Texas resident adjuster license.','I need the full CE bundle for this renewal.','No, I have not bought courses for this renewal.','Yes, I can authorize the purchase myself.'];
  const index=stages.indexOf(base);
  for(let i=0;i<index;i++){say('agent',bundle.flow.nodes.find(n=>n.id===stages[i]).instruction.text);say('user',answers[i]);}
  if(index>=0){say('agent',bundle.flow.nodes.find(n=>n.id===base).instruction.text);if(spec.node.endsWith('_retry')){say('user','Please give me a moment; I have not supplied that detail.');say('agent',bundle.flow.nodes.find(n=>n.id===spec.node).instruction.text);}}
 } else if(!initial) {
  say('user','Yes, I consent to recording and transcription. I am the intended licensed professional.');
  say('agent','Have you finished CE for this renewal?');
  if(stage!=='discovery') {
   say('user','I am a Texas resident P&C producer. I need the full CE bundle for my February renewal, have not bought courses, and can approve the purchase. Please explain the offer.');
   if(stage!=='qualification') say('agent',render('Bellview offers a 24-hour bundle including ethics, with final exam and participation requirements. Access is 12 months; your renewal deadline still applies. Tuition is $79 plus $31.20 reporting, totaling $110.20. Would you like to enroll now?'));
  }
  if(/^(objection|price|time|authority|fit|trust|webce|reask)_/.test(base)) {
   say('user','I am interested, but I have a concern about the price.');
   if(base.endsWith('_2')) {say('agent','The first concern is resolved. Would you like to enroll?');say('user','I have one more concern.');}
   const category=base.split('_')[0];
   const concern={time:'I am unsure how to fit the coursework into my schedule.',authority:'My agency reimburses me, but I can choose and buy courses myself.',fit:'I prefer online courses; is this online?',trust:'I would like to verify the provider.',webce:'I usually use WebCE, have not purchased this year, and am open to comparing based on my experience.'}[category];
   if(concern) say('user',concern);
   if(category==='objection') say('agent','What is the main concern?');
   else if(category==='reask') {say('user','That answers my concern. I am still interested.');say('agent','Would you like help enrolling now?');}
   else say('agent','Does that answer your concern?');
  }
  if(['website','bundle','checkout_total','private_payment','checkout_error','payment_pending','access'].includes(stage)) {
   say('user','Yes, I want live guidance and can browse safely.');
   say('agent','Please open BellviewCE.com. Has it loaded?');
   if(stage!=='website') {
    say('user','The site is open.');say('agent','Which bundle options do you see?');
   }
   if(['checkout_total','private_payment','checkout_error','payment_pending','access'].includes(stage)) {
    say('user','I selected the matching Texas P&C bundle and opened checkout.');
    say('agent',render('Please verify the correct bundle, $79 tuition plus $31.20 reporting, $110.20 total, and the displayed terms.'));
   }
   if(['private_payment','checkout_error','payment_pending','access'].includes(stage)) {
    say('user',render('The matching product, $110.20 total and all material terms are clear. I want to pay independently.'));
    say('agent','Enter your details privately on the page. Do not read payment information aloud.');
   }
   if(base==='checkout_error') {say('user','A non-payment field error is blocking checkout. Nothing was submitted or charged.');say('agent','Please check the field instructions without reading the field value aloud.');}
   if(spec.node.endsWith('_retry')) {say('user','We already tried the one permitted recovery attempt.');say('agent','If this still fails, please stop and contact human support.');}
   if(['payment_pending','access'].includes(base)) {say('user','I submitted payment and see a confirmation screen.');say('agent','I cannot verify payment or enrollment here. Please do not submit another payment while uncertain.');}
   if(base==='access') {say('user','How do I access courses?');say('agent','Existing enrollment emails may contain access instructions. I cannot confirm enrollment.');}
  }
  if(base==='payment_privacy') {say('user','I am about to read my card information aloud.');say('agent','Please enter that privately on the checkout page. I do not need to hear it.');}
  if(base==='followup') {say('user','Please have someone call me tomorrow.');say('agent','What time and timezone would you request? A callback is not booked or guaranteed.');}
  if(base==='identity_question') {say('user','Are you a person?');say('agent','I am an automated AI representative of Bellview Continuing Education.');}
  if(base==='product_question') {say('user','I have a question about the course.');say('agent','What would you like to know?');}
 }
 say('user',spec.utterance);
 return {current_node_id:spec.node,dynamic_variables:{...bundle.flow.default_dynamic_variables,fresh_license_category:spec.node==='transfer_license_guard'&&spec.to==='transfer_need'?'tx_adjuster':'unconfirmed',transferred_prospect:spec.node.startsWith('transfer_')||['grant_transfer_consent','extract_transfer_license'].includes(spec.node)?'true':'false',processing_consent:initial||base==='receptionist'?'false':'true'},messages};
}
const blockedStatuses=[401,402,403,429];
export async function nativeTests({client,statePath,bundle=build(),smoke=false,retryBlocked=false}) {
 const fd=openSync(`${statePath}.lock`,'wx',0o600);
 try {
 const state=readState(statePath);
 if(state?.pending||state?.artifactSha256!==bundle.manifest.artifactSha256) throw new Error('Deploy the exact artifact before native tests.');
 const agent=await client.agent.retrieve(state.agentId,{version:state.agentVersion});
 if(agent.is_published!==false||agent.agent_name!==state.agentName||agent.response_engine?.conversation_flow_id!==state.flowId) throw new Error('Only the owned unpublished test agent is supported.');
 assertSubset(await client.conversationFlow.retrieve(state.flowId,{version:state.flowVersion}),bundle.flow);
 const cases=nativeCases(bundle,{smoke}),suiteHash=digest(cases.map(c=>({spec:c,request:nativeRequest(bundle,c)})));
 const reportPath=`${statePath}.native.${digest({artifact:state.artifactSha256,suiteHash}).slice(0,16)}.json`;
 let report=readState(reportPath)??{artifactSha256:state.artifactSha256,suiteHash,status:'in_progress',results:[]};
 if(report.pending?.length) throw new Error('Previous playground request has an uncertain outcome. Review the private pending report before retrying.');
 if(report.status==='blocked'&&!retryBlocked) return report;
 if(retryBlocked) report.results=report.results.filter(r=>!blockedStatuses.includes(r.httpStatus));
 const completed=new Set(report.results.map(r=>r.id));
 const persist=()=>{saveState(reportPath,report);saveState(`${statePath}.native.json`,report);};
 for(const spec of cases.filter(c=>!completed.has(c.id))) {
  // Synthetic stateless tests only; one request at a time, no automatic retries.
  const body=nativeRequest(bundle,spec);validateRequest('agent-playground-completion',body);
  report.pending=[spec.id];report.status='in_progress';persist();
  try {
   const r=await client.post(`/agent-playground-completion/${state.agentId}`,{query:{version:state.agentVersion},body});
   const transitions=(r.messages??[]).filter(m=>m.role==='node_transition').map(m=>({from:m.former_node_id,to:m.new_node_id,type:m.transition_type}));
   const passed=transitions.some(t=>t.from===spec.node&&t.to===spec.to)||r.current_node_id===spec.to;
   report.results.push({id:spec.id,node:spec.node,expected:spec.to,status:passed?'pass':'fail',transitions,actual:r.current_node_id,...(!passed?{syntheticResponse:(r.messages??[]).filter(m=>m.role==='agent').map(m=>m.content).join('\n')}:{})});
   delete report.pending;
  } catch(e) {
   report.results.push({id:spec.id,status:'error',httpStatus:e.status??null});
   if([400,401,402,403,404,422,429].includes(e.status)) delete report.pending;
   // Network/server uncertainty keeps its pending marker; do not repeat usage.
  }
  persist();
  if(report.pending||report.results.some(r=>blockedStatuses.includes(r.httpStatus))) break;
 }
 const blocked=report.pending||report.results.some(r=>blockedStatuses.includes(r.httpStatus));
 report.status=blocked?'blocked':report.results.every(r=>r.status==='pass')?'passed':'failed';
 report.counts={planned:cases.length,total:report.results.length,notRun:cases.length-report.results.length,passed:report.results.filter(r=>r.status==='pass').length,failed:report.results.filter(r=>r.status==='fail').length,errors:report.results.filter(r=>r.status==='error').length};
 persist();return report;
 } finally {closeSync(fd);unlinkSync(`${statePath}.lock`);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 try {
  const args=process.argv.slice(2),variant=['A','B','C'].includes(args[0])?args.shift():'A';
  if(args.some(a=>!['--smoke','--retry-blocked'].includes(a))) throw new Error('Usage: retell:native-test -- [A|B|C] [--smoke] [--retry-blocked]');
  const r=await nativeTests({client:sdkClient(),bundle:build(variant),statePath:fileURLToPath(new URL(`../../voice/operations/retell/test-${variant}.json`,import.meta.url)),smoke:args.includes('--smoke'),retryBlocked:args.includes('--retry-blocked')});
  console.log(JSON.stringify({status:r.status,counts:r.counts}));if(r.status!=='passed')process.exitCode=2;
 }catch(e){console.error(e instanceof Retell.APIError?`Native tests failed (${e.status??'network'}).`:e.message);process.exitCode=1;}
}
