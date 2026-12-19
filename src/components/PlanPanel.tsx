"use client";

import { useId, useState } from "react";
import { downloadText, postJson } from "@/lib/client";
import { planToMarkdown } from "@/lib/markdown";
import type { PlanState } from "@/lib/workspace";
import { Button, Card, EmptyState, ErrorNote, SectionHeading, Working } from "./ui";
import { useWorkspace } from "./WorkspaceProvider";

export function PlanPanel({ onGoToIngest }: { onGoToIngest: () => void }) {
  const { state, dispatch } = useWorkspace();
  const prev = state.plan?.preferences;
  const [hours, setHours] = useState(prev?.hoursPerWeek ?? 6);
  const [priorities, setPriorities] = useState(prev?.priorities ?? "");
  const [constraints, setConstraints] = useState(prev?.constraints ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  if (!state.analysis) {
    return (
      <EmptyState
        title="Your plan builds on your insights"
        body="Analyse your year first. The plan will respond to the patterns and drains it finds, and to any you reshape."
        action={<Button onClick={onGoToIngest}>Bring your year</Button>}
      />
    );
  }

  const insights = state.analysis.insights;
  const nextYear = Number((state.analysis.months.at(-1)?.month ?? new Date().toISOString()).slice(0, 4)) + 1;

  async function generate() {
    setBusy(true);
    setError(null);
    const preferences = { hoursPerWeek: hours, priorities: priorities.trim(), constraints: constraints.trim() };
    try {
      const plan = await postJson<Omit<PlanState, "preferences">>("/api/plan", {
        insights,
        months: state.analysis!.months,
        preferences,
      });
      dispatch({ type: "setPlan", plan: { ...plan, preferences } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const plan = state.plan;
  const titleFor = (insightId: string) => insights.find((i) => i.id === insightId)?.title ?? insightId;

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
            <label htmlFor={`${id}-hours`} className="block text-sm font-medium">
              Hours per week
            </label>
            <input
              id={`${id}-hours`}
              type="number"
              min={1}
              max={80}
              value={hours}
              onChange={(e) => setHours(Math.min(80, Math.max(1, Number(e.target.value) || 1)))}
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
            <p className="mt-1 text-xs text-muted">Outside your day job</p>
          </div>
          <div>
            <label htmlFor={`${id}-pri`} className="block text-sm font-medium">
              What matters most next year?
            </label>
            <textarea
              id={`${id}-pri`}
              value={priorities}
              onChange={(e) => setPriorities(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="e.g. keep running, grow as a lead without losing design time"
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor={`${id}-con`} className="block text-sm font-medium">
              Constraints
            </label>
            <textarea
              id={`${id}-con`}
              value={constraints}
              onChange={(e) => setConstraints(e.target.value)}
              rows={3}
              maxLength={1000}
              placeholder="e.g. budget, a move in June, caring for a parent"
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
          </div>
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
          <Card className="bg-[#fffaf0]">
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
                    <p className="mt-2 text-xs text-muted">Responds to: {g.linked_insight_ids.map(titleFor).join(" · ")}</p>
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
                    <div>
                      <dt className="inline font-semibold">Weekly habit: </dt>
                      <dd className="inline">{g.weekly_habit}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Risk: </dt>
                      <dd className="inline">{g.risk}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Guardrail: </dt>
                      <dd className="inline">{g.guardrail}</dd>
                    </div>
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
            <Card className={plan.fits ? "" : "border-[#e6c2bb]"}>
              <h3 className="font-display text-xl">Capacity check</h3>
              <p className="mt-2 text-sm font-semibold">
                {plan.total_hours} of {plan.preferences.hoursPerWeek} hours per week{" "}
                <span className={plan.fits ? "text-[#1f6b3a]" : "text-[#9c2f22]"}>
                  {plan.fits ? "· fits" : "· over your limit"}
                </span>
              </p>
              <p className="mt-2 text-sm leading-relaxed">{plan.capacity_check}</p>
            </Card>
          </div>
        </div>
      )}
    </section>
  );
}
