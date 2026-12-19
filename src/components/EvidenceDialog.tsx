"use client";

import { useEffect, useMemo, useRef } from "react";
import { formatDate } from "@/lib/format";
import type { EvidenceItem } from "@/lib/schemas";
import { PrivateBadge } from "./ui";

/** Modal that shows the exact source items behind an insight or answer. Closed when `ids` is null. */
export function EvidenceDialog({
  ids,
  title,
  evidenceById,
  onClose,
}: {
  ids: string[] | null;
  title: string;
  evidenceById: Map<string, EvidenceItem>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const open = ids !== null;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const { items, missing } = useMemo(() => {
    const items: EvidenceItem[] = [];
    const missing: string[] = [];
    for (const id of ids ?? []) {
      const item = evidenceById.get(id);
      if (item) items.push(item);
      else missing.push(id);
    }
    return { items, missing };
  }, [ids, evidenceById]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="evidence-dialog-title"
      className="m-auto w-[min(42rem,calc(100vw-2rem))] max-h-[80vh] rounded-2xl border border-line bg-card p-0 text-ink shadow-xl"
    >
      <div className="flex items-center justify-between gap-4 border-b border-line px-6 py-4">
        <h2 id="evidence-dialog-title" className="font-display text-xl">
          {title}
        </h2>
        <button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-paper">
          Close
        </button>
      </div>
      <ul className="max-h-[60vh] space-y-3 overflow-y-auto px-6 py-4">
        {items.map((e) => (
          <li key={e.id} className="rounded-xl border border-line bg-paper/60 p-4">
            <p className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="font-mono font-semibold text-ink">{e.id}</span>
              <span>{formatDate(e.date)}</span>
              <span>{e.sourceName}</span>
              {e.private && <PrivateBadge />}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{e.text}</p>
          </li>
        ))}
        {items.length === 0 && missing.length === 0 && <li className="text-sm text-muted">No evidence was cited.</li>}
        {missing.length > 0 && (
          <li className="text-sm text-muted">
            Not found in your current data: {missing.join(", ")}. Those citations were not counted.
          </li>
        )}
      </ul>
    </dialog>
  );
}
