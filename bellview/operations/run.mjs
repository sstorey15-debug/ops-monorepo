import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, isAbsolute, join } from "node:path";
import { importSnapshot, openStore, purgePrivateEvidence } from "./store.mjs";
import { reportFromStore } from "./report.mjs";
import { reportingPeriods } from "./periods.mjs";
import { evaluateCall } from "./qa.mjs";
import { compileCloserDrafts, createScriptDrafts, sharedSources } from "../agents/closers.mjs";
import { requireId } from "./ingest.mjs";
import { interpretReport } from "../agents/analytics.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = path => JSON.parse(readFileSync(path, "utf8"));

async function main([command, ...args]) {
  if (command === "closer-drafts" && args.length === 1) {
    const options = read(args[0]);
    const sources = Object.fromEntries([...sharedSources, "sales-script-a.md"].map(name => [
      name, readFileSync(join(root, "bellview", "knowledge", name), "utf8"),
    ]));
    let drafts;
    const scripts = Object.fromEntries(options.bindings.map(({scriptVersion}) => {
      const path = join(root, "voice", "scripts", `${requireId(scriptVersion, "script version")}.md`);
      if (existsSync(path)) return [scriptVersion, readFileSync(path, "utf8")];
      drafts ??= createScriptDrafts(options.opening);
      return [scriptVersion, drafts[scriptVersion]];
    }));
    return compileCloserDrafts({ ...options, sources, scripts });
  }
  if (command === "interpret" && args.length === 2 && isAbsolute(args[1])) {
    const { request } = await import(pathToFileURL(args[1]).href);
    const approvedAnalyticsRules = readFileSync(join(root, "bellview", "knowledge", "analytics-rules.md"), "utf8");
    return interpretReport({ report: read(args[0]), approvedAnalyticsRules, request });
  }
  const [source, path, input, option, trainingPath] = args;
  if (["import", "report", "reports", "purge", "evaluate"].includes(command) && isAbsolute(path ?? "") && input) {
    const store = openStore(path, source);
    try {
      if (command === "import" && option) return { updated: importSnapshot(store, read(input), read(option)) };
      if (command === "report") return reportFromStore(store, read(input));
      if (command === "reports") {
        const { reportingDate, asOf, timeZone, attributionGraceMs } = read(input);
        return Object.fromEntries(Object.entries(reportingPeriods(reportingDate, asOf, timeZone)).map(([name, period]) => [
          name, { ...reportFromStore(store, { ...period, attributionGraceMs }), period },
        ]));
      }
      if (command === "purge") return { reviewedCalls: purgePrivateEvidence(store, Date.parse(input)) };
      if (command === "evaluate" && isAbsolute(option ?? "") && args.length <= 5) {
        if (trainingPath !== undefined && !isAbsolute(trainingPath)) throw new Error("Use an absolute training transcript path");
        const model = await import(pathToFileURL(option).href);
        if (trainingPath === undefined) return await evaluateCall(store, input, model);

        const { createBellviewEvaluators } = await import("../agents/qa-evaluators.mjs");
        const evaluators = createBellviewEvaluators({
          request: model.request,
          scriptByVersion: model.scriptByVersion,
          adjudicate: model.adjudicate,
          originalTraining: readFileSync(trainingPath, "utf8"),
        });
        return await evaluateCall(store, input, evaluators);
      }
    } finally {
      store.close();
    }
  }
  throw new Error("Invalid operation arguments");
}

if (process.argv[2] === "--help" || !process.argv[2]) {
  console.log([
    "Bellview operations, Node 24",
    "  closer-drafts SETTINGS_JSON",
    "  import SOURCE ABSOLUTE_DB SNAPSHOT_JSON IMPORT_SETTINGS_JSON",
    "  report SOURCE ABSOLUTE_DB PERIOD_JSON",
    "  reports SOURCE ABSOLUTE_DB CALENDAR_SETTINGS_JSON",
    "  interpret REPORT_JSON ABSOLUTE_MODEL_MODULE",
    "  purge SOURCE ABSOLUTE_DB ISO_TIMESTAMP",
    "  evaluate SOURCE ABSOLUTE_DB CALL_ID ABSOLUTE_EVALUATOR_MODULE",
    "  evaluate SOURCE ABSOLUTE_DB CALL_ID ABSOLUTE_MODEL_MODULE ABSOLUTE_TRAINING_TRANSCRIPT",
  ].join("\n"));
} else {
  try {
    const result = await main(process.argv.slice(2));
    // Keep transcripts and QA evidence out of stdout and support logs.
    const publicResult = process.argv[2] === "evaluate" ? { status: result.status } : result;
    console.log(JSON.stringify(publicResult, null, 2));
  } catch {
    process.exitCode = 1;
    console.error("Bellview operation failed. Check command arguments, input schema, and operational file permissions.");
  }
}
