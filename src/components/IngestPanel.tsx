"use client";

import { useId, useMemo, useRef, useState } from "react";
import { postJson } from "@/lib/client";
import type { Coverage } from "@/lib/evidence";
import { formatDate, formatMonth } from "@/lib/format";
import type { EvidenceItem } from "@/lib/schemas";
import type { AnalysisState, SourceDraft } from "@/lib/workspace";
import { Button, Card, ErrorNote, SectionHeading, Working } from "./ui";
import { useWorkspace } from "./WorkspaceProvider";

const MAX_FILES = 12;
const MAX_FILE_CHARS = 300_000;
const ACCEPT = ".txt,.md,.markdown,.csv,.tsv,.json,.ics";

export function IngestPanel({ onAnalysed }: { onAnalysed: () => void }) {
  const { state, dispatch } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"ingest" | "analyze" | "sample" | null>(null);
  const [pasteName, setPasteName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [focus, setFocus] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const ids = { paste: useId(), pasteName: useId(), focus: useId(), files: useId() };

  const sourcesChanged = useMemo(() => {
    // Evidence is stale once sources differ from what was last processed.
    const processed = new Set(state.evidence.map((e) => e.sourceName));
    return state.sources.length > 0 && (state.evidence.length === 0 || state.sources.some((s) => !processed.has(s.name)));
  }, [state.sources, state.evidence]);

  function addSources(incoming: SourceDraft[]) {
    setError(null);
    const merged = [...state.sources];
    for (const src of incoming) {
      if (src.content.length > MAX_FILE_CHARS) {
        setError(`"${src.name}" is too large (over ${MAX_FILE_CHARS.toLocaleString("en-US")} characters). Split it or trim it first.`);
        continue;
      }
      const existing = merged.findIndex((s) => s.name === src.name);
      if (existing >= 0) merged[existing] = src;
      else merged.push(src);
    }
    if (merged.length > MAX_FILES) {
      setError(`You can add up to ${MAX_FILES} sources.`);
      return;
    }
    dispatch({ type: "setSources", sources: merged });
  }

  async function readFiles(files: FileList | File[]) {
    const list = Array.from(files);
    const drafts: SourceDraft[] = [];
    for (const file of list) {
      if (!/\.(txt|md|markdown|csv|tsv|json|ics)$/i.test(file.name)) {
        setError(`"${file.name}" isn't a supported type. Use ${ACCEPT.replaceAll(",", ", ")}.`);
        continue;
      }
      drafts.push({ name: file.name, content: await file.text() });
    }
    if (drafts.length) addSources(drafts);
  }

  function addPaste() {
    if (!pasteText.trim()) return;
    const name = pasteName.trim() || `pasted-notes-${state.sources.length + 1}.txt`;
    addSources([{ name, content: pasteText }]);
    setPasteText("");
    setPasteName("");
  }

  async function loadSample() {
    setBusy("sample");
    setError(null);
    try {
      const res = await fetch("/api/sample");
      const data = (await res.json()) as { sources: SourceDraft[] };
      dispatch({ type: "setSources", sources: data.sources });
      await ingest(data.sources);
    } catch {
      setError("Could not load the sample year.");
    } finally {
      setBusy(null);
    }
  }

  async function ingest(sources = state.sources) {
    setBusy("ingest");
    setError(null);
    try {
      const data = await postJson<{ evidence: EvidenceItem[]; coverage: Coverage }>("/api/ingest", { sources });
      dispatch({ type: "setEvidence", evidence: data.evidence, coverage: data.coverage });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function analyse() {
    setBusy("analyze");
    setError(null);
    try {
      const data = await postJson<Omit<AnalysisState, "createdAt">>("/api/analyze", {
        evidence: state.evidence,
        focus: focus.trim() || undefined,
      });
      dispatch({ type: "setAnalysis", analysis: { ...data, createdAt: new Date().toISOString() } });
      onAnalysed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="ingest-title">
      <SectionHeading
        id="ingest-title"
        title="Bring your year"
        description="Add journal notes, calendar exports, expense or activity CSVs, project logs or retros. Everything is split into small, numbered items so each insight can point back to exactly where it came from."
      />
      <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <h3 className="font-semibold">Upload files</h3>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void readFiles(e.dataTransfer.files);
            }}
            className={`mt-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? "border-accent bg-accent-soft" : "border-line bg-paper/50"}`}
          >
            <p className="text-sm text-muted">Drag files here, or</p>
            <label htmlFor={ids.files} className="mt-2 inline-block">
              <span className="sr-only">Choose files to upload</span>
              <input
                ref={fileInput}
                id={ids.files}
                type="file"
                multiple
                accept={ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  if (e.target.files) void readFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            <Button variant="secondary" onClick={() => fileInput.current?.click()} className="mt-2">
              Choose files
            </Button>
            <p className="mt-3 text-xs text-muted">.txt .md .csv .tsv .json .ics · up to {MAX_FILES} files</p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-5">
            <Button variant="ghost" onClick={loadSample} busy={busy === "sample"} disabled={busy !== null}>
              Try a sample year
            </Button>
            <span className="text-sm text-muted">A fictional designer&apos;s 2026: journal, calendar, spending and a project log.</span>
          </div>
        </Card>

        <Card>
          <h3 className="font-semibold">Or paste text</h3>
          <label htmlFor={ids.pasteName} className="mt-3 block text-sm font-medium">
            Name <span className="font-normal text-muted">(optional)</span>
          </label>
          <input
            id={ids.pasteName}
            value={pasteName}
            onChange={(e) => setPasteName(e.target.value)}
            placeholder="e.g. team-retro-q3.md"
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
          />
          <label htmlFor={ids.paste} className="mt-3 block text-sm font-medium">
            Notes, retro, or CSV text
          </label>
          <textarea
            id={ids.paste}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={6}
            placeholder={"## 2026-03-14\nLong week. Shipped the thing, but..."}
            className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 font-mono text-sm"
          />
          <Button variant="secondary" onClick={addPaste} disabled={!pasteText.trim()} className="mt-3">
            Add as a source
          </Button>
        </Card>
      </div>

      {state.sources.length > 0 && (
        <Card className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">Your sources ({state.sources.length})</h3>
            <Button onClick={() => ingest()} busy={busy === "ingest"} disabled={busy !== null || !sourcesChanged}>
              {state.evidence.length ? "Re-read sources" : "Read my sources"}
            </Button>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {state.sources.map((s) => {
              const sourceItems = state.evidence.filter((e) => e.sourceName === s.name);
              const allPrivate = sourceItems.length > 0 && sourceItems.every((e) => e.private);
              return (
                <li key={s.name} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-muted">
                      {s.content.length.toLocaleString("en-US")} characters
                      {sourceItems.length > 0 && ` · ${sourceItems.length} items`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {sourceItems.length > 0 && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={allPrivate}
                          onChange={(e) =>
                            dispatch({ type: "setSourcePrivate", sourceId: sourceItems[0].sourceId, private: e.target.checked })
                          }
                          className="size-4 accent-[var(--accent)]"
                        />
                        Keep private
                      </label>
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
          {sourcesChanged && state.evidence.length > 0 && (
            <p className="mt-2 text-sm text-[#6b4f00]">Your sources changed. Re-read them to update the evidence.</p>
          )}
        </Card>
      )}

      <div className="mt-4 space-y-2">
        <ErrorNote message={error} />
        <Working active={busy === "ingest" || busy === "sample"} label="Reading and numbering your sources…" />
      </div>

      {state.coverage && state.evidence.length > 0 && (
        <>
          <CoverageChart coverage={state.coverage} />
          <EvidenceBrowser evidence={state.evidence} />

          <Card className="mt-5">
            <h3 className="font-semibold">Analyse your year</h3>
            <p className="mt-1 text-sm text-muted">
              Claude reads every item and looks for patterns, turning points and blind spots. Private items are used here
              but never appear in your shareable story.
            </p>
            <label htmlFor={ids.focus} className="mt-4 block text-sm font-medium">
              Anything to look at closely? <span className="font-normal text-muted">(optional)</span>
            </label>
            <input
              id={ids.focus}
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              maxLength={500}
              placeholder="e.g. how the new role affected my health"
              className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm"
            />
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <Button onClick={analyse} busy={busy === "analyze"} disabled={busy !== null || sourcesChanged}>
                {state.analysis ? "Analyse again" : "Analyse my year"}
              </Button>
              <Working active={busy === "analyze"} label="Reading your year. This usually takes under a minute…" />
            </div>
            {state.analysis && busy !== "analyze" && (
              <p className="mt-3 text-sm text-muted">Analysing again replaces the current insights, chat, plan and story.</p>
            )}
          </Card>
        </>
      )}
    </section>
  );
}

function CoverageChart({ coverage }: { coverage: Coverage }) {
  const max = Math.max(1, ...coverage.months.map((m) => m.count));
  const thin = coverage.months.filter((m) => m.thin);
  return (
    <Card className="mt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">How much evidence each month has</h3>
        <p className="text-sm text-muted">
          {coverage.total} items{coverage.undated ? ` · ${coverage.undated} undated` : ""}
        </p>
      </div>
      <figure className="mt-4">
        <div className="flex h-36 items-end gap-1.5" role="img" aria-label="Bar chart of evidence items per month; see the table below for values">
          {coverage.months.map((m) => (
            <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] tabular-nums text-muted">{m.count}</span>
              <div
                className={`w-full rounded-t-md ${m.thin ? "border border-dashed border-[#b08a3c] bg-[#fbf0cf]" : "bg-accent"}`}
                style={{ height: `${Math.max(4, (m.count / max) * 100)}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5">
          {coverage.months.map((m) => (
            <span key={m.month} className="flex-1 text-center text-[11px] text-muted">
              {formatMonth(m.month).slice(0, 3)}
            </span>
          ))}
        </div>
        <figcaption className="mt-3 text-sm text-muted">
          {thin.length === 0
            ? "Every month has at least a few items."
            : `Thin months (dashed): ${thin.map((m) => formatMonth(m.month, true)).join(", ")}. Conclusions about these months will be marked as tentative.`}
        </figcaption>
        <table className="sr-only">
          <caption>Evidence items per month</caption>
          <thead>
            <tr>
              <th>Month</th>
              <th>Items</th>
            </tr>
          </thead>
          <tbody>
            {coverage.months.map((m) => (
              <tr key={m.month}>
                <td>{formatMonth(m.month, true)}</td>
                <td>{m.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    </Card>
  );
}

const PAGE = 25;

function EvidenceBrowser({ evidence }: { evidence: EvidenceItem[] }) {
  const { dispatch } = useWorkspace();
  const [query, setQuery] = useState("");
  const [onlyPrivate, setOnlyPrivate] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const searchId = useId();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return evidence.filter(
      (e) =>
        (!onlyPrivate || e.private) &&
        (!q || e.text.toLowerCase().includes(q) || e.id.toLowerCase() === q || (e.date ?? "").includes(q)),
    );
  }, [evidence, query, onlyPrivate]);
  const privateCount = evidence.filter((e) => e.private).length;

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
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={onlyPrivate}
              onChange={(e) => setOnlyPrivate(e.target.checked)}
              className="size-4 accent-[var(--accent)]"
            />
            Private only
          </label>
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
            <label className="flex items-center gap-2 text-sm whitespace-nowrap">
              <input
                type="checkbox"
                checked={e.private}
                onChange={() => dispatch({ type: "toggleEvidencePrivate", id: e.id })}
                className="size-4 accent-[var(--accent)]"
                aria-label={`Keep ${e.id} private`}
              />
              <span aria-hidden="true">Private</span>
            </label>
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
