"use client";

import { useDeferredValue, useId, useMemo, useState } from "react";
import { buildSearchIndex, searchEvidence } from "@/lib/evidence";
import { formatDate } from "@/lib/format";
import { Button, Card, Checkbox } from "../ui";
import { useActions, useWorkspace } from "../WorkspaceProvider";

const PAGE = 25;

export function EvidenceBrowser() {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const evidence = state.evidence;
  const [query, setQuery] = useState("");
  const [onlyPrivate, setOnlyPrivate] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const searchId = useId();

  // Lower-cased once per evidence change; each keystroke only scans the prepared index,
  // and filtering runs at low priority so typing stays responsive.
  const index = useMemo(() => buildSearchIndex(evidence), [evidence]);
  const privateCount = useMemo(() => evidence.reduce((n, e) => n + (e.private ? 1 : 0), 0), [evidence]);
  const deferredQuery = useDeferredValue(query);
  const filtered = useMemo(() => searchEvidence(index, deferredQuery, onlyPrivate), [index, deferredQuery, onlyPrivate]);

  return (
    <Card className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">Evidence</h3>
          <p className="text-sm text-muted">
            Mark anything you want kept out of the shareable story. {privateCount > 0 && `${privateCount} marked private.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor={searchId} className="sr-only">
            Search evidence
          </label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search, or type E12 or 2026-03"
            className="w-64 rounded-lg border border-line bg-white px-3 py-2 text-sm"
          />
          <Checkbox label="Private only" checked={onlyPrivate} onChange={(e) => setOnlyPrivate(e.target.checked)} />
        </div>
      </div>

      <ul className="mt-4 divide-y divide-line">
        {filtered.slice(0, shown).map((e) => (
          <li key={e.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-4 py-3">
            <div className="w-28 text-xs">
              <p className="font-mono font-semibold">{e.id}</p>
              <p className="text-muted">{formatDate(e.date)}</p>
            </div>
            <div className="min-w-0">
              <p className="line-clamp-3 text-sm">{e.text}</p>
              <p className="mt-1 truncate text-xs text-muted">{e.sourceName}</p>
            </div>
            <Checkbox
              label={<span aria-hidden="true">Private</span>}
              checked={e.private}
              onChange={() => dispatch({ type: "toggleEvidencePrivate", id: e.id })}
              aria-label={`Keep ${e.id} private`}
            />
          </li>
        ))}
      </ul>
      {filtered.length === 0 && <p className="py-6 text-center text-sm text-muted">No items match.</p>}
      {filtered.length > shown && (
        <div className="mt-3 text-center">
          <Button variant="secondary" onClick={() => setShown((n) => n + PAGE * 2)}>
            Show more ({filtered.length - shown} left)
          </Button>
        </div>
      )}
    </Card>
  );
}
