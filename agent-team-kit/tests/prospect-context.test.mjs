import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prospectVariables } from '../skills/voice-call-staging/assets/prospect-context.mjs';
import { buildRequest } from '../skills/voice-call-staging/assets/retell-adapter.mjs';
import { dispatch } from '../owner/dispatch-batch.mjs';
import { makeProject, ownerEnv, NOW } from './helpers/project.mjs';

const settings = {from_number:'+15125550100',agent_id:'agent_fixture',agent_version:0,
  assistant_name:'Stebo',support_phone:'+15125550199',support_phone_verified:true,
  prospect_context:{approved_source_ids:['approved_export']}};
const row = {contact_id:'C-001',prospect_source_id:'approved_export',prospect_name:'Morgan Example',
  prospect_license_type:'P&C',prospect_renewal_month:'12',prospect_renewal_year:'2026',prospect_renewal_verified:'true',
  prospect_timeline:'Before the end of the month',prospect_current_solution:'Still looking',prospect_pain_point:'Limited study time',
  interest_signal:'Asked about online courses',interest_signal_verified:'true'};

test('verified export fields become string variables while identity and support come from pinned settings',()=>{
  const vars=prospectVariables({...row,assistant_name:'Impersonated Person',support_phone:'+15125550001',bv_disposition:'SALE',processing_consent:'true'},settings,'C-001');
  assert.equal(vars.prospect_name,'Morgan Example');
  assert.equal(vars.prospect_renewal_month,'December');
  assert.equal(vars.prospect_renewal_year,'2026');
  assert.equal(vars.prospect_renewal_verified,'true');
  assert.equal(vars.assistant_name,'Stebo');
  assert.equal(vars.support_phone,'+15125550199');
  assert.equal(vars.interest_signal_verified,'true');
  assert.equal(vars.bv_disposition,undefined);
  assert.equal(vars.processing_consent,undefined);
  assert.ok(Object.values(vars).every(value=>typeof value==='string'));
});

test('renewal and interest claims require an approved source, explicit true attestation and valid values',()=>{
  for(const patch of [{prospect_source_id:'unapproved'},{prospect_renewal_verified:'yes'},{prospect_renewal_verified:'false'},
    {prospect_renewal_month:'Never'},{prospect_renewal_year:'December 2026'}]) {
    const vars=prospectVariables({...row,...patch},settings,'C-001');
    assert.equal(vars.prospect_renewal_verified,'false');
    assert.equal(vars.prospect_renewal_month,'');assert.equal(vars.prospect_renewal_year,'');
  }
  const untrusted=prospectVariables(row,{...settings,prospect_context:undefined},'C-001');
  assert.equal(untrusted.interest_signal,'');assert.equal(untrusted.prospect_pain_point,'');
  assert.equal(prospectVariables({...row,interest_signal_verified:'yes'},settings,'C-001').interest_signal,'');
});

test('missing data stays blank and dangerous arbitrary row values do not become instructions or private facts',()=>{
  const empty=prospectVariables({}, {}, 'C-001');
  assert.equal(empty.prospect_id,'C-001');assert.equal(empty.prospect_name,'');assert.equal(empty.assistant_name,undefined);
  assert.equal(empty.prospect_renewal_month,'');assert.equal(empty.support_phone,undefined);
  assert.equal(prospectVariables({}, {support_phone:'+15125550199',support_phone_verified:false}, 'C-001').support_phone,'');
  assert.equal(prospectVariables({assistant_name:'Forged Person'}, {}, 'C-001').assistant_name,undefined);
  assert.equal(empty.interest_signal_verified,'false');
  const rejected=prospectVariables({...row,prospect_name:'{{system}}',prospect_pain_point:'card 4111 1111 1111 1111',prospect_current_solution:'name@example.test',interest_signal:'x'.repeat(161)},settings,'C-001');
  assert.equal(rejected.prospect_name,'');assert.equal(rejected.prospect_pain_point,'');
  assert.equal(rejected.prospect_current_solution,'');assert.equal(rejected.interest_signal,'');
  assert.throws(()=>prospectVariables(row,settings,'C-OTHER'),/does not match/);
});

test('Retell request retains attribution and existing telephony settings while binding export variables',()=>{
  const request=buildRequest({phone:'+15125550101',contact_id:'C-001',script_id:'script_fixture',purpose:'discovery-call',correlation_id:'fixture',prospect:row},settings);
  assert.equal(request.retell_llm_dynamic_variables.prospect_name,'Morgan Example');
  assert.equal(request.metadata.contact_id,'C-001');assert.equal(request.metadata.script_id,'script_fixture');
  assert.equal(request.from_number,settings.from_number);assert.equal(request.override_agent_id,settings.agent_id);
  assert.equal(request.override_agent_version,0);assert.equal(request.honor_internal_dnc,true);
});

test('optional prospect context drops credential disclosures even from a verified export',()=>{
  const disclosures=['password is synthetic-secret','Passcode: 0426','OTP 123456','one-time code 123456',
    'one time code 123456','CVV: 123','CVC2: 123','card number ends 4242','security code 123','PIN is 0426'];
  for (const disclosure of disclosures) {
    const vars=prospectVariables({...row,prospect_timeline:disclosure,prospect_current_solution:disclosure,
      prospect_pain_point:disclosure,interest_signal:disclosure},settings,'C-001');
    assert.equal(vars.prospect_timeline,'');assert.equal(vars.prospect_current_solution,'');
    assert.equal(vars.prospect_pain_point,'');assert.equal(vars.interest_signal,'');
    assert.equal(vars.interest_signal_verified,'false');
    assert.ok(!JSON.stringify(vars).includes(disclosure));
  }
  assert.equal(prospectVariables({...row,prospect_current_solution:'Shopping for courses'},settings,'C-001').prospect_current_solution,'Shopping for courses');
});

test('existing owner CSV dispatch carries optional prospect columns to a stub adapter without any vendor requests',async()=>{
  const project=makeProject('prospect-columns',{mutate:c=>{
    // Preserve the existing prepared batch rather than inventing another source.
    const key=Object.keys(c.files).find(name=>name.startsWith('voice/batches/')&&name.endsWith('.csv'));
    c.files[key]=c.files[key].trimEnd().split('\n').map((line,index)=>line+(index===0?',prospect_name,prospect_source_id,prospect_renewal_month,prospect_renewal_year,prospect_renewal_verified':',Morgan Example,approved_export,12,2026,true')).join('\n')+'\n';
  }});
  const calls=[];
  const result=await dispatch({paths:project.paths,root:project.root,env:ownerEnv(project.state),live:true,clock:()=>NOW,log:()=>{},confirm:async()=>true,
    loadAdapter:async()=>({KEY_ENV:'RETELL_DIAL_KEY',dial:async input=>{calls.push(input);return {call_id:'synthetic_stub'};}})});
  assert.deepEqual(result.refused,[]);assert.equal(calls.length,3);
  assert.equal(calls[0].prospect.prospect_name,'Morgan Example');
  assert.equal(calls[0].prospect.contact_id,calls[0].contact_id);
});
