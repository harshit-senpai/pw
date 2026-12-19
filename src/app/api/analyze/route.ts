import { callStructured } from "@/lib/ai";
import { computeCoverage, coverageSummary, formatEvidence, groundAnalysis } from "@/lib/evidence";
import { readJson, route } from "@/lib/http";
import { ANALYZE_SYSTEM } from "@/lib/prompts";
import { AnalysisOutput, AnalyzeRequest } from "@/lib/schemas";

export const maxDuration = 300;

/** Reads all evidence and produces grounded insights, a month-by-month read, and honest gaps. */
export const POST = route("analyze", 6, async (request) => {
  const { evidence, focus } = await readJson(request, AnalyzeRequest);
  const coverage = computeCoverage(evidence);

  const analysis = await callStructured({
    system: ANALYZE_SYSTEM,
    context: formatEvidence(evidence),
    task: [
      "<coverage>",
      coverageSummary(coverage),
      "</coverage>",
      focus ? `<user_focus>${focus}</user_focus>\nGive this focus extra attention, but still report what the evidence shows.` : "",
      "Analyse the year now.",
    ]
      .filter(Boolean)
      .join("\n"),
    schema: AnalysisOutput,
    effort: "medium",
  });

  const { insights, months } = groundAnalysis(analysis, evidence);
  return Response.json({
    headline: analysis.headline,
    overview: analysis.overview,
    gaps: analysis.gaps,
    insights,
    months,
  });
});
