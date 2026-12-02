// Direct support-node generations; no route selection is tested here.
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build} from './build.mjs';
import {localRequest,localMessages,MODEL} from './local-model.mjs';
import {sharedCases,controlCases} from './local-shared.mjs';
import {digest} from './sources.mjs';
export async function checkSupport({directory=fileURLToPath(new URL('../../voice/operations/retell/local-shared-final/',import.meta.url)),request=localRequest,progress=console.log}={}) {
 mkdirSync(directory,{recursive:true,mode:0o700});const fd=openSync(`${directory}/support.lock`,'wx',0o600);
 try {
  if((await request('/api/status')).cloud?.disabled!==true)throw new Error('Cloud features must be disabled');
  const model=(await request('/api/tags')).models?.find(m=>m.name===MODEL);
  if(!model?.digest||model.remote_host||model.remote_model)throw new Error('Downloaded local model required');
  const version=(await request('/api/version')).version,bundle=build(),node=bundle.flow.nodes.find(n=>n.id==='finish_support');
  const results=[];
  for(const spec of [sharedCases[2],controlCases[3]]) {
   const body={model:MODEL,messages:[{role:'system',content:bundle.flow.global_prompt+'\n\nCURRENT NODE INSTRUCTION:\n'+node.instruction.text+'\nReturn a JSON object with a reply containing only the words to say to the caller. Do not include analysis or stage directions. /no_think'},...localMessages(spec)],think:false,stream:false,format:{type:'object',properties:{reply:{type:'string'}},required:['reply'],additionalProperties:false},options:{temperature:0,seed:42,num_ctx:16384,num_predict:256,num_thread:4},keep_alive:'5m'};
   const path=`${directory}/${spec.id}.json`,requestHash=digest(body),old=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
   if(old&&(old.requestHash!==requestHash||old.modelDigest!==model.digest||old.ollamaVersion!==version))throw new Error('Report input changed; use new directory');
   if(old?.pending)throw new Error('Interrupted request requires review');
   if(old&&typeof old.reply==='string'){results.push(old);continue;}
   const report={id:spec.id,mode:'direct-support-generation',routeSelectionTested:false,artifactSha256:bundle.manifest.artifactSha256,model:MODEL,modelDigest:model.digest,ollamaVersion:version,requestHash,retellRequests:0,cloudModelRequests:0,pending:true};
   const save=()=>writeFileSync(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});save();progress(`Generating support: ${spec.id}`);
   const start=Date.now(),response=await request('/api/chat',body);
   if(response.done_reason==='length')throw new Error('Reply truncated');
   report.reply=JSON.parse(response.message?.content??'').reply;if(typeof report.reply!=='string')throw new Error('Missing reply');
   report.elapsedSeconds=(Date.now()-start)/1000;report.behavioralVerdict='requires-human-review';delete report.pending;save();results.push(report);progress(`Support complete: ${spec.id}`);
  }
  return results;
 }finally{closeSync(fd);unlinkSync(`${directory}/support.lock`);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){if(process.argv.length!==2)throw new Error('Usage: local-support.mjs');try{await checkSupport();}catch(e){console.error(e.message);process.exitCode=1;}}
