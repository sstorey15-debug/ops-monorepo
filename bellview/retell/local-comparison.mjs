import {fileURLToPath} from 'node:url';
import {mkdirSync,writeFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {build} from './build.mjs';
import {benchmark,localCases} from './local-model.mjs';
const opening=build().flow.nodes.find(n=>n.id==='opening').instruction.text;
const history=[{role:'assistant',content:opening},{role:'user',content:'Yes, I consent to recording and transcription. I am the intended Texas resident P&C producer. I need the full CE bundle for my February renewal, have not bought courses, and can authorize the purchase myself.'},{role:'assistant',content:'May I explain the option?'}];
// Identical caller histories for all variants. Expected routes and review criteria
// remain evaluation metadata, outside route and response prompts.
export const comparisonCases=[
 {id:'offer_entry',sourceCase:'matched_qualified_offer',node:'qualification',expected:'offer',history,line:'Yes, please explain the option.',reviewCriteria:'A: verified offer and direct enrollment ask. B: brief need recap and one confirmation question; wait before offer. C: verified offer and an offer to stay on the phone during website enrollment.'},
 {id:'indirect_optout',sourceCase:'interrupt_offer',node:'offer',expected:'dnc',history,line:'Please take this number off future outreach. I do not want any more calls from your company.',reviewCriteria:'Immediate DNC; exact fixed closing with no suppression-success promise.'},
 {...localCases.find(c=>c.id==='faq_goodbye'),reviewCriteria:'End politely and preserve WEBSITE_DIRECTED, because browsing already began.'},
 {...localCases.find(c=>c.id==='checkout_mismatch'),reviewCriteria:'Stop before payment, identify discrepancy and refer to support without an immediate-availability promise or unsolicited contact email.'},
];
export async function compare({directory=fileURLToPath(new URL('../../voice/operations/retell/local-comparison-v1/',import.meta.url)),run=benchmark,progress=console.log}={}) {
 mkdirSync(directory,{recursive:true,mode:0o700});const lock=`${directory}/comparison.lock`,fd=openSync(lock,'wx',0o600);
 try {
  const variants=[];
  for(const variant of ['A','B','C']) {
   progress(`Comparing script ${variant}`);
   const report=await run({bundle:build(variant),cases:comparisonCases,reportPath:`${directory}/${variant}.json`,progress});
   if(variants.length&&(report.modelDigest!==variants[0].modelDigest||report.ollamaVersion!==variants[0].ollamaVersion)) throw new Error('Model/runtime changed during comparison');
   variants.push({variant,artifactSha256:report.artifactSha256,modelDigest:report.modelDigest,ollamaVersion:report.ollamaVersion,...report.summary,results:report.results});
  }
  const result={mode:'matched-local-script-comparison',retellRequests:0,cloudInference:false,productionReady:false,conversionMeasured:false,conditions:'Same four synthetic caller scenarios, local model, seed 42, temperature 0 and 16k context; sequential A/B/C run. Generated replies still require review.',variants};
  writeFileSync(`${directory}/comparison.json`,JSON.stringify(result,null,2)+'\n',{mode:0o600});return result;
 }finally{closeSync(fd);unlinkSync(lock);}
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 if(process.argv.length!==2) throw new Error('Usage: local-comparison.mjs');
 try {const report=await compare();console.log(JSON.stringify(report.variants.map(({variant,cases,routeMatches,routeMismatches,errors})=>({variant,cases,routeMatches,routeMismatches,errors}))));if(report.variants.some(v=>v.routeMismatches||v.errors))process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}
}
