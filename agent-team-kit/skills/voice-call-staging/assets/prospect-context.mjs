/**
 * Map an approved prospect-database export row to Retell's string variables.
 * This is the existing CSV dispatch boundary, not a new database connector.
 * Source attestations come from the prepared export; trusted source IDs and
 * assistant/support identity come from the owner's pinned Retell configuration.
 */
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const PHONE = /^\+[1-9]\d{7,14}$/;
const CREDENTIALS = /\b(?:passwords?|passcodes?|otps?|one[\s\u2010-\u2015_-]*time[\s\u2010-\u2015_-]*(?:codes?|passwords?)|cvv2?|cvc2?|card[\s_-]*numbers?|security[\s_-]*codes?|pins?)\b/i;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const trueValue = value => value === true || value === 'true';
const identifier = value => typeof value === 'string' && ID.test(value) ? value : '';

function text(value, max) {
  if (typeof value !== 'string') return '';
  const clean = value.trim();
  if (!clean || clean.length > max || /[\u0000-\u001f\u007f{}<>@]|https?:\/\/|www\./i.test(clean) ||
      /(?:\d[ -]?){13,19}/.test(clean) || CREDENTIALS.test(clean)) return '';
  return clean;
}
function name(value) {
  const clean = text(value, 80);
  return /^[\p{L}\p{M} .'-]+$/u.test(clean) ? clean : '';
}
function month(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value >= 1 && value <= 12 ? MONTHS[value-1] : '';
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (/^(?:0?[1-9]|1[0-2])$/.test(raw)) return MONTHS[Number(raw)-1];
  return MONTHS.find(item => item.toLowerCase() === raw.toLowerCase()) ?? '';
}

export function prospectVariables(record = {}, settings = {}, contactId) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) record = {};
  if (record.contact_id != null && contactId != null && record.contact_id !== contactId) throw new Error('Prospect record does not match the dispatched contact');
  const prospectId = identifier(contactId ?? record.contact_id);
  const sourceId = identifier(record.prospect_source_id);
  const approvedSources = settings.prospect_context?.approved_source_ids;
  const approvedSource = sourceId && Array.isArray(approvedSources) && approvedSources.includes(sourceId);
  const renewalMonth = month(record.prospect_renewal_month);
  const renewalYear = /^(?:20|21)\d{2}$/.test(String(record.prospect_renewal_year ?? '')) ? String(record.prospect_renewal_year) : '';
  const renewalVerified = Boolean(approvedSource && trueValue(record.prospect_renewal_verified) && renewalMonth && renewalYear);
  const license = text(record.prospect_license_type, 40);
  const licenseType = ['P&C','Life & Health','Adjuster','other','unknown'].includes(license) ? license : '';
  const interest = approvedSource && trueValue(record.interest_signal_verified ?? record.prospect_interest_signal_verified)
    ? text(record.interest_signal ?? record.prospect_interest_signal, 160) : '';
  const assistantName = name(settings.assistant_name);
  const hasSupportSetting = Object.hasOwn(settings,'support_phone') || Object.hasOwn(settings,'support_phone_verified');
  return {
    prospect_id: prospectId,
    prospect_source_id: sourceId,
    prospect_name: name(record.prospect_name),
    prospect_license_type: licenseType,
    // Do not leak unverified dates into language-model context at all.
    prospect_renewal_month: renewalVerified ? renewalMonth : '',
    prospect_renewal_year: renewalVerified ? renewalYear : '',
    prospect_renewal_verified: String(renewalVerified),
    // Omit absent identity configuration so the target flow's trusted defaults
    // survive. Lead rows must never impersonate or rename the bound assistant.
    ...(assistantName ? {assistant_name:assistantName} : {}),
    ...(hasSupportSetting ? {support_phone:trueValue(settings.support_phone_verified) && PHONE.test(settings.support_phone ?? '') ? settings.support_phone : ''} : {}),
    prospect_timeline: approvedSource ? text(record.prospect_timeline, 160) : '',
    prospect_current_solution: approvedSource ? text(record.prospect_current_solution, 160) : '',
    prospect_pain_point: approvedSource ? text(record.prospect_pain_point, 160) : '',
    // Preserve the existing Stebo input name; it is historical context only.
    interest_signal: interest,
    interest_signal_verified: String(Boolean(interest)),
  };
}
