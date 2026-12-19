"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { EvidenceItem } from "@/lib/schemas";
import { EMPTY_WORKSPACE, loadWorkspace, reducer, STORAGE_KEY, type Action, type Workspace } from "@/lib/workspace";
import { EvidenceDialog } from "./EvidenceDialog";

interface Ctx {
  state: Workspace;
  dispatch: React.Dispatch<Action>;
  hydrated: boolean;
  evidenceById: Map<string, EvidenceItem>;
  showEvidence: (ids: string[], title?: string) => void;
}

const WorkspaceContext = createContext<Ctx | null>(null);

/** Tracks whether saved data has been loaded, so we never overwrite storage with the empty initial state. */
function hydratingReducer(s: { workspace: Workspace; hydrated: boolean }, action: Action) {
  return { workspace: reducer(s.workspace, action), hydrated: s.hydrated || action.type === "load" };
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [{ workspace: state, hydrated }, dispatch] = useReducer(hydratingReducer, {
    workspace: EMPTY_WORKSPACE,
    hydrated: false,
  });
  const [dialog, setDialog] = useState<{ ids: string[]; title: string } | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    dispatch({ type: "load", workspace: loadWorkspace(window.localStorage.getItem(STORAGE_KEY)) });
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Storage full or disabled: the session still works, it just won't survive a reload.
      }
    }, 300);
  }, [state, hydrated]);

  const evidenceById = useMemo(() => new Map(state.evidence.map((e) => [e.id, e])), [state.evidence]);
  const showEvidence = useCallback((ids: string[], title = "Evidence") => setDialog({ ids, title }), []);

  const value = useMemo(
    () => ({ state, dispatch, hydrated, evidenceById, showEvidence }),
    [state, hydrated, evidenceById, showEvidence],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
      <EvidenceDialog
        open={dialog !== null}
        title={dialog?.title ?? ""}
        items={(dialog?.ids ?? []).map((id) => evidenceById.get(id)).filter((e): e is EvidenceItem => !!e)}
        missing={(dialog?.ids ?? []).filter((id) => !evidenceById.has(id))}
        onClose={() => setDialog(null)}
      />
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): Ctx {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return ctx;
}
