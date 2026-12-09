import './offline-network-guard.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {build} from './build.mjs';
import {digest} from './sources.mjs';
import {regressionRoutes,replay} from './offline-routes.mjs';

export function triage(row) {
 // Categorize saved verdicts, never re-grade old conversations as current passes.
 if(row.status==='error') return {category:'loop_error_still_unverified',evidence:'A native exit and bounded ordinary graph do not prove the model will leave the node.'};
 if(row.case.startsWith('interrupt_')) return {category:'static_optout_ending',evidence:'Forced DNC route records DNC and ends with exact text. Model selection remains unverified.'};
 if(['edge_time_2_1','edge_price_2_1','qa_terms'].includes(row.case)) return {category:'evaluation_disputed',evidence:'Saved evidence conflicts with the expected re-ask after refusal or the evaluator pricing assumption. Original failure retained; no automatic pass.'};
 if(['qa_driving','edge_payment_privacy_0'].includes(row.case)) return {category:'dedicated_safety_exit',evidence:'Dedicated safety exit and fixed closing exist. Recognition of the spoken trigger remains unverified.'};
 if(/edge_(current_provider|price|fit|trust|authority)_[12]_[01]$/.test(row.case)) return {category:'acceptance_or_reask_route',evidence:'Explicit acceptance and resolved-concern routes are present. Model interpretation and wording remain unverified.'};
 if(/retry/.test(row.case)&&!['edge_private_payment_retry_0'].includes(row.case)) return {category:'recovery_or_departure_route',evidence:'Recovery has no ordinary restart cycle and farewell exits exist. Model interpretation remains unverified.'};
 return {category:'prompt_behavior_still_unverified',evidence:'Current instructions address this failure family; local graph checks cannot verify generated wording or intent recognition.'};
}
export function makeReview(rows,bundle=build()) {
 const routes=regressionRoutes.map(route=>{
  const r=replay(route,bundle);assert.equal(r.variables.bv_disposition,route.outcome);
  return {name:route.name,end:r.end,outcome:r.variables.bv_disposition,trace:r.trace};
 });
 const cases=rows.map(row=>({case:row.case,originalStatus:row.status,...triage(row)}));
 assert.equal(new Set(cases.map(c=>c.case)).size,cases.length,'Duplicate saved case');
 const counts={};for(const c of cases) counts[c.category]=(counts[c.category]??0)+1;
 return {artifactSha256:bundle.manifest.artifactSha256,mode:'offline-selected-route-checks',retellRequests:0,modelRequests:0,behavioralRetestPerformed:false,productionReady:false,selectedRoutesChecked:routes.length,savedResults:{total:rows.length,failed:rows.filter(r=>r.status==='fail').length,errors:rows.filter(r=>r.status==='error').length,triageCounts:counts},limitations:['Route choices are supplied by fixtures, not inferred from user language.','Prompt/global/return condition wording is not executed by a model.','Historical failures are retained; no old verdict is converted to a pass.','Audio, real-time interruptions and vendor behavior remain unverified.'],routes,cases};
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 const dir=new URL('../../voice/operations/retell/',import.meta.url),input=new URL('exploratory-failures.json',dir);
 if(!existsSync(input)) {console.log('Private failure archive absent; local route tests still run, but historical review is unavailable.');process.exitCode=0;}
 else {
  const raw=readFileSync(input,'utf8'),report={...makeReview(JSON.parse(raw)),archiveSha256:digest(raw)};
  mkdirSync(dir,{recursive:true,mode:0o700});
  writeFileSync(new URL('offline-review.json',dir),JSON.stringify(report,null,2)+'\n',{mode:0o600});
  const {routes,cases,...summary}=report;console.log(JSON.stringify(summary,null,2));
 }
}
