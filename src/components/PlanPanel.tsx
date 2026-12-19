"use client";

import { useId, useMemo, useState } from "react";
import { downloadText, postJson } from "@/lib/client";
import { LIMITS } from "@/lib/constants";
import { planToMarkdown } from "@/lib/markdown";
import type { PlanResponse, Preferences } from "@/lib/schemas";
import type { AnalysisState } from "@/lib/workspace";
import { Button, Card, ErrorNote, SectionHeading, TextArea, Working } from "./ui";
import { useAsyncAction } from "./useAsyncAction";
import { useActions, useWorkspace } from "./WorkspaceProvider";

const { min: MIN_HOURS, max: MAX_HOURS } = LIMITS.hoursPerWeek;

export function PlanPanel({ analysis }: { analysis: AnalysisState }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const prev = state.plan?.preferences;
  const [hours, setHours] = useState(prev?.hoursPerWeek ?? 6);
  const [priorities, setPriorities] = useState(prev?.priorities ?? "");
  const [constraints, setConstraints] = useState(prev?.constraints ?? "");
  const { busy, error, run } = useAsyncAction();
  const hoursId = useId();

  const nextYear = Number((analysis.months.at(-1)?.month ?? new Date().toISOString()).slice(0, 4)) + 1;
  const titles = useMemo(() => new Map(analysis.insights.map((i) => [i.id, i.title])), [analysis.insights]);

  const generate = () =>
    run(async (signal) => {
      const preferences: Preferences = { hoursPerWeek: hours, priorities: priorities.trim(), constraints: constraints.trim() };
      const plan = await postJson<PlanResponse>("/api/plan", { insights: analysis.insights, months: analysis.months, preferences }, signal);
      dispatch({ type: "setPlan", plan: { ...plan, preferences } });
    });

  const plan = state.plan;
  const fits = plan ? plan.total_hours <= plan.preferences.hoursPerWeek : true;

  return (
    <section aria-labelledby="plan-title">
      <SectionHeading
        id="plan-title"
        title={`A realistic ${nextYear}`}
        description="A plan built from what actually happened this year, sized to the time you really have."
      />

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void generate();
          }}
          className="grid gap-4 md:grid-cols-[10rem_1fr_1fr]"
        >
          <div>
            <label htmlFor={hoursId} className="block text-sm font-medium">
              Hours per week
            </label>
            <input
              id={hoursId}
              type="number"
              min={MIN_HOURS}
              max={MAX_HOURS}
              value={hours}
              onChange={(e) => setHours(Math.min(MAX_HOURS, Math.max(MIN_HOURS, Number(e.target.value) || MIN_HOURS)))}
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-muted">Outside your day job</p>
          </div>
          <TextArea
            label="What matters most next year?"
            value={priorities}
            onChange={(e) => setPriorities(e.target.value)}
            rows={3}
            maxLength={LIMITS.preferences}
            placeholder="e.g. keep running, grow as a lead without losing design time"
          />
          <TextArea
            label="Constraints"
            value={constraints}
            onChange={(e) => setConstraints(e.target.value)}
            rows={3}
            maxLength={LIMITS.preferences}
            placeholder="e.g. budget, a move in June, caring for a parent"
          />
          <div className="flex flex-wrap items-center gap-4 md:col-span-3">
            <Button type="submit" busy={busy}>
              {plan ? "Rebuild plan" : "Build my plan"}
            </Button>
            <Working active={busy} label="Turning your insights into a plan…" />
          </div>
        </form>
      </Card>
      <div className="mt-3">
        <ErrorNote message={error} onRetry={generate} />
      </div>

      {plan && (
        <div className="mt-6 space-y-5">
          <Card className="bg-highlight">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <p className="text-sm font-semibold tracking-wide text-accent uppercase">Theme for {nextYear}</p>
                <p className="mt-1 font-display text-3xl">{plan.theme}</p>
                <p className="mt-3 leading-relaxed text-muted">{plan.rationale}</p>
              </div>
              <Button variant="secondary" onClick={() => downloadText(`plan-${nextYear}.md`, planToMarkdown(plan, nextYear))}>
                Download Markdown
              </Button>
            </div>
          </Card>

          <ul className="grid gap-4 lg:grid-cols-2">
            {plan.goals.map((g) => (
              <li key={g.title}>
                <article className="h-full rounded-2xl border border-line bg-card p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="font-display text-xl">{g.title}</h3>
                    <span className="shrink-0 text-sm font-semibold text-muted">~{g.hours_per_week} h/week</span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed">{g.why}</p>
                  {g.linked_insight_ids.length > 0 && (
                    <p className="mt-2 text-xs text-muted">
                      Responds to: {g.linked_insight_ids.map((id) => titles.get(id) ?? id).join(" · ")}
                    </p>
                  )}
                  <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {g.milestones.map((m) => (
                      <li key={m.quarter} className="rounded-lg bg-paper p-2.5 text-xs">
                        <span className="block font-semibold text-accent">{m.quarter}</span>
                        {m.milestone}
                      </li>
                    ))}
                  </ol>
                  <dl className="mt-4 space-y-2 text-sm">
                    {(
                      [
                        ["Weekly habit", g.weekly_habit],
                        ["Risk", g.risk],
                        ["Guardrail", g.guardrail],
                      ] as const
                    ).map(([term, detail]) => (
                      <div key={term}>
                        <dt className="inline font-semibold">{term}: </dt>
                        <dd className="inline">{detail}</dd>
                      </div>
                    ))}
                  </dl>
                </article>
              </li>
            ))}
          </ul>

          <div className="grid gap-4 md:grid-cols-2">
            {plan.stop_doing.length > 0 && (
              <Card>
                <h3 className="font-display text-xl">Stop doing</h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
                  {plan.stop_doing.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </Card>
            )}
            <Card className={fits ? "" : "border-danger-line"}>
              <h3 className="font-display text-xl">Capacity check</h3>
              <p className="mt-2 text-sm font-semibold">
                {plan.total_hours} of {plan.preferences.hoursPerWeek} hours per week{" "}
                <span className={fits ? "text-success" : "text-danger"}>{fits ? "· fits" : "· over your limit"}</span>
              </p>
              <p className="mt-2 text-sm leading-relaxed">{plan.capacity_check}</p>
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}
