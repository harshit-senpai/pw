"use client";

import { formatMonth, shortMonth } from "@/lib/format";
import { Card } from "../ui";
import { useWorkspace } from "../WorkspaceProvider";

export function CoverageChart() {
  const { coverage } = useWorkspace();
  const max = Math.max(1, ...coverage.months.map((m) => m.count));
  const thin = coverage.months.filter((m) => m.thin);
  return (
    <Card className="mt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">How much evidence each month has</h3>
        <p className="text-sm text-muted">
          {coverage.total} items{coverage.undated ? ` · ${coverage.undated} undated` : ""}
        </p>
      </div>
      <figure className="mt-4">
        <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Bar chart of evidence items per month; see the table below for values">
          {coverage.months.map((m) => (
            <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] tabular-nums text-muted">{m.count}</span>
              <div
                className={`w-full rounded-t-md ${m.thin ? "border border-dashed border-warn-line bg-warn-soft" : "bg-accent"}`}
                style={{ height: `${Math.max(4, (m.count / max) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5">
          {coverage.months.map((m) => (
            <span key={m.month} className="flex-1 text-center text-[11px] text-muted">
              {shortMonth(m.month)}
            </span>
          ))}
        </div>
        <figcaption className="mt-3 text-sm text-muted">
          {thin.length === 0
            ? "Every month has at least a few items."
            : `Thin months (dashed): ${thin.map((m) => formatMonth(m.month, true)).join(", ")}. Conclusions about these months will be marked as tentative.`}
        </figcaption>
        <table className="sr-only">
          <caption>Evidence items per month</caption>
          <thead>
            <tr>
              <th>Month</th>
              <th>Items</th>
            </tr>
          </thead>
          <tbody>
            {coverage.months.map((m) => (
              <tr key={m.month}>
                <td>{formatMonth(m.month, true)}</td>
                <td>{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    </Card>
  );
}
