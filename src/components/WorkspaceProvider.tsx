"use client";

import { createContext, use, useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { browser } from "react-dom";
import { computeCoverage, type Coverage } from "@/lib/evidence";
import type { EvidenceItem } from "@/lib/schemas";
import { loadWorkspace, saveWorkspace } from "@/lib/storage";
import { reducer, type Action, type Workspace } from "@/lib/workspace";
import { EvidenceDialog } from "./EvidenceDialog";

interface WorkspaceState {
  state: Workspace;
  /** Derived from `state.evidence`; recomputed only when the evidence changes. */
  evidenceById: Map<string, EvidenceItem>;
  coverage: Coverage;
  /** True when the browser refused to save (storage full or disabled). */
  saveFailed: boolean;
}

interface WorkspaceActions {
  dispatch: React.Dispatch<Action>;
  showEvidence: (ids: string[], title?: string) => void;
}

// Split so components that only act (buttons, chips) don't re-render on every state change.
const StateContext = createContext<WorkspaceState | null>(null);
const ActionsContext = createContext<WorkspaceActions | null>(null);

/** Runs `fn` when the browser is idle, coalescing bursts of changes into one write. */
function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(fn, { timeout: 1000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 300);
  return () => clearTimeout(id);
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  // The workspace lives in localStorage, so this renders only in the browser (the
  // nearest <Suspense> fallback is the server HTML) and can load synchronously.
  use(browser("The workspace is stored in this browser's localStorage."));
  const [state, dispatch] = useReducer(reducer, undefined, () => loadWorkspace(window.localStorage));
  const [dialog, setDialog] = useState<{ ids: string[]; title: string } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const saved = useRef(state);

  useEffect(() => {
    if (saved.current === state) return;
    let done = false;
    const write = () => {
      if (done) return;
      done = true;
      const ok = saveWorkspace(saved.current, state, window.localStorage);
      if (ok) saved.current = state;
      setSaveFailed(!ok);
    };
    const cancel = whenIdle(write);
    // Don't lose the last change if the tab closes before the idle callback runs.
    window.addEventListener("pagehide", write);
    return () => {
      cancel();
      window.removeEventListener("pagehide", write);
    };
  }, [state]);

  const evidenceById = useMemo(() => new Map(state.evidence.map((e) => [e.id, e])), [state.evidence]);
  const coverage = useMemo(() => computeCoverage(state.evidence), [state.evidence]);
  const showEvidence = useCallback((ids: string[], title = "Evidence") => setDialog({ ids, title }), []);

  const stateValue = useMemo(
    () => ({ state, evidenceById, coverage, saveFailed }),
    [state, evidenceById, coverage, saveFailed],
  );
  const actions = useMemo(() => ({ dispatch, showEvidence }), [showEvidence]);

  return (
    <ActionsContext value={actions}>
      <StateContext value={stateValue}>
        {children}
        <EvidenceDialog
          ids={dialog?.ids ?? null}
          title={dialog?.title ?? ""}
          evidenceById={evidenceById}
          onClose={() => setDialog(null)}
        />
      </StateContext>
    </ActionsContext>
  );
}

export function useWorkspace(): WorkspaceState {
  const ctx = use(StateContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}

export function useActions(): WorkspaceActions {
  const ctx = use(ActionsContext);
  if (!ctx) throw new Error("useActions must be used inside WorkspaceProvider");
  return ctx;
}
