// Offline operator CLI. Read a private aggregate JSON document from stdin; emit only calculated results.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {weekly,pilot,reconcile,capitalBalance,marginGate} from './reporting.mjs';
export function report(input) {
 const {weeks,policy,bank,capital,days}=input;
 if(!Array.isArray(weeks)||weeks.length<1||weeks.length>4) throw Error('Provide one to four weekly records');
 const rows=weeks.map(w=>({weekStart:w.weekStart,...weekly(w,policy)}));
 return {source:'operator-supplied aggregates',requiresHumanVerification:true,weeks:rows,pilot:weeks.length===4?pilot(weeks,policy):null,bank:bank?reconcile(bank):null,unreturnedCapitalCents:capital?capitalBalance(capital.fundedCents,capital.returnedCents):null,marginGate:days?marginGate(days):null};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try {console.log(JSON.stringify(report(JSON.parse(readFileSync(0,'utf8'))),null,2));}
 catch {console.error('Invalid or incomplete reporting input; no report generated');process.exitCode=1;}
}
