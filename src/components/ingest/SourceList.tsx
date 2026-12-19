"use client";

import { useMemo } from "react";
import { summariseSources } from "@/lib/evidence";
import { Button, Card, Checkbox } from "../ui";
import { useActions, useWorkspace } from "../WorkspaceProvider";

export function SourceList({ onRead, reading }: { onRead: () => void; reading: boolean }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  // One pass over the evidence for all sources, instead of a filter per row on every render.
  const summary = useMemo(() => summariseSources(state.evidence), [state.evidence]);
  const needsReading = state.evidenceStale || state.evidence.length === 0;

  return (
    <Card className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">Your sources ({state.sources.length})</h3>
        <Button onClick={onRead} busy={reading} disabled={!needsReading}>
          {state.evidence.length ? "Re-read sources" : "Read my sources"}
        </Button>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {state.sources.map((s) => {
          const items = summary.get(s.name);
          return (
            <li key={s.name} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <div>
                <p className="font-medium">{s.name}</p>
                <p className="text-xs text-muted">
                  {s.content.length.toLocaleString("en-US")} characters
                  {items && ` · ${items.count} items`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {items && (
                  <Checkbox
                    label="Keep private"
                    checked={items.allPrivate}
                    onChange={(e) => dispatch({ type: "setSourcePrivate", sourceId: items.sourceId, private: e.target.checked })}
                  />
                )}
                <Button
                  variant="ghost"
                  onClick={() => dispatch({ type: "setSources", sources: state.sources.filter((x) => x.name !== s.name) })}
                  aria-label={`Remove ${s.name}`}
                >
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {state.evidenceStale && state.evidence.length > 0 && (
        <p className="mt-2 text-sm text-warn">Your sources changed. Re-read them to update the evidence.</p>
      )}
    </Card>
  );
}
