"use client";

import { useCallback, useRef, useState } from "react";
import type { Insight } from "@/lib/schemas";
import { AskPanel } from "./AskPanel";
import { IngestPanel } from "./IngestPanel";
import { InsightsPanel } from "./InsightsPanel";
import { PlanPanel } from "./PlanPanel";
import { StoryPanel } from "./StoryPanel";
import { Button } from "./ui";
import { useWorkspace, WorkspaceProvider } from "./WorkspaceProvider";

const TABS = [
  { id: "ingest", label: "Bring your year", step: 1 },
  { id: "insights", label: "Insights", step: 2 },
  { id: "ask", label: "Ask & challenge", step: 3 },
  { id: "plan", label: "Next year's plan", step: 4 },
  { id: "story", label: "Shareable story", step: 5 },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function App() {
  return (
    <WorkspaceProvider>
      <Shell />
    </WorkspaceProvider>
  );
}

function Shell() {
  const { state, dispatch, hydrated } = useWorkspace();
  const [tab, setTab] = useState<TabId>("ingest");
  const [challenge, setChallenge] = useState<Insight | null>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const main = useRef<HTMLDivElement>(null);

  const go = useCallback((next: TabId) => {
    setTab(next);
    requestAnimationFrame(() => main.current?.focus({ preventScroll: false }));
  }, []);
  const clearChallenge = useCallback(() => setChallenge(null), []);

  const done: Record<TabId, boolean> = {
    ingest: state.evidence.length > 0,
    insights: !!state.analysis,
    ask: state.chat.length > 0,
    plan: !!state.plan,
    story: !!state.story,
  };

  function onTabKey(e: React.KeyboardEvent, index: number) {
    const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    let next = index;
    if (delta) next = (index + delta + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  function clearAll() {
    if (window.confirm("Delete all sources, insights, chat, plan and story from this browser? This can't be undone.")) {
      dispatch({ type: "reset" });
      setTab("ingest");
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 sm:px-6">
      <a
        href="#main"
        className="sr-only rounded-lg bg-accent px-4 py-2 text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <header className="flex flex-wrap items-center justify-between gap-4 pt-8 pb-6">
        <div>
          <p className="text-sm font-semibold tracking-wide text-accent uppercase">Year-in-Review Analyst</p>
          <h1 className="mt-1 font-display text-4xl tracking-tight sm:text-5xl">Your year, honestly.</h1>
        </div>
        {state.sources.length > 0 && (
          <Button variant="danger" onClick={clearAll}>
            Delete my data
          </Button>
        )}
      </header>

      <nav aria-label="Steps" className="-mx-4 overflow-x-auto px-4 pb-1">
        <div role="tablist" aria-label="Year-in-review steps" className="flex min-w-max gap-1 border-b border-line">
          {TABS.map((t, i) => {
            const selected = tab === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el;
                }}
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={selected}
                aria-controls={`panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${selected ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 place-items-center rounded-full text-xs ${done[t.id] ? "bg-accent text-white" : selected ? "bg-ink text-white" : "bg-line text-ink"}`}
                >
                  {done[t.id] ? "✓" : t.step}
                </span>
                {t.label}
                {done[t.id] && <span className="sr-only">(done)</span>}
              </button>
            );
          })}
        </div>
      </nav>

      <div
        id="main"
        ref={main}
        tabIndex={-1}
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="flex-1 py-8 outline-none"
      >
        <div id={`panel-${tab}`}>
          {!hydrated ? (
            <p className="text-muted">Loading your workspace…</p>
          ) : tab === "ingest" ? (
            <IngestPanel onAnalysed={() => go("insights")} />
          ) : tab === "insights" ? (
            <InsightsPanel
              onGoToIngest={() => go("ingest")}
              onChallenge={(ins) => {
                setChallenge(ins);
                go("ask");
              }}
            />
          ) : tab === "ask" ? (
            <AskPanel challenge={challenge} onChallengeUsed={clearChallenge} onGoToIngest={() => go("ingest")} />
          ) : tab === "plan" ? (
            <PlanPanel onGoToIngest={() => go("ingest")} />
          ) : (
            <StoryPanel onGoToIngest={() => go("ingest")} />
          )}
        </div>
      </div>

      <footer className="border-t border-line py-6 text-sm text-muted">
        Your data stays in this browser. It is sent to the server only for each analysis step, where Claude reads it and
        nothing is stored. Insights are AI-generated and can be wrong: check the evidence behind each one.
      </footer>
    </div>
  );
}
