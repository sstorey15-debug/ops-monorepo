import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from './build.mjs';
import { scenarios } from './scenarios.mjs';
const root=new URL('../../',import.meta.url);
const file=new URL('node_modules/.cache/bellview-retell/check.mts',root);
mkdirSync(new URL('./',file),{recursive:true});
let source=`import type { ConversationFlowCreateParams, ConversationFlowUpdateParams } from 'retell-sdk/resources/conversation-flow';\nimport type { AgentCreateParams } from 'retell-sdk/resources/agent';\nimport type { TestCreateTestCaseDefinitionParams, TestCreateBatchTestParams } from 'retell-sdk/resources/tests';\n`;
for(const variant of ['A','B','C']) {
 const {flow,agent}=build(variant);
 const response_engine={type:'conversation-flow',conversation_flow_id:'schema_fixture',version:0};
 source+=`const flow${variant} = ${JSON.stringify(flow)} satisfies ConversationFlowCreateParams;\n`;
 source+=`const update${variant} = {...flow${variant},version:0} satisfies ConversationFlowUpdateParams;\n`;
 source+=`const agent${variant} = ${JSON.stringify({...agent,response_engine})} satisfies AgentCreateParams;\n`;
 const s=scenarios(variant)[0];
 source+=`const scenario${variant} = ${JSON.stringify({name:s.id,user_prompt:s.user_prompt,metrics:s.metrics,response_engine,llm_model:'gpt-4.1'})} satisfies TestCreateTestCaseDefinitionParams;\n`;
 source+=`const batch${variant} = ${JSON.stringify({response_engine,test_case_definition_ids:['test_fixture']})} satisfies TestCreateBatchTestParams;\n`;
}
writeFileSync(file,source);
try {
 const r=spawnSync(process.execPath,[fileURLToPath(new URL('node_modules/typescript/bin/tsc',root)),'--noEmit','--skipLibCheck','--target','es2022','--module','nodenext',fileURLToPath(file)],{cwd:root,encoding:'utf8'});
 if(r.status!==0) {process.stderr.write(r.stdout+r.stderr);process.exitCode=1;} else console.log('PASS: all A/B/C native create/update/agent/simulation payloads type-check against official retell-sdk 6.2.25.');
} finally {rmSync(file,{force:true});}
