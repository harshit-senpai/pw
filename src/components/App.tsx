"use client";

import dynamic from "next/dynamic";
import { Suspense, useCallback, useRef, useState } from "react";
import { IngestPanel } from "./ingest/IngestPanel";
import { Button, EmptyState } from "./ui";
import { useActions, useWorkspace, WorkspaceProvider } from "./WorkspaceProvider";

type TabId = "ingest" | "insights" | "ask" | "plan" | "story";

interface Tab {
  id: TabId;
  label: string;
  /** Shown instead of the panel until an analysis exists. */
  needsAnalysis?: { title: string; body: string };
}

const TABS: Tab[] = [
  { id: "ingest", label: "Bring your year" },
  {
    id: "insights",
    label: "Insights",
    needsAnalysis: {
      title: "No insights yet",
      body: "Add your sources and run the analysis first. Every insight here will link back to the notes, events and rows it came from.",
    },
  },
  {
    id: "ask",
    label: "Ask & challenge",
    needsAnalysis: {
      title: "Analyse your year first",
      body: "Once the analysis is done you can ask anything about your year, and push back on any conclusion.",
    },
  },
  {
    id: "plan",
    label: "Next year's plan",
    needsAnalysis: {
      title: "Your plan builds on your insights",
      body: "Analyse your year first. The plan will respond to the patterns and drains it finds, and to any you reshape.",
    },
  },
  {
    id: "story",
    label: "Shareable story",
    needsAnalysis: {
      title: "Your story comes from your insights",
      body: "Analyse your year first. Then you can turn it into something to share, leaving out anything you mark private.",
    },
  },
];

// Later steps load on first use; hovering or focusing a tab starts the download early.
const loadInsights = () => import("./InsightsPanel");
const loadAsk = () => import("./AskPanel");
const loadPlan = () => import("./PlanPanel");
const loadStory = () => import("./StoryPanel");
const preload: Partial<Record<TabId, () => Promise<unknown>>> = {
  insights: loadInsights,
  ask: loadAsk,
  plan: loadPlan,
  story: loadStory,
};
const PanelLoading = () => <p className="text-muted">Loading…</p>;
const InsightsPanel = dynamic(() => loadInsights().then((m) => m.InsightsPanel), { loading: PanelLoading });
const AskPanel = dynamic(() => loadAsk().then((m) => m.AskPanel), { loading: PanelLoading });
const PlanPanel = dynamic(() => loadPlan().then((m) => m.PlanPanel), { loading: PanelLoading });
const StoryPanel = dynamic(() => loadStory().then((m) => m.StoryPanel), { loading: PanelLoading });

export function App() {
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 sm:px-6">
      <a
        href="#main"
        className="sr-only rounded-lg bg-accent px-4 py-2 text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      {/* The workspace is read from this browser's storage, so it renders only on the client. */}
      <Suspense
        fallback={
          <>
            <Header />
            <p id="main" className="flex-1 py-8 text-muted">
              Loading your workspace…
            </p>
          </>
        }
      >
        <WorkspaceProvider>
          <Shell />
        </WorkspaceProvider>
      </Suspense>
      <footer className="border-t border-line py-6 text-sm text-muted">
        Your data stays in this browser. It is sent to the server only for each analysis step, where Claude reads it and
        nothing is stored. Insights are AI-generated and can be wrong: check the evidence behind each one.
      </footer>
    </div>
  );
}

function Header({ action }: { action?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4 pt-8 pb-6">
      <div>
        <p className="text-sm font-semibold tracking-wide text-accent uppercase">Year-in-Review Analyst</p>
        <h1 className="mt-1 font-display text-4xl tracking-tight sm:text-5xl">Your year, honestly.</h1>
      </div>
      {action}
    </header>
  );
}

function Shell() {
  const { state, saveFailed } = useWorkspace();
  const { dispatch } = useActions();
  const [tab, setTab] = useState<TabId>("ingest");
  // Insight to challenge when the Ask tab opens; any other tab clears it.
  const [pendingChallenge, setPendingChallenge] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const main = useRef<HTMLDivElement>(null);

  const select = useCallback((next: TabId, focusPanel = false) => {
    setTab(next);
    if (next !== "ask") setPendingChallenge(null);
    if (focusPanel) requestAnimationFrame(() => main.current?.focus());
  }, []);

  const done: Record<TabId, boolean> = {
    ingest: state.evidence.length > 0,
    insights: !!state.analysis,
    ask: state.chat.length > 0,
    plan: !!state.plan,
    story: !!state.story,
  };

  function onTabKey(e: React.KeyboardEvent, index: number) {
    const keys: Record<string, number> = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    };
    const next = keys[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(TABS[next].id);
    tabRefs.current[TABS[next].id]?.focus();
  }

  function clearAll() {
    if (window.confirm("Delete all sources, insights, chat, plan and story from this browser? This can't be undone.")) {
      dispatch({ type: "reset" });
      select("ingest");
    }
  }

  function panel() {
    if (tab === "ingest") return <IngestPanel onAnalysed={() => select("insights", true)} />;
    const analysis = state.analysis;
    const empty = TABS.find((t) => t.id === tab)?.needsAnalysis;
    if (!analysis && empty) {
      return <EmptyState {...empty} action={<Button onClick={() => select("ingest", true)}>Bring your year</Button>} />;
    }
    if (!analysis) return null;
    switch (tab) {
      case "insights":
        return (
          <InsightsPanel
            analysis={analysis}
            onChallenge={(id) => {
              setPendingChallenge(id);
              select("ask", true);
            }}
          />
        );
      case "ask":
        return <AskPanel analysis={analysis} initialChallengeId={pendingChallenge} />;
      case "plan":
        return <PlanPanel analysis={analysis} />;
      case "story":
        return <StoryPanel analysis={analysis} />;
    }
  }

  return (
    <>
      <Header
        action={
          state.sources.length > 0 && (
            <Button variant="danger" onClick={clearAll}>
              Delete my data
            </Button>
          )
        }
      />
      {saveFailed && (
        <p role="status" className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          This browser did not save your latest changes (its storage may be full). They will be lost if you reload.
        </p>
      )}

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
                aria-controls="main"
                tabIndex={selected ? 0 : -1}
                onClick={() => select(t.id)}
                onKeyDown={(e) => onTabKey(e, i)}
                onPointerEnter={() => void preload[t.id]?.()}
                onFocus={() => void preload[t.id]?.()}
                className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${selected ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 place-items-center rounded-full text-xs ${done[t.id] ? "bg-accent text-white" : selected ? "bg-ink text-white" : "bg-line text-ink"}`}
                >
                  {done[t.id] ? "✓" : i + 1}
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
        {panel()}
      </div>
    </>
  );
}
