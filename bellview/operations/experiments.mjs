import { randomInt } from "node:crypto";
import { checkBatch, floorProblems, provenanceReport } from "../../agent-team-kit/skills/voice-call-staging/scripts/check-call-batch.mjs";
import { requireId } from "./ingest.mjs";
import { transaction } from "./store.mjs";

function rotation(closers, scripts) {
  return Array.from({length: 3}, (_, block) => closers.map((closer, index) => ({
    closer, script: scripts[(index + block) % 3],
  }))).flat();
}

export function assignProspect(db, experiment, row, stratum, eligibility, choose = randomInt) {
  if (db.prepare("SELECT value FROM settings WHERE name = 'source'").get().value !== "synthetic") {
    throw new Error("Bellview experiment assignment is available for synthetic rehearsals pending approved rules and dispatch routing");
  }
  const id = requireId(experiment.id, "experiment ID");
  const prospect = requireId(row.contact_id, "prospect ID");
  requireId(stratum, "experiment stratum");
  const closers = experiment.closers.map(closer => requireId(closer, "closer ID"));
  const scripts = experiment.scripts.map(script => requireId(script, "script version"));
  if (closers.length !== 3 || scripts.length !== 3 || new Set(closers).size !== 3 || new Set(scripts).size !== 3) {
    throw new Error("A/B/C needs three distinct closers and script versions");
  }
  const rotationKey = JSON.stringify([closers, scripts]);
  const get = db.prepare("SELECT payload FROM assignments WHERE experiment=? AND prospect=?");
  return transaction(db, () => {
    const scope = db.prepare("SELECT payload FROM assignments WHERE experiment=? LIMIT 1").get(id);
    if (scope && JSON.parse(scope.payload).rotationKey !== rotationKey) throw new Error("Experiment rotations are immutable per version");
    const existing = get.get(id, prospect);
    const assignment = existing && JSON.parse(existing.payload);
    const choices = assignment ? [assignment.script] : scripts;
    const { config, dncSynced } = eligibility;
    if (row.call_type !== "marketing" || !config.written_consent_required_for?.includes("marketing") ||
        !config.allowed_purposes?.includes(row.purpose) || row.purpose !== "ce-sales" ||
        !(dncSynced instanceof Date) || !Number.isFinite(dncSynced.getTime()) ||
        floorProblems(config).length || provenanceReport(config).some(value => !value.confirmed) ||
        choices.some(script => !checkBatch({ ...eligibility, batch: [{ ...row, script_id: script }] })[0]?.pass)) {
      throw new Error("Prospect is not eligible for an experiment assignment");
    }
    if (assignment) return assignment;
    const used = db.prepare("SELECT slot FROM assignments WHERE experiment=? AND stratum=? ORDER BY slot").all(id, stratum);
    const pairs = rotation(closers, scripts);
    const cycle = Math.floor(used.length / pairs.length);
    const occupied = new Set(used.map(entry => entry.slot));
    const open = pairs.flatMap((pair, index) => {
      const slot = cycle * pairs.length + index;
      return occupied.has(slot) ? [] : [{ ...pair, slot }];
    });
    const result = { ...open[choose(open.length)], experiment: id, prospect, stratum, rotationKey };
    db.prepare("INSERT INTO assignments VALUES (?, ?, ?, ?, ?)").run(id, prospect, stratum, result.slot, JSON.stringify(result));
    return result;
  });
}

function wilson(successes, n, z) {
  if (!n) return null;
  const rate = successes / n;
  const center = rate + z ** 2 / (2 * n);
  const margin = z * Math.sqrt(rate * (1 - rate) / n + z ** 2 / (4 * n ** 2));
  return [Math.max(0, (center - margin) / (1 + z ** 2 / n)), Math.min(1, (center + margin) / (1 + z ** 2 / n))];
}

// Intent-to-treat: one finalized record per assigned prospect. Follow-up
// attempt metrics belong in operational reporting, not this sample.
export function summarizeExperiment(db, experiment, outcomes, minPerArm) {
  if (new Set(experiment.scripts).size !== 3 || experiment.scripts.length !== 3) throw new Error("Three script versions required");
  if (!Number.isSafeInteger(minPerArm) || minPerArm < 1) throw new Error("A positive minimum sample size is required");
  const assignments = db.prepare("SELECT payload FROM assignments WHERE experiment=?").all(experiment.id)
    .map(row => JSON.parse(row.payload));
  const byProspect = new Map();
  for (const outcome of outcomes) {
    if (byProspect.has(outcome.prospect) || !assignments.some(row => row.prospect === outcome.prospect) ||
        (typeof outcome.verifiedSale !== "boolean" || typeof outcome.liveContact !== "boolean")) throw new Error("Invalid or duplicate experiment outcome");
    byProspect.set(outcome.prospect, outcome);
  }
  const arms = experiment.scripts.map(script => {
    const rows = assignments.filter(row => row.script === script);
    const observed = rows.filter(row => byProspect.has(row.prospect));
    const live = observed.filter(row => byProspect.get(row.prospect).liveContact);
    const sales = live.filter(row => byProspect.get(row.prospect).verifiedSale).length;
    const allSales = observed.filter(row => byProspect.get(row.prospect).verifiedSale).length;
    return { script, assigned: rows.length, observed: observed.length, live: live.length, sales,
      liveConversion: live.length ? sales / live.length : null,
      observedIttConversion: observed.length ? allSales / observed.length : null,
      descriptiveInterval95: wilson(sales, live.length, 1.959964) };
  });
  const complete = arms.every(arm => arm.live >= Math.max(100, minPerArm) && arm.assigned === arm.observed);
  return { arms, status: complete ? "statistical_review_required" : "insufficient_data", candidateForReview: null };
}
