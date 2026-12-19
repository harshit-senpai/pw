"use client";

import { useState } from "react";
import { buildEvidence, type Source } from "@/lib/ingest";
import { ErrorNote, SectionHeading } from "../ui";
import { useActions, useWorkspace } from "../WorkspaceProvider";
import { AddSources } from "./AddSources";
import { AnalyseCard } from "./AnalyseCard";
import { CoverageChart } from "./CoverageChart";
import { EvidenceBrowser } from "./EvidenceBrowser";
import { SourceList } from "./SourceList";

/** Step 1: collect sources, turn them into numbered evidence in the browser, and start the analysis. */
export function IngestPanel({ onAnalysed }: { onAnalysed: () => void }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const [error, setError] = useState<string | null>(null);

  /** Parsing is local and synchronous: nothing is uploaded until the user asks for analysis. */
  function readSources(sources: Source[] = state.sources) {
    setError(null);
    try {
      const evidence = buildEvidence(sources);
      if (evidence.length === 0) {
        setError("No readable entries were found. Try a CSV with a header row, an .ics file, or dated notes.");
        return;
      }
      dispatch({ type: "setEvidence", evidence });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read these sources.");
    }
  }

  async function loadSample() {
    setError(null);
    // Loaded on demand, so the sample text is not part of the app's main bundle.
    const { SAMPLE_SOURCES } = await import("@/lib/sample");
    dispatch({ type: "setSources", sources: SAMPLE_SOURCES });
    readSources(SAMPLE_SOURCES);
  }

  return (
    <section aria-labelledby="ingest-title">
      <SectionHeading
        id="ingest-title"
        title="Bring your year"
        description="Add journal notes, calendar exports, expense or activity CSVs, project logs or retros. Everything is split into small, numbered items so each insight can point back to exactly where it came from."
      />
      <AddSources onError={setError} onLoadSample={loadSample} />
      {state.sources.length > 0 && <SourceList onRead={() => readSources()} />}
      <div className="mt-4">
        <ErrorNote message={error} />
      </div>
      {state.evidence.length > 0 && (
        <>
          <CoverageChart />
          <EvidenceBrowser />
          <AnalyseCard onAnalysed={onAnalysed} />
        </>
      )}
    </section>
  );
}
