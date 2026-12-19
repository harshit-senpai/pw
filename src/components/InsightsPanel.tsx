"use client";

import { useState } from "react";
import { formatMonth } from "@/lib/format";
import type { Insight, Month } from "@/lib/schemas";
import { Button, Card, ConfidenceBadge, EmptyState, ENERGY_STYLE, EvidenceChips, SectionHeading } from "./ui";
import { useWorkspace } from "./WorkspaceProvider";

const KIND_LABEL: Record<Insight["kind"], string> = {
  pattern: "Pattern",
  turning_point: "Turning point",
  blind_spot: "Blind spot",
  highlight: "Highlight",
  drain: "Drain",
};

const FILTERS = ["all", "pattern", "turning_point", "blind_spot", "highlight", "drain"] as const;

export function InsightsPanel({
  onChallenge,
  onGoToIngest,
}: {
  onChallenge: (insight: Insight) => void;
  onGoToIngest: () => void;
}) {
  const { state, dispatch } = useWorkspace();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const analysis = state.analysis;

  if (!analysis) {
    return (
      <EmptyState
        title="No insights yet"
        body="Add your sources and run the analysis first. Every insight here will link back to the notes, events and rows it came from."
        action={<Button onClick={onGoToIngest}>Bring your year</Button>}
      />
    );
  }

  const shown = analysis.insights.filter((i) => filter === "all" || i.kind === filter);
  const active = shown.filter((i) => i.status !== "withdrawn");
  const withdrawn = shown.filter((i) => i.status === "withdrawn");

  return (
    <section aria-labelledby="insights-title">
      <SectionHeading id="insights-title" title="What your year shows" />

      <Card className="bg-[#fffaf0]">
        <p className="font-display text-2xl leading-snug">{analysis.headline}</p>
        <p className="mt-3 max-w-3xl leading-relaxed text-muted">{analysis.overview}</p>
      </Card>

      <MonthStrip months={analysis.months} />

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-2xl">Insights</h3>
        <div role="group" aria-label="Filter insights by kind" className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-full border px-3 py-1 text-sm ${filter === f ? "border-accent bg-accent text-white" : "border-line bg-card hover:border-accent"}`}
            >
              {f === "all" ? "All" : KIND_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      <ul className="mt-4 grid gap-4 md:grid-cols-2">
        {active.map((ins) => (
          <li key={ins.id}>
            <InsightCard
              insight={ins}
              onChallenge={() => onChallenge(ins)}
              onTogglePrivate={() => dispatch({ type: "toggleInsightPrivate", id: ins.id })}
            />
          </li>
        ))}
      </ul>
      {active.length === 0 && <p className="mt-4 text-muted">No insights of this kind.</p>}

      {withdrawn.length > 0 && (
        <details className="mt-6 rounded-xl border border-line bg-card px-5 py-3">
          <summary className="cursor-pointer text-sm font-medium">Withdrawn after a challenge ({withdrawn.length})</summary>
          <ul className="mt-3 space-y-3">
            {withdrawn.map((i) => (
              <li key={i.id} className="text-sm">
                <p className="font-medium line-through decoration-muted">{i.title}</p>
                <p className="text-muted">{i.evidence_note}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      {analysis.gaps.length > 0 && (
        <Card className="mt-8">
          <h3 className="font-display text-xl">What the data can&apos;t tell us</h3>
          <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-relaxed">
            {analysis.gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

function InsightCard({
  insight,
  onChallenge,
  onTogglePrivate,
}: {
  insight: Insight;
  onChallenge: () => void;
  onTogglePrivate: () => void;
}) {
  return (
    <article className={`flex h-full flex-col rounded-2xl border bg-card p-5 ${insight.private ? "border-dashed border-muted" : "border-line"}`}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold tracking-wide text-accent uppercase">{KIND_LABEL[insight.kind]}</span>
        <ConfidenceBadge level={insight.confidence} />
        {insight.status === "revised" && (
          <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-semibold text-accent">Revised by you</span>
        )}
        {insight.private && <span className="rounded-full bg-ink px-2.5 py-0.5 font-semibold text-white">Private</span>}
      </div>
      <h4 className="mt-3 font-display text-xl leading-snug">{insight.title}</h4>
      <p className="mt-2 flex-1 leading-relaxed">{insight.claim}</p>
      <p className="mt-3 text-sm text-muted">{insight.evidence_note}</p>
      {insight.dropped_citations.length > 0 && (
        <p className="mt-1 text-xs text-[#9c2f22]">
          {insight.dropped_citations.length} cited item(s) did not exist and were removed.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <EvidenceChips ids={insight.evidence_ids} title={insight.title} />
        <Button variant="ghost" onClick={onChallenge} className="ml-auto">
          Challenge
        </Button>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={insight.private} onChange={onTogglePrivate} className="size-4 accent-[var(--accent)]" />
          Private
        </label>
      </div>
    </article>
  );
}

function MonthStrip({ months }: { months: Month[] }) {
  const { showEvidence } = useWorkspace();
  if (months.length === 0) return null;
  return (
    <div className="mt-8">
      <h3 className="font-display text-2xl">Month by month</h3>
      <p className="mt-1 text-sm text-muted">Select a month to see the items behind it.</p>
      <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {months.map((m) => {
          const style = ENERGY_STYLE[m.energy];
          return (
            <li key={m.month}>
              <button
                type="button"
                onClick={() => showEvidence(m.evidence_ids, `${formatMonth(m.month, true)}: ${m.label}`)}
                className="flex h-full w-full flex-col rounded-xl border border-line p-3 text-left hover:border-accent"
                style={{ background: style.bg }}
                title={m.why}
              >
                <span className="text-xs font-semibold" style={{ color: style.fg }}>
                  <span aria-hidden="true">{style.mark}</span> {style.label}
                </span>
                <span className="mt-1 font-semibold">{formatMonth(m.month)}</span>
                <span className="mt-0.5 text-sm leading-snug">{m.label}</span>
                {m.confidence === "low" && <span className="mt-1 text-xs text-muted">Tentative</span>}
                <span className="sr-only">. {m.why}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
