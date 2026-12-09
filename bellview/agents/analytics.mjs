const allowedEvidence = new Set([
  "calls", "live", "unknownLive", "verifiedSales", "paidConversations", "liveContactRate",
  "liveConversion", "overallConversion", "grossCents", "refundCents", "stripeFeeCents", "retellCostMicros",
  "directSubtotalMicros", "callingCostPerOrderMicros", "revenuePerCallCents",
]);

export async function interpretReport({ report, approvedAnalyticsRules, request }) {
  if (typeof approvedAnalyticsRules !== "string" || !approvedAnalyticsRules.trim() || typeof request !== "function") {
    throw new Error("Approved analytics rules and model transport are required");
  }
  const observed = Object.fromEntries(Object.entries(report.executive).filter(([name, value]) =>
    allowedEvidence.has(name) && typeof value === "number" && Number.isFinite(value)));
  const recommendations = await request({
    role: "analytics",
    system: [
      "Use the approved analytics rules below. The supplied figures are already computed. Do not compute or invent new numbers.",
      "Return up to three hypotheses with alternative explanations, action, evidence metric names, test plan and success metric. Report data gaps. Never authorize a production change.",
      approvedAnalyticsRules,
    ].join("\n\n"),
    input: { source: report.source, status: report.status, from: report.from, to: report.to, observed,
      verifiedPayments: report.verifiedPayments, unattributedSales: report.unattributedSales,
      failedPayments: report.failedPayments, quality: report.quality, anomalies: report.anomalies },
  });
  if (!Array.isArray(recommendations) || recommendations.length > 3) throw new Error("Invalid analytics recommendations");
  return recommendations.map(item => {
    const { hypothesis, alternatives, action, evidence, testPlan, successMetric } = item;
    if (![hypothesis, alternatives, action, testPlan].every(value => typeof value === "string" && value.trim()) ||
        !Array.isArray(evidence) || !evidence.length || evidence.some(key => !Object.hasOwn(observed, key)) ||
        !allowedEvidence.has(successMetric)) throw new Error("Analytics recommendations require measured evidence");
    return { hypothesis, alternatives, action, evidence, testPlan, successMetric, approvalRequired: true };
  });
}
