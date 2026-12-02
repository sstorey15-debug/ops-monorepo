// Batch independent route checks before typed extraction to reuse the local prompt cache.
import {fileURLToPath} from 'node:url';
import {mkdirSync,readFileSync,writeFileSync,existsSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build} from './build.mjs';
import {MODEL,localRequest,routeRequest,extractionRequest,parseRoute,resolveWithExtraction} from './local-model.mjs';
import {twoFixCases} from './local-two-fixes.mjs';
import {digest} from './sources.mjs';
export async function checkLicenseGate({directory=fileURLToPath(new URL('../../voice/operations/retell/local-license-gate-v2/',import.meta.url)),request=localRequest,progress=console.log}={}) {
 mkdirSync(directory,{recursive:true,mode:0o700});const fd=openSync(`${directory}/run.lock`,'wx',0o600);
 try {
  if((await request('/api/status')).cloud?.disabled!==true)throw new Error('Cloud features must be disabled');
  const model=(await request('/api/tags')).models?.find(m=>m.name===MODEL);if(!model?.digest||model.remote_host||model.remote_model)throw new Error('Downloaded local model required');
  const version=(await request('/api/version')).version,bundle=build(),cases=twoFixCases.slice(0,2),suiteHash=digest(cases.map(spec=>({spec,route:routeRequest(bundle,spec),extraction:extractionRequest(bundle,spec)}))),path=`${directory}/report.json`;
  let report=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
  if(report&&(report.artifactSha256!==bundle.manifest.artifactSha256||report.suiteHash!==suiteHash||report.modelDigest!==model.digest||report.ollamaVersion!==version))throw new Error('Different gate inputs; use a new directory');
  if(report?.pending||report?.error)throw new Error('Interrupted/failed gate check requires review');
  report??={artifactSha256:bundle.manifest.artifactSha256,model:MODEL,modelDigest:model.digest,ollamaVersion:version,suiteHash,mode:'native-route-plus-typed-extraction-approximation',retellRequests:0,cloudModelRequests:0,productionReady:false,results:[]};
  const save=()=>writeFileSync(path,JSON.stringify(report,null,2)+'\n',{mode:0o600});
  writeFileSync(`${directory}/bundle-A.json`,JSON.stringify(bundle,null,2)+'\n',{mode:0o600});
  try {
   for(const spec of cases.filter(s=>!report.results.some(r=>r.id===s.id))) {
    const body=routeRequest(bundle,spec);report.pending={id:spec.id,stage:'route'};save();progress(`Routing license answer: ${spec.id}`);
    const start=Date.now(),response=await request('/api/chat',body),selected=parseRoute(response,body);
    report.results.push({id:spec.id,expected:spec.expected,expectedResolved:spec.expectedResolved,selected,routeRequestHash:digest(body),routeSeconds:(Date.now()-start)/1000});delete report.pending;save();
   }
   for(const row of report.results.filter(r=>!r.finalNode)) {
    const spec=cases.find(s=>s.id===row.id);report.pending={id:spec.id,stage:'extraction'};save();progress(`Extracting current license: ${spec.id}`);
    const resolved=await resolveWithExtraction(bundle,row.selected,spec,request);row.finalNode=resolved.node.id;row.variables=resolved.variables;row.trace=resolved.trace;row.extraction=resolved.extraction;row.routeMatched=row.selected===spec.expected&&row.finalNode===spec.expectedResolved;
    row.replySource=resolved.node.instruction.type==='static_text'?'compiled-static-text':'not-generated';row.reply=resolved.node.instruction.type==='static_text'?resolved.node.instruction.text:null;delete report.pending;save();progress(`${spec.id}: ${row.routeMatched?'expected route and outcome':'MISMATCH'} (${row.variables.fresh_license_category??'no extraction'})`);
   }
  }catch(e){report.error=e.message;delete report.pending;save();throw e;}
  report.summary={cases:report.results.length,matched:report.results.filter(r=>r.routeMatched).length,failed:report.results.filter(r=>!r.routeMatched).length};save();return report;
 }finally{closeSync(fd);unlinkSync(`${directory}/run.lock`);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){if(process.argv.length!==2)throw new Error('Usage: local-license-gate.mjs');try{const r=await checkLicenseGate();console.log(JSON.stringify(r.summary));if(r.summary.failed)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}}
