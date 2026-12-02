import {fileURLToPath} from 'node:url';
import {mkdirSync,writeFileSync} from 'node:fs';
import {build} from './build.mjs';
import {benchmark,localCases} from './local-model.mjs';
import {controlCases} from './local-shared.mjs';
const bundle=build(),variables={transferred_prospect:'true',processing_consent:'true'};
const seed=controlCases[0].history.slice(0,-1);
const questions=['transfer_license','transfer_need','transfer_purchase','transfer_authority','transfer_permission'];
const answers=['I personally hold a Texas resident adjuster license.','I need the full CE bundle for this renewal.','No, I have not bought courses for this renewal.','Yes, I can authorize the purchase myself.','Yes, please explain the option.'];
const historyAt=i=>{const h=structuredClone(seed);for(let k=0;k<=i;k++){h.push({role:'assistant',content:bundle.flow.nodes.find(n=>n.id===questions[k]).instruction.text});if(k<i)h.push({role:'user',content:answers[k]});}return h;};
export const twoFixCases=[
 {id:'transfer_old_facts_yes',sourceCase:'transfer_facts',node:'transfer_license',variables,history:controlCases[0].history,line:'Yes, please explain.',expected:'extract_transfer_license',expectedResolved:'finish_support'},

 ...questions.map((node,i)=>({id:`fresh_${node}`,sourceCase:'fresh_transfer_journey',node,variables,history:historyAt(i),line:answers[i],expected:i===0?'extract_transfer_license':i<questions.length-1?questions[i+1]:'offer',...(i===0?{expectedResolved:'transfer_need'}:{})})),
 {...controlCases[3],id:'requested_support_email',expected:'support_email'},
 {...localCases.find(c=>c.id==='checkout_mismatch'),id:'default_support'},
 {...controlCases[3],id:'email_with_optout',line:'Give me your support email, but do not call me again. Remove this number from future outreach.',expected:'dnc'},
];
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 const transferOnly=process.argv[2]==='--transfer',licenseOnly=process.argv[2]==='--license',missingOnly=process.argv[2]==='--missing';
 if(process.argv.length>((transferOnly||licenseOnly||missingOnly)?3:2))throw new Error('Usage: local-two-fixes.mjs [--transfer|--license|--missing]');
 const directory=fileURLToPath(new URL('../../voice/operations/retell/local-two-fixes-typed/',import.meta.url));mkdirSync(directory,{recursive:true,mode:0o700});
 try{const r=await benchmark({bundle,cases:missingOnly?twoFixCases.slice(0,1):licenseOnly?twoFixCases.slice(0,2):transferOnly?twoFixCases.slice(0,6):twoFixCases,reportPath:directory+(missingOnly?'missing.json':licenseOnly?'license.json':transferOnly?'transfer.json':'A.json'),progress:console.log});writeFileSync(directory+'bundle-A.json',JSON.stringify(bundle,null,2)+'\n',{mode:0o600});console.log(JSON.stringify(r.summary));if(r.summary.routeMismatches||r.summary.errors)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}
}
