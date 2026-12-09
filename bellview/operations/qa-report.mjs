import { pilotRubric } from "./qa.mjs";

function correlation(rows) {
  if (rows.length < 3) return null;
  const scores = rows.map(row => row.score);
  const sales = rows.map(row => Number(row.paid));
  const meanScore = scores.reduce((sum, score) => sum + score, 0) / rows.length;
  const meanSale = sales.reduce((sum, sale) => sum + sale, 0) / rows.length;
  let covariance = 0;
  let scoreVariation = 0;
  let saleVariation = 0;
  for (const [index, score] of scores.entries()) {
    const dx = score - meanScore;
    const dy = sales[index] - meanSale;
    covariance += dx * dy;
    scoreVariation += dx * dx;
    saleVariation += dy * dy;
  }
  const denominator = Math.sqrt(scoreVariation * saleVariation);
  return denominator ? Math.max(-1, Math.min(1, covariance / denominator)) : null;
}

export function qaReport(calls, evaluations, paidCalls, asOf) {
  const latest = new Map();
  const callById = new Map(calls.map(call => [call.id, call]));
  for (const evaluation of evaluations) {
    const call = callById.get(evaluation.callId);
    const time = Date.parse(evaluation.evaluatedAt);
    if (!call || !Number.isFinite(time) || time > asOf || evaluation.agentId !== call.agentId ||
        evaluation.agentVersion !== call.agentVersion || evaluation.scriptVersion !== call.scriptVersion) continue;
    const previous = latest.get(call.id);
    if (!previous || time > Date.parse(previous.evaluatedAt)) latest.set(call.id, evaluation);
  }
  const reports = [...latest.values()];
  const comparison = new Map();
  const orderedCalls = [...calls].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  for (const call of orderedCalls) {
    const review = latest.get(call.id);
    // Compare only resolved, live intended-agent opportunities with complete
    // behavior ratings. The administration score can reflect payment itself.
    if (!call.prospectId || !call.live || review?.status !== "evaluated" || review.rubricVersion !== pilotRubric.version || review.score?.criticalGate !== "CLEAR") continue;
    const samples = review.final.filter(finding => finding.category === "sales" && finding.criterion !== "administration");
    if (samples.length !== 6 || samples.some(finding => finding.grade !== "scored")) continue;
    const cohort = `${review.rubricVersion}:${call.scriptVersion}`;
    const group = comparison.get(cohort) ?? new Map();
    if (!group.has(call.prospectId)) {
      const weight = samples.reduce((sum, finding) => sum + pilotRubric.weights[finding.criterion], 0);
      const score = samples.reduce((sum, finding) => sum + finding.rating * pilotRubric.weights[finding.criterion], 0);
      group.set(call.prospectId, {
        score: 100 * score / (4 * weight),
        paid: paidCalls.has(call.id),
      });
    }
    comparison.set(cohort, group);
  }
  return {
    reviewed: reports.length,
    reviewRequired: reports.filter(review => review.status === "needs_review" || review.score?.reviewRequired).length,
    majorFailures: reports.filter(review => review.score?.criticalGate === "FAIL_MAJOR").length,
    criticalFailures: reports.filter(review => review.score?.criticalGate === "FAIL_CRITICAL").length,
    disagreementCalls: reports.filter(review => review.disagreements.length > 0).length,
    descriptiveComparisons: [...comparison.entries()].map(([id, group]) => ({
      id, sampleSize: group.size, correlation: correlation([...group.values()]),
    })),
  };
}
