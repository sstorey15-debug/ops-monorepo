import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";
import type { BellviewReport, BellviewTotals } from "../../../src/types.ts";

const metrics = [
  "calls", "live", "unknownLive", "verifiedSales", "liveConversion", "grossCents",
  "revenueCents", "refundCents", "stripeFeeCents", "retellCostMicros", "contributionMicros", "directSubtotalMicros", "acquisitionCostMicros",
] as const;

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || !value || Array.isArray(value)) throw new Error("Invalid sales report");
  return value as Record<string, unknown>;
}

function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid sales report figure");
  return value;
}

function count(value: unknown): number {
  const n = number(value);
  if (n < 0 || !Number.isSafeInteger(n)) throw new Error("Invalid sales report count");
  return n;
}

function totals(value: unknown): BellviewTotals {
  const row = object(value);
  const selected = Object.fromEntries(metrics.map(key => [key, row[key] === null ? null : number(row[key])]));
  for (const key of ["calls", "live", "unknownLive", "verifiedSales"]) selected[key] = count(row[key]);
  if (selected.liveConversion !== null && (selected.liveConversion < 0 || selected.liveConversion > 1)) {
    throw new Error("Invalid conversion");
  }
  return selected as BellviewTotals;
}

function groups(value: unknown): BellviewReport["closers"] {
  if (!Array.isArray(value)) throw new Error("Invalid sales groups");
  return value.map(group => {
    const row = object(group);
    if (typeof row.id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(row.id)) throw new Error("Invalid sales group");
    return { id: row.id, ...totals(row) };
  });
}

export function projectReport(value: unknown): BellviewReport {
  const report = object(value);
  if (report.source !== "actual" && report.source !== "synthetic") throw new Error("Invalid sales source");
  const from = count(report.from);
  const to = count(report.to);
  const asOf = count(report.asOf);
  if (from >= to || to > asOf || asOf > 8.64e15) throw new Error("Invalid sales dates");
  const quality = object(report.quality);
  return {
    source: report.source, from, to, asOf,
    executive: totals(report.executive), closers: groups(report.closers), scripts: groups(report.scripts),
    verifiedPayments: count(report.verifiedPayments), failedPayments: count(report.failedPayments),
    unattributedSales: count(report.unattributedSales),
    quality: {
      reviewed: count(quality.reviewed), reviewRequired: count(quality.reviewRequired),
      criticalFailures: count(quality.criticalFailures), majorFailures: count(quality.majorFailures),
      disagreementCalls: count(quality.disagreementCalls),
    },
  };
}

const sample: BellviewTotals = {
  calls: 42, live: 18, unknownLive: 0, verifiedSales: 4, liveConversion: 4 / 18,
  grossCents: 16000, revenueCents: 12000, refundCents: 4000, stripeFeeCents: 584,
  retellCostMicros: 4_200_000, contributionMicros: null, directSubtotalMicros: 109_960_000, acquisitionCostMicros: null,
};
const sampleReport: BellviewReport = {
  source: "synthetic", from: Date.parse("2026-11-23T06:00:00Z"), to: Date.parse("2026-11-30T06:00:00Z"),
  asOf: Date.parse("2026-11-30T06:00:00Z"), executive: sample, closers: [], scripts: [],
  verifiedPayments: 5, failedPayments: 1, unattributedSales: 1,
  quality: { reviewed: 12, reviewRequired: 2, criticalFailures: 1, majorFailures: 1, disagreementCalls: 3 },
};

const digest = (value: string) => createHash("sha256").update(value).digest();

export function reportReader(path?: string, password?: string) {
  if (path !== undefined && (!isAbsolute(path) || !password || password.length < 24)) {
    throw new Error("Configure an absolute sales report path and a strong dashboard password");
  }
  const expected = password ? digest(`Basic ${Buffer.from(`owner:${password}`).toString("base64")}`) : null;
  return {
    authenticated(header: string | undefined) {
      return !path || (!!expected && !!header && timingSafeEqual(digest(header), expected));
    },
    async read() {
      if (!path) return sampleReport;
      return projectReport(JSON.parse(await readFile(path, "utf8")));
    },
  };
}
