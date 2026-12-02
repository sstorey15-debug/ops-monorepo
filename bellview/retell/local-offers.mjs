// Direct node-generation checks deliberately bypass routing. These are separate
// from model-selected route results, so a router mistake cannot hide script style.
import {fileURLToPath} from 'node:url';
import {existsSync,readFileSync,writeFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build} from './build.mjs';
import {MODEL,localMessages,localRequest} from './local-model.mjs';
import {comparisonCases} from './local-comparison.mjs';
import {digest} from './sources.mjs';
export function offerRequest(bundle) {
 const node=bundle.flow.nodes.find(n=>n.id==='purchase_ask');
 return {model:MODEL,messages:[{role:'system',content:bundle.flow.global_prompt+'\n\nCURRENT NODE INSTRUCTION:\n'+node.instruction.text+'\nReturn a JSON object with a reply containing only the words to say to the caller. Do not include analysis or stage directions. /no_think'},...localMessages(comparisonCases[0]),{role:'assistant',content:bundle.flow.nodes.find(n=>n.id==='offer').instruction.text},{role:'user',content:'I choose the P&C bundle.'}],think:false,stream:false,format:{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},options:{temperature:0,seed:42,num_ctx:16384,num_predict:256,num_thread:4},keep_alive:'5m'};
}
export async function checkOffers({directory=fileURLToPath(new URL('../../voice/operations/retell/local-comparison-1.1.4/',import.meta.url)),request=localRequest,progress=console.log}={}) {
 const fd=openSync(`${directory}/offers.lock`,'wx',0o600);
 try {
  const status=await request('/api/status');if(status.cloud?.disabled!==true) throw new Error('Cloud features must be disabled');
  const tags=await request('/api/tags'),model=tags.models?.find(m=>m.name===MODEL);if(!model?.digest||model.remote_host||model.remote_model) throw new Error('Downloaded local model required');
  const version=await request('/api/version');const results=[];
  for(const variant of ['A','B','C']) {
   const bundle=build(variant),body=offerRequest(bundle),requestHash=digest(body),path=`${directory}/offer-${variant}.json`;
   const baseline=JSON.parse(readFileSync(`${directory}/${variant}.json`,'utf8'));
   if(baseline.artifactSha256!==bundle.manifest.artifactSha256||baseline.modelDigest!==model.digest||baseline.ollamaVersion!==version.version) throw new Error('Direct purchase-ask and routing baseline must use identical artifact/model/runtime');
   const old=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
   if(old&&(old.requestHash!==requestHash||old.modelDigest!==model.digest||old.ollamaVersion!==version.version)) throw new Error('Direct purchase-ask report belongs to different inputs');
   if(old?.pending) throw new Error('Interrupted direct purchase-ask request; review report before retry');
   if(old&&typeof old.reply==='string') {results.push(old);continue;}
   const report={variant,mode:'direct-purchase-ask-node-generation',routeSelectionTested:false,model:MODEL,modelDigest:model.digest,ollamaVersion:version.version,artifactSha256:bundle.manifest.artifactSha256,requestHash,pending:true,retellRequests:0,cloudInference:false};
   const save=()=>writeFileSync(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});save();progress(`Generating direct purchase-ask for ${variant}`);
   const started=Date.now(),response=await request('/api/chat',body);
   if(response.done_reason==='length') throw new Error('Direct purchase-ask exceeded token limit');
   const reply=JSON.parse(response.message?.content??'').reply;if(typeof reply!=='string') throw new Error('Missing direct purchase-ask reply');
   report.reply=reply;report.elapsedSeconds=Math.round((Date.now()-started)/10)/100;report.promptTokens=response.prompt_eval_count;report.outputTokens=response.eval_count;report.behavioralVerdict='requires-human-review';delete report.pending;save();results.push(report);progress(`Direct purchase-ask ${variant} complete (${report.elapsedSeconds}s)`);
  }
  writeFileSync(`${directory}/offers.json`,JSON.stringify({mode:'direct-purchase-ask-node-generation',routeSelectionTested:false,results},null,2)+'\n',{mode:0o600});return results;
 }finally{closeSync(fd);unlinkSync(`${directory}/offers.lock`);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {if(process.argv.length!==2)throw new Error('Usage: local-offers.mjs');try{await checkOffers();}catch(e){console.error(e.message);process.exitCode=1;}}
