import { callStructured } from "@/lib/ai";
import { computeCoverage } from "@/lib/evidence";
import { groundAnalysis } from "@/lib/grounding";
import { route } from "@/lib/http";
import { analyzeTask, ANALYZE_SYSTEM, formatEvidence } from "@/lib/prompts";
import { AnalysisOutput, AnalyzeRequest, type AnalyzeResponse } from "@/lib/schemas";

export const maxDuration = 300;

/** Reads all evidence and produces grounded insights, a month-by-month read, and honest gaps. */
export const POST = route({ scope: "analyze", limit: 6, body: AnalyzeRequest }, async ({ evidence, focus }, request) => {
  const analysis = await callStructured({
    system: ANALYZE_SYSTEM,
    context: formatEvidence(evidence),
    task: analyzeTask(computeCoverage(evidence), focus),
    schema: AnalysisOutput,
    effort: "medium",
    signal: request.signal,
  });
  const { headline, overview, gaps } = analysis;
  return { headline, overview, gaps, ...groundAnalysis(analysis, evidence) } satisfies AnalyzeResponse;
});
