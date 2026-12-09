import { dispositions } from './build.mjs';
import { callbackFromRetell, contactRole, boundedCallText } from '../operations/callback.mjs';
import { normalizeObjectionCode } from '../operations/ingest.mjs';
// Adapter only: reviewed output fits the existing importSnapshot review contract.
// Not a webhook or live DNC integration. Unknown evidence stays unknown.
export function reviewFromRetell(call) {
 const a=call.call_analysis?.custom_analysis_data??{};
 const terminal=call.collected_dynamic_variables?.bv_disposition;
 let disposition=terminal!=='UNKNOWN'&&dispositions.includes(terminal)?terminal:dispositions.includes(a.disposition)?a.disposition:'UNKNOWN';
 if(terminal==='DNC'||a.disposition==='DNC'||a.do_not_call===true) disposition='DNC';
 const tags=new Set(['PRICE','CURRENT_PROVIDER_OTHER','ALREADY_PURCHASED','ALREADY_COMPLETED','NO_TIME','TRUST_OR_LEGITIMACY','COURSE_FORMAT_OR_EXAM','REPORTING_CONCERNS','EMPLOYER_PROVIDES_CE','NOT_DUE','PAYMENT_OR_CHECKOUT_ISSUE','OTHER']);
 const objections=typeof a.objections==='string'?a.objections.split(',').map(s=>s.trim()).filter(Boolean).map(normalizeObjectionCode):[];
 const unrecognizedObjections=objections.some(t=>!tags.has(t));
 if(unrecognizedObjections&&disposition!=='DNC') throw new Error('Unknown Retell objection tag; review required');
 let liveInsuranceAgent=typeof a.target_agent_reached==='boolean'?a.target_agent_reached:null;
 if(['RECEPTIONIST','WRONG_NUMBER','VOICEMAIL_NOT_LEFT','INVALID_NUMBER','NO_ANSWER'].includes(disposition)) liveInsuranceAgent=false;
 const role=contactRole(call.collected_dynamic_variables?.bv_contact_role);
 if(['receptionist','ce_coordinator'].includes(role)) liveInsuranceAgent=false;
 const callback=callbackFromRetell(call,disposition);
 const context=disposition==='DNC'?{do_not_call:true,dnc_request_note:boundedCallText(a.dnc_request_note,200)??'Recipient requested no further calls.'}:{};
 if(unrecognizedObjections) context.unrecognized_objections=true;
 for(const key of ['checkout_status','callback_request','security_incident','license_type','current_ce_status','renewal_timing','current_provider','selected_bundle','sales_stage','offer_made','direct_purchase_ask','resolution_technique']) if(a[key]!==undefined) context[key]=key==='callback_request'?boundedCallText(a[key]):a[key];
 // Supplemental context accompanies the existing review contract for QA/export.
 // The existing financial importer continues to establish payment independently.
 return {disposition,liveInsuranceAgent,objections:[...new Set(objections.filter(tag=>tags.has(tag)))],internalTest:true,reviewRequired:true,context,
  ...(role!=='unknown'?{contactRole:role}:{}),...(callback?{callback}:{})};
}
