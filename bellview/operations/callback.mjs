// Minimal callback evidence within the existing reviewed-call record. This does
// not create a booking, send outreach, or retain the original call transcript.
const ROLES = new Set(['prospect','receptionist','ce_coordinator','unknown']);
const PHONE = /^\+[1-9]\d{7,14}$/;
const CREDENTIALS = /\b(?:passwords?|passcodes?|otps?|one[\s\u2010-\u2015_-]*time[\s\u2010-\u2015_-]*(?:codes?|passwords?)|cvv2?|cvc2?|card[\s_-]*numbers?|security[\s_-]*codes?|pins?)\b/i;
const EMPTY = /^(?:unknown|none|null|n\/a|not requested)$/i;
const ZONES = /^(?:central|eastern|mountain|pacific)(?: time)?$|^(?:CST|CDT|CT|EST|EDT|ET|MST|MDT|MT|PST|PDT|PT|UTC|GMT)$/i;
export const contactRole = value => ROLES.has(value) ? value : 'unknown';

function internationalPhone(value) {
  if (typeof value !== 'string' || !/^\+[\d ()-]+$/.test(value.trim())) return null;
  const normalized=value.trim().replace(/[ ()-]/g,'');
  return PHONE.test(normalized)?normalized:null;
}

export function boundedCallText(value, max = 160) {
  if (typeof value !== 'string') return null;
  const clean=value.trim();
  if (!clean || EMPTY.test(clean)) return null;
  if (clean.length > max || /[\u0000-\u001f\u007f{}<>@]|https?:\/\/|www\./i.test(clean) || /(?:\d[ -]?){13,19}/.test(clean) || CREDENTIALS.test(clean)) return null;
  return clean;
}
function timezone(value) {
  const clean=boundedCallText(value,64);
  if (!clean) return null;
  if (ZONES.test(clean)) return clean;
  try { new Intl.DateTimeFormat('en-US',{timeZone:clean}); return clean; }
  catch { return null; }
}
const empty=value=>value==null||value===''||(typeof value==='string'&&EMPTY.test(value.trim()));

export function normalizeCallback(input, disposition) {
  if (input == null) return null;
  if (!input || typeof input!=='object' || Array.isArray(input) || input.requested!==true) throw new Error('Invalid callback request');
  if (input.status!=null && !['requested_unbooked','suppressed_dnc'].includes(input.status)) throw new Error('Unverified callback booking status');
  const time=boundedCallText(input.time);
  const zone=timezone(input.timezone);
  const directLine=internationalPhone(input.directLine);
  if ((!empty(input.time)&&!time)||(!empty(input.timezone)&&!zone)||(!empty(input.directLine)&&!directLine)) throw new Error('Invalid callback details');
  if (input.contactRole!=null&&!ROLES.has(input.contactRole)) throw new Error('Invalid callback contact role');
  return {requested:true,status:disposition==='DNC'?'suppressed_dnc':'requested_unbooked',
    time,timezone:zone,directLine,contactRole:contactRole(input.contactRole),bookingConfirmed:false,
    ...(input.reviewRequired===true?{reviewRequired:true}:{})};
}

export function callbackFromRetell(call, disposition) {
  const vars=call.collected_dynamic_variables??{};
  const analysis=call.call_analysis?.custom_analysis_data??{};
  const requested=vars.bv_callback_requested===true||vars.bv_callback_requested==='true'||disposition==='FOLLOW_UP';
  if (!requested) return null;
  const rawTime=vars.bv_callback_time || analysis.callback_request;
  const rawZone=vars.bv_callback_timezone;
  const rawLine=vars.bv_callback_direct_line;
  const time=boundedCallText(rawTime), zone=timezone(rawZone);
  const directLine=internationalPhone(rawLine);
  const invalid=(!empty(rawTime)&&!time)||(!empty(rawZone)&&!zone)||(!empty(rawLine)&&!directLine);
  return normalizeCallback({requested:true,time,timezone:zone,directLine,contactRole:contactRole(vars.bv_contact_role),
    ...(invalid?{reviewRequired:true}:{})},disposition);
}
