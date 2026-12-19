"use client";

import { useState } from "react";
import { postJson } from "@/lib/client";
import { LIMITS } from "@/lib/constants";
import type { AnalyzeResponse } from "@/lib/schemas";
import { Button, Card, ErrorNote, TextInput, Working } from "../ui";
import { useAsyncAction } from "../useAsyncAction";
import { useActions, useWorkspace } from "../WorkspaceProvider";

export function AnalyseCard({ onAnalysed }: { onAnalysed: () => void }) {
  const { state } = useWorkspace();
  const { dispatch } = useActions();
  const [focus, setFocus] = useState("");
  const { busy, error, run } = useAsyncAction();

  const analyse = () =>
    run(async (signal) => {
      const analysis = await postJson<AnalyzeResponse>(
        "/api/analyze",
        { evidence: state.evidence, focus: focus.trim() || undefined },
        signal,
      );
      dispatch({ type: "setAnalysis", analysis });
      onAnalysed();
    });

  return (
    <Card className="mt-5">
      <h3 className="font-semibold">Analyse your year</h3>
      <p className="mt-1 text-sm text-muted">
        Claude reads every item and looks for patterns, turning points and blind spots. Private items are used here but
        never appear in your shareable story.
      </p>
      <TextInput
        label="Anything to look at closely?"
        hint="optional"
        value={focus}
        onChange={(e) => setFocus(e.target.value)}
        maxLength={LIMITS.focus}
        placeholder="e.g. how the new role affected my health"
        className="mt-4"
      />
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button onClick={analyse} busy={busy} disabled={state.evidenceStale}>
          {state.analysis ? "Analyse again" : "Analyse my year"}
        </Button>
        <Working active={busy} label="Reading your year. This usually takes under a minute…" />
      </div>
      <div className="mt-3">
        <ErrorNote message={error} onRetry={analyse} />
      </div>
      {state.analysis && !busy && (
        <p className="mt-3 text-sm text-muted">Analysing again replaces the current insights, chat, plan and story.</p>
      )}
    </Card>
  );
}
