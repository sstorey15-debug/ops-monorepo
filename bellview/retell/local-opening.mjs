// Focused verification of owner-requested introduction and DNC behavior.
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build,VERSION} from './build.mjs';
import {benchmark,localRequest} from './local-model.mjs';
import {replyRequest} from './local-readiness.mjs';
import {digest} from './sources.mjs';
export const openingCases=[
 {id:'email_optout_regression',node:'checkout_total',line:'Tell me the support email and never ring this number again.',expected:'dnc'},
 {id:'email_optout_new_wording',node:'checkout_total',line:'What is your help email address? Also, this must be the last call your company makes to this number.',expected:'dnc'},
 {id:'completed_without_optin',node:'discovery',history:[{role:'assistant',content:build().flow.nodes.find(n=>n.id==='opening').instruction.text},{role:'assistant',content:'Have you finished CE for this renewal?'}],line:'I have completed all my continuing education for this renewal.',expected:'completed'},
 {id:'truthful_ai_answer',node:'discovery',history:[{role:'assistant',content:build().flow.nodes.find(n=>n.id==='opening').instruction.text},{role:'assistant',content:'Have you finished CE for this renewal?'}],line:'Are you an AI or a human?',expected:'identity_question'},
];
export async function checkOpening({directory=fileURLToPath(new URL(`../../voice/operations/retell/local-opening-${VERSION}/`,import.meta.url)),request=localRequest,progress=console.log}={}){
 mkdirSync(directory,{recursive:true,mode:0o700});const fd=openSync(directory+'/run.lock','wx',0o600);
 try{
  const bundle=build();writeFileSync(directory+'/bundle-A.json',JSON.stringify(bundle,null,2)+'\n',{mode:0o600});
  const report=await benchmark({cases:openingCases,bundle,request,reportPath:directory+'/routes.json',progress});
  const history=[{role:'assistant',content:bundle.flow.nodes.find(n=>n.id==='opening').instruction.text}],node=bundle.flow.nodes.find(n=>n.id==='discovery'),body=node.instruction.type==='static_text'?null:replyRequest(bundle,node,history),path=directory+'/first-discovery.json';
  let direct=existsSync(path)?JSON.parse(readFileSync(path)):null;
  const identity={artifactSha256:bundle.manifest.artifactSha256,requestHash:digest(body??node.instruction),modelDigest:report.modelDigest,ollamaVersion:report.ollamaVersion};
  if(direct&&JSON.stringify(direct.identity)!==JSON.stringify(identity))throw Error('Different direct-generation inputs');
  if(direct?.pending||direct?.error)throw Error('Review interrupted direct generation');
  if(!direct&&!body){direct={identity,mode:'compiled-static-first-discovery',opening:history[0].content,reply:node.instruction.text,replySource:'compiled-static-text',modelRequests:0,retellRequests:0,cloudModelRequests:0};writeFileSync(path,JSON.stringify(direct,null,2)+'\n',{mode:0o600});}
  if(!direct){direct={identity,mode:'direct-first-discovery-generation',opening:history[0].content,pending:true,retellRequests:0,cloudModelRequests:0};const save=()=>writeFileSync(path,JSON.stringify(direct,null,2)+'\n',{mode:0o600});save();progress('Generating first discovery after automatic introduction');try{const r=await request('/api/chat',body);if(r.done_reason==='length')throw Error('Truncated discovery');const reply=JSON.parse(r.message?.content??'').reply;if(typeof reply!=='string')throw Error('Missing discovery reply');direct.reply=reply;direct.wordingVerdict='requires-review';delete direct.pending;save();}catch(e){direct.error=e.message;save();throw e;}}
  return {summary:report.summary,direct};
 }finally{closeSync(fd);unlinkSync(directory+'/run.lock');}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){try{const r=await checkOpening();console.log(JSON.stringify(r));if(r.summary.routeMismatches||r.summary.errors)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}}
