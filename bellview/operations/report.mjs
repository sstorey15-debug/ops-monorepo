import { readRecords, transaction } from "./store.mjs";
import { qaReport } from "./qa-report.mjs";

const ratio = (numerator, denominator) => denominator > 0 && numerator !== null ? numerator / denominator : null;
function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return Object.fromEntries(counts);
}
const sumComplete = (rows, get) => rows.some(row => get(row) === null) ? null : rows.reduce((sum, row) => sum + get(row), 0);

function reconcile(calls, charges, maxAttributionMs) {
  const byCall = new Map(calls.map(call => [call.id, call]));
  const candidates = charges.filter(charge => {
    const call = byCall.get(charge.callId);
    return call?.live === true && charge.occurredAt >= call.startedAt &&
      charge.occurredAt <= call.endedAt + maxAttributionMs;
  });
  const matches = new Map();
  const counts = countBy(candidates.map(charge => charge.attributionReference));
  for (const charge of candidates) {
    if (counts[charge.attributionReference] === 1) {
      if (!matches.has(charge.callId)) matches.set(charge.callId, []);
      matches.get(charge.callId).push(charge);
    }
  }
  return matches;
}

function summarize(calls, matches) {
  const live = calls.filter(call => call.live === true).length;
  const unknownLive = calls.filter(call => call.live === null).length;
  const sales = calls.flatMap(call => matches.get(call.id) ?? []);
  const paidConversations = calls.filter(call => matches.has(call.id)).length;
  const grossCents = sumComplete(sales, sale => sale.capturedCents);
  const taxCents = sumComplete(sales, sale => sale.taxCents);
  const refundCents = sumComplete(sales, sale => sale.refundedCents);
  const stripeFeeCents = sumComplete(sales, sale => sale.feeCents);
  const retellCostMicros = sumComplete(calls, call => call.costMicros);
  const operatingCostMicros = stripeFeeCents === null || retellCostMicros === null ? null : stripeFeeCents * 10_000 + retellCostMicros;
  // Refunded tax breakdown is unavailable in charge snapshots. Only report
  // contribution when tax treatment is known and no mixed tax/refund exists.
  const revenueCents = taxCents === null || (taxCents > 0 && refundCents > 0) ? null : grossCents - taxCents - refundCents;
  const objections = [...new Set(calls.flatMap(call => call.objections))].map(code => {
    const related = calls.filter(call => call.live === true && call.objections.includes(code));
    const converted = related.filter(call => matches.has(call.id)).length;
    return { code, frequency: calls.filter(call => call.objections.includes(code)).length, live: related.length,
      sales: converted, liveConversion: ratio(converted, related.length) };
  });
  return {
    calls: calls.length, live, unknownLive, verifiedSales: sales.length, paidConversations,
    liveContactRate: unknownLive > 0 ? null : ratio(live, calls.length),
    liveConversion: unknownLive > 0 ? null : ratio(paidConversations, live),
    overallConversion: ratio(paidConversations, calls.length),
    grossCents, revenueCents, refundCents, stripeFeeCents, retellCostMicros,
    retainedSalesBeforeDisputes: sales.filter(sale => sale.refundedCents < sale.capturedCents).length,
    inCallPaidConversations: calls.filter(call => matches.get(call.id)?.some(sale => sale.occurredAt <= call.endedAt)).length,
    discountCents: sumComplete(sales, sale => sale.discountCents),
    // Full contribution and CAC need expense coverage, an accounting policy,
    // and reliable first-purchase identity. The pilot exposes the known subtotal.
    directSubtotalMicros: operatingCostMicros === null || revenueCents === null ? null : revenueCents * 10_000 - operatingCostMicros,
    contributionMicros: null,
    acquisitionCostMicros: null,
    callingCostPerOrderMicros: ratio(retellCostMicros, sales.length),
    costPerLiveMicros: unknownLive > 0 ? null : ratio(retellCostMicros, live),
    revenuePerCallCents: ratio(revenueCents, calls.length),
    dispositions: countBy(calls.map(call => matches.has(call.id) && call.disposition !== "DNC" ? "SALE" : call.disposition)), objections,
  };
}

export function calculateReport(calls, charges, { source, from, to, asOf, attributionGraceMs = 0, evaluations = [] }) {
  if (!["synthetic", "actual"].includes(source) || ![from, to, asOf, attributionGraceMs].every(Number.isSafeInteger) ||
      from < 0 || from >= to || to > asOf || attributionGraceMs < 0) throw new Error("Invalid reporting period");
  const confirmed = charges.filter(charge => charge.status === "captured" && charge.occurredAt <= asOf);
  const matches = reconcile(calls, confirmed, attributionGraceMs);
  const periodCalls = calls.filter(call => call.startedAt >= from && call.startedAt < to);
  const attributable = new Set([...matches.values()].flat().map(sale => sale.id));
  const periodCharges = charges.filter(charge => charge.occurredAt >= from && charge.occurredAt < to);
  const group = (key) => [...new Set(periodCalls.map(call => call[key]))].sort().map(value => ({
    id: value, ...summarize(periodCalls.filter(call => call[key] === value), matches),
  }));
  const executive = summarize(periodCalls, matches);
  const paymentDateSales = periodCharges.filter(charge => charge.status === "captured");
  const companyStripe = {
    grossCents: sumComplete(paymentDateSales, sale => sale.capturedCents),
    refundsToDateCents: sumComplete(paymentDateSales, sale => sale.refundedCents),
    unattributedGrossCents: sumComplete(paymentDateSales.filter(sale => !attributable.has(sale.id)), sale => sale.capturedCents),
  };
  const anomalies = [];
  if (executive.unknownLive) anomalies.push("Some conversations lack an approved live-contact classification.");
  if (executive.retellCostMicros === null || executive.stripeFeeCents === null) anomalies.push("Some vendor costs are missing.");
  const unattributedSales = periodCharges.filter(charge => charge.status === "captured" && !attributable.has(charge.id)).length;
  if (unattributedSales) anomalies.push("Some verified payments have no unique call attribution.");
  return {
    source, from, to, asOf, status: "PRELIMINARY", executive, companyStripe, closers: group("agentId"), scripts: group("scriptVersion"),
    verifiedPayments: periodCharges.filter(charge => charge.status === "captured").length,
    failedPayments: periodCharges.filter(charge => charge.status === "failed").length,
    unattributedSales, anomalies, quality: qaReport(periodCalls, evaluations, matches, asOf),
  };
}

export function reportFromStore(db, period) {
  return transaction(db, () => {
    const source = db.prepare("SELECT value FROM settings WHERE name = 'source'").get().value;
    const latest = db.prepare("SELECT MAX(observed) AS observed FROM record_revisions WHERE observed <= ?").get(period.asOf).observed;
    if (source === "actual" && latest === null) throw new Error("No actual source observations are available for this report");
    const evaluations = db.prepare("SELECT payload FROM evaluations").all().map(row => JSON.parse(row.payload));
    const report = calculateReport(readRecords(db, "call", period.asOf), readRecords(db, "charge", period.asOf), {
      ...period, source, evaluations,
    });
    return { ...report, sourceObservedAt: latest };
  });
}
