import Ajv from 'ajv-draft-04';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from './build.mjs';
import {scenarios} from './scenarios.mjs';
export function validateRequest(operation,payload) {
 const schema=JSON.parse(readFileSync(new URL(`schema/${operation}.json`,import.meta.url),'utf8'));
 const validate=new Ajv({strict:false,validateFormats:false,allErrors:true}).compile(schema);
 if(!validate(payload)) throw new Error(`Official ${operation} schema rejected payload: ${JSON.stringify(validate.errors).slice(0,2000)}`);
}
if(process.argv[1]===fileURLToPath(import.meta.url)) {
 for(const variant of ['A','B','C']) {
  const b=build(variant),response_engine={type:'conversation-flow',conversation_flow_id:'schema_fixture',version:0};
  validateRequest('create-conversation-flow',b.flow);
  validateRequest('update-conversation-flow',{...b.flow,version:0});
  validateRequest('create-agent',{...b.agent,response_engine});
  const s=scenarios(variant)[0];
  validateRequest('create-test-case-definition',{name:s.id,user_prompt:s.user_prompt,metrics:s.metrics,response_engine,llm_model:'gpt-4.1'});
  validateRequest('create-batch-test',{response_engine,test_case_definition_ids:['test_fixture']});
 }
 console.log('PASS: A/B/C requests match official Retell OpenAPI revision 2026-12-01-d5a805c, including numeric limits.');
}
