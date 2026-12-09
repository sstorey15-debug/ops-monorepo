import { normalizeCallback, contactRole, boundedCallText } from './callback.mjs';

const identifier = /^[A-Za-z0-9_-]{1,128}$/;
const dispositions = new Set([
  "NO_ANSWER", "VOICEMAIL_LEFT", "VOICEMAIL_NOT_LEFT", "RECEPTIONIST", "WRONG_NUMBER", "INVALID_NUMBER",
  "CE_COMPLETED", "CE_PURCHASED", "NOT_DUE", "NOT_INTERESTED", "INTERESTED", "WEBSITE_DIRECTED",
  "CHECKOUT_STARTED", "FOLLOW_UP", "SALE", "DNC", "HANG_UP", "TECH_ERROR", "UNKNOWN",
]);
const reachedDispositions = new Set([
  "CE_COMPLETED", "CE_PURCHASED", "NOT_DUE", "NOT_INTERESTED", "INTERESTED", "WEBSITE_DIRECTED", "CHECKOUT_STARTED",
]);
const unreachedDispositions = new Set(["NO_ANSWER", "VOICEMAIL_LEFT", "VOICEMAIL_NOT_LEFT", "RECEPTIONIST", "WRONG_NUMBER", "INVALID_NUMBER"]);
const objectionTags = new Set([
  "PRICE", "CURRENT_PROVIDER_OTHER", "ALREADY_PURCHASED", "ALREADY_COMPLETED",
  "NO_TIME", "TRUST_OR_LEGITIMACY", "COURSE_FORMAT_OR_EXAM", "REPORTING_CONCERNS", "EMPLOYER_PROVIDES_CE",
  "NOT_DUE", "PAYMENT_OR_CHECKOUT_ISSUE", "OTHER",
]);

// Older exports may distinguish named providers. Keep those imports usable while
// recording the same provider-neutral category used by current sales guidance.
export function normalizeObjectionCode(value) {
  return typeof value === "string" && /^CURRENT_PROVIDER_[A-Z][A-Z0-9_]{0,63}$/.test(value)
    ? "CURRENT_PROVIDER_OTHER" : value;
}

export function requireId(value, label) {
  if (typeof value !== "string" || !identifier.test(value)) throw new Error(`Invalid ${label}`);
  return value;
}

function integer(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Invalid ${label}`);
  return value;
}

export function timestamp(value, label) {
  integer(value, label);
  if (value > 8.64e15) throw new Error(`Invalid ${label}`);
  return value;
}

export function normalizeCall(call, review, approvedVersions) {
  const id = requireId(call.call_id, "Retell call ID");
  if (call.call_type !== "phone_call" || call.direction !== "outbound") throw new Error("Expected an outbound Retell phone call");
  const agentId = requireId(call.agent_id, "Retell agent ID");
  const agentVersion = integer(call.agent_version, "Retell agent version");
  const scriptVersion = requireId(approvedVersions[`${agentId}:${agentVersion}`], "registered script version");
  if (call.metadata?.script_id && call.metadata.script_id !== scriptVersion) throw new Error("Retell script/version mismatch");
  const startedAt = timestamp(call.start_timestamp, "Retell start timestamp");
  const endedAt = call.end_timestamp == null ? null : timestamp(call.end_timestamp, "Retell end timestamp");
  if (endedAt != null && endedAt < startedAt) throw new Error("Retell call end precedes start");
  const cost = call.call_cost?.combined_cost;
  if (cost != null && (typeof cost !== "number" || !Number.isFinite(cost) || cost < 0)) throw new Error("Invalid Retell call cost");
  const disposition = review?.disposition ?? "UNKNOWN";
  if (!dispositions.has(disposition)) throw new Error("Invalid disposition");
  const live = review?.liveInsuranceAgent ?? null;
  const role = contactRole(review?.contactRole);
  if (live !== null && typeof live !== "boolean") throw new Error("Invalid live contact flag");
  if (live === true && (endedAt === null || unreachedDispositions.has(disposition))) throw new Error("Invalid live contact evidence");
  if (live === true && ['receptionist','ce_coordinator'].includes(role)) throw new Error("Staff contact is not a live intended prospect");
  // A coordinator may request office enrollment without being the target agent.
  // Preserve that outcome while keeping the existing live-prospect denominator false.
  if (reachedDispositions.has(disposition) && live !== true && !(role==='ce_coordinator'&&live===false)) throw new Error("Missing live contact evidence");
  if (disposition === "SALE") throw new Error("Use the observed call disposition before Stripe reconciliation");
  const suppliedObjections = review?.objections ?? [];
  if (!Array.isArray(suppliedObjections)) throw new Error("Invalid objection codes");
  const objections = suppliedObjections.map(normalizeObjectionCode);
  if (objections.some(code => !objectionTags.has(code))) throw new Error("Invalid objection codes");
  const transcript = typeof call.transcript === "string" && call.transcript.trim() ? call.transcript : null;
  const callback = normalizeCallback(review?.callback, disposition);
  const dncRequestNote = disposition==='DNC'
    ? boundedCallText(review?.context?.dnc_request_note,200) ?? 'Recipient requested no further calls.' : null;
  return {
    id, agentId, agentVersion, scriptVersion, startedAt, endedAt,
    prospectId: call.metadata?.contact_id == null ? null : requireId(call.metadata.contact_id, "pseudonymous prospect ID"),
    durationMs: call.duration_ms == null ? null : integer(call.duration_ms, "Retell duration"),
    costMicros: cost == null ? null : integer(Math.round(cost * 10_000), "Retell USD cost"),
    disposition, live, objections: [...new Set(objections.map(value => requireId(value, "objection code")))],
    ...(role!=='unknown'?{contactRole:role}:{}),
    ...(callback?{callback}:{}),
    ...(dncRequestNote?{dncRequestNote}:{}),
    transcript,
  };
}

// The billing export must already be scoped to Bellview CE charge IDs. Checkout
// detail is joined by Stripe payment intent, using an expanded balance transaction.
export function normalizeCharge(charge, checkout, liveMode, checkoutReferences, approvedPaymentLinks, paidAt) {
  const id = requireId(charge.id, "Stripe charge ID");
  if (charge.object !== "charge" || charge.livemode !== liveMode || charge.currency !== "usd") throw new Error("Stripe charge scope or currency mismatch");
  if (!["succeeded", "failed", "pending"].includes(charge.status)) throw new Error("Invalid Stripe charge status");
  const paid = charge.status === "succeeded" && charge.paid === true && charge.captured === true;
  if (liveMode && (!checkout || !approvedPaymentLinks?.includes(checkout.payment_link))) {
    throw new Error("Actual Stripe capture needs approved CE product scope");
  }
  if (liveMode && paid && paidAt == null) throw new Error("Actual captures need a Stripe payment-success timestamp");
  const capturedCents = integer(charge.amount_captured, "Stripe captured amount");
  const refundedCents = integer(charge.amount_refunded, "Stripe refund total");
  if (refundedCents > capturedCents) throw new Error("Stripe refunds exceed capture");
  const balance = charge.balance_transaction;
  const feeCents = balance?.currency === "usd" ? integer(balance.fee, "Stripe fee") : null;
  if (checkout && (
    checkout.object !== "checkout.session" || checkout.mode !== "payment" ||
    !charge.payment_intent || checkout.payment_intent !== charge.payment_intent ||
    checkout.currency !== charge.currency || checkout.livemode !== liveMode ||
    (paid && (checkout.payment_status !== "paid" || checkout.amount_total !== capturedCents))
  )) throw new Error("Stripe Checkout Session does not reconcile to charge");
  const reference = checkout?.client_reference_id;
  const callId = reference && Object.hasOwn(checkoutReferences, reference)
    ? requireId(checkoutReferences[reference], "registered checkout call ID")
    : null;
  return {
    id,
    occurredAt: timestamp(paidAt ?? integer(charge.created, "Stripe creation timestamp") * 1000, "Stripe payment timestamp"),
    status: paid && capturedCents > 0 ? "captured" : charge.status === "failed" ? "failed" : "pending",
    capturedCents, refundedCents, feeCents,
    discountCents: checkout?.total_details?.amount_discount == null ? null : integer(checkout.total_details.amount_discount, "Stripe discount"),
    taxCents: checkout?.total_details?.amount_tax == null ? null : integer(checkout.total_details.amount_tax, "Stripe tax"),
    // No reporting-fee value is inferred from the checkout total.
    callId, attributionReference: callId ? requireId(reference, "registered checkout reference") : null,
  };
}
