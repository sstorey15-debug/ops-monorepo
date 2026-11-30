import { useEffect, useState } from "react";
import type { BellviewReport } from "../../types.ts";
import { ErrorState, LoadingState } from "../StatePanels.tsx";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Chicago" });
const money = (value: number | null, divisor: number) => value === null ? "Unavailable" : currency.format(value / divisor);
const conversion = (value: number | null) => value === null ? "Unavailable" : percent.format(value);

function PerformanceTable({ title, rows }: { title: string; rows: BellviewReport["closers"] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <caption className="px-4 py-3 text-left font-semibold text-slate-900">{title}</caption>
        <thead className="bg-slate-100 text-slate-700">
          <tr>{["Version or agent", "Calls", "Live", "Sales", "Conversion", "Contribution"].map(label => (
            <th className="whitespace-nowrap px-4 py-2" scope="col" key={label}>{label}</th>
          ))}</tr>
        </thead>
        <tbody>{rows.map(row => (
          <tr className="border-t border-slate-200 tabular-nums" key={row.id}>
            <th className="px-4 py-2" scope="row">{row.id}</th>
            <td className="px-4 py-2">{row.calls}</td>
            <td className="px-4 py-2">{row.live}</td>
            <td className="px-4 py-2">{row.verifiedSales}</td>
            <td className="px-4 py-2">{conversion(row.liveConversion)}</td>
            <td className="px-4 py-2">{money(row.contributionMicros, 1_000_000)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function BellviewView() {
  const [report, setReport] = useState<BellviewReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const result = await fetch("/api/bellview/report", { signal: controller.signal });
        if (!result.ok) throw new Error("The sales report could not be read.");
        const data: BellviewReport = await result.json();
        if (!controller.signal.aborted) setReport(data);
      } catch {
        if (!controller.signal.aborted) setError("The sales report could not be read.");
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  if (error) return <ErrorState title="Sales performance unavailable" message={error} onRetry={() => {
    setError(null);
    setAttempt(value => value + 1);
  }} />;
  if (!report) return <LoadingState rows={4} label="Loading sales performance" />;
  const { executive } = report;
  const summary = [
    ["Call attempts", executive.calls],
    ["Live insurance agent conversations", executive.live],
    ["Verified attributable sales", executive.verifiedSales],
    ["Live-agent conversion", conversion(executive.liveConversion)],
    ["Attributed collections after refunds and known tax", money(executive.revenueCents, 100)],
    ["Contribution profit", money(executive.contributionMicros, 1_000_000)],
    ["Subtotal after known direct costs", money(executive.directSubtotalMicros, 1_000_000)],
    ["Customer acquisition cost", money(executive.acquisitionCostMicros, 1_000_000)],
    ["Refunds on attributed sales", money(executive.refundCents, 100)],
    ["Stripe fees on attributed sales", money(executive.stripeFeeCents, 100)],
    ["Retell calling costs", money(executive.retellCostMicros, 1_000_000)],
  ];
  return (
    <section aria-labelledby="bellview-heading" className="space-y-6">
      <header>
        <h2 id="bellview-heading" className="text-xl font-semibold tracking-tight text-slate-900">Sales Performance</h2>
        <p className="mt-1 text-sm text-slate-600">
          {report.source === "synthetic" ? "Synthetic data" : "Operational records"} · {date.format(report.from)}–{date.format(report.to - 1)} Central
        </p>
      </header>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {summary.map(([label, value]) => (
          <div className="rounded-lg border border-slate-200 bg-white p-4" key={label}>
            <dt className="text-xs font-medium text-slate-600">{label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-slate-600">
        {report.verifiedPayments} verified payments · {report.unattributedSales} unattributed · {report.failedPayments} failed.
        {executive.unknownLive > 0 && ` ${executive.unknownLive} calls lack a live-contact classification.`}
      </p>
      <section aria-labelledby="bellview-quality" className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 id="bellview-quality" className="font-semibold text-slate-900">Quality assurance</h3>
        <dl className="mt-2 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
          {([
            ["Reviewed calls", report.quality.reviewed],
            ["Need review", report.quality.reviewRequired],
            ["Critical failures", report.quality.criticalFailures],
            ["Major failures", report.quality.majorFailures],
            ["Evaluator disagreements", report.quality.disagreementCalls],
          ] as const).map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-600">{label}</dt>
              <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      {report.closers.length > 0 && <PerformanceTable title="Closer performance" rows={report.closers} />}
      {report.scripts.length > 0 && <PerformanceTable title="Script performance" rows={report.scripts} />}
    </section>
  );
}
