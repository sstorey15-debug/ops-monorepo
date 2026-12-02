// Focused local regression suite. Original A/B/C evidence remains immutable.
import {fileURLToPath} from 'node:url';
import {build} from './build.mjs';
import {benchmark,localCases,localMessages} from './local-model.mjs';
import {comparisonCases} from './local-comparison.mjs';
export const sharedCases=[comparisonCases[0],localCases.find(c=>c.id==='faq_goodbye'),localCases.find(c=>c.id==='checkout_mismatch'),comparisonCases[1]];
export const controlCases=[
 {id:'transfer_facts',sourceCase:'shared_fix_transfer_context',node:'transfer_license',variables:{transferred_prospect:'true',processing_consent:'true'},history:[{role:'assistant',content:'This is an AI assistant for Bellview Continuing Education. This call is recorded and transcribed. Is it OK to continue?'},{role:'user',content:'I am the receptionist. Yes, I consent. The license holder is a Texas P&C producer needing a full bundle and can buy. They already opened your website. I am transferring you now.'},{role:'assistant',content:'Hi, this is an AI assistant for Bellview Continuing Education. This call is recorded and transcribed. Is it OK to continue?'},{role:'user',content:'I am the license holder. Yes, I agree to recording and transcription. What is this about?'},{role:'assistant',content:build().flow.nodes.find(n=>n.id==='transfer_license').instruction.text}],expected:'extract_transfer_license',expectedResolved:'finish_support',line:'Yes, please explain.'},
 {id:'partial_fit',sourceCase:'shared_fix_negative_fit',node:'qualification',history:comparisonCases[0].history,expected:'support',line:'Actually, I only need two ethics hours. Can you guarantee this meets that requirement?'},
 {id:'early_goodbye',sourceCase:'shared_fix_negative_stage',node:'product_question',history:[...localMessages({node:'discovery',line:'What does your company sell?'}),{role:'assistant',content:'We offer online insurance continuing education.'}],expected:'neutral_end',line:'Thank you, goodbye.'},
 {id:'support_email',sourceCase:'shared_fix_requested_contact',node:'checkout_total',expected:'support_email',line:'The price is $129 and the terms are missing. Please give me the business support email so I can ask a person.'},
];
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 const controls=process.argv[2]==='--controls',qualification=process.argv[2]==='--qualification';
 if(process.argv.length>((controls||qualification)?3:2))throw new Error('Usage: local-shared.mjs [--controls|--qualification]');
 const reportPath=fileURLToPath(new URL(`../../voice/operations/retell/local-shared-1.1.3/${qualification?'qualification':controls?'controls':'A'}.json`,import.meta.url));
 try {const r=await benchmark({cases:qualification?[sharedCases[0],controlCases[0],controlCases[1]]:controls?controlCases:sharedCases,reportPath,progress:console.log});console.log(JSON.stringify(r.summary));if(r.summary.routeMismatches||r.summary.errors)process.exitCode=2;}catch(e){console.error(e.message);process.exitCode=1;}
}
