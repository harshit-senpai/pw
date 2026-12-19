import { callStructured } from "@/lib/ai";
import { formatEvidence, validateCitations } from "@/lib/evidence";
import { HttpError, readJson, route } from "@/lib/http";
import { ASK_SYSTEM } from "@/lib/prompts";
import { AskOutput, AskRequest } from "@/lib/schemas";

export const maxDuration = 300;

/** Answers questions about the year and handles challenges to individual insights. */
export const POST = route("ask", 20, async (request) => {
  const body = await readJson(request, AskRequest);
  const known = new Set(body.evidence.map((e) => e.id));
  const insightIds = new Set(body.insights.map((i) => i.id));

  let challenge = "";
  if (body.challengeInsightId) {
    const target = body.insights.find((i) => i.id === body.challengeInsightId);
    if (!target) throw new HttpError("That insight no longer exists.", 404);
    challenge = `\nThe user is challenging insight ${target.id} ("${target.title}"). Re-examine it and return an insight_update for it.`;
  }

  const history = body.history
    .map((m) => `<${m.role}>${m.content}</${m.role}>`)
    .join("\n");

  const insightsJson = JSON.stringify(
    body.insights
      .filter((i) => i.status !== "withdrawn")
      .map(({ id, kind, title, claim, evidence_ids, confidence }) => ({ id, kind, title, claim, evidence_ids, confidence })),
  );

  const result = await callStructured({
    system: ASK_SYSTEM,
    context: formatEvidence(body.evidence),
    task: `<current_insights>${insightsJson}</current_insights>
${history ? `<conversation_so_far>\n${history}\n</conversation_so_far>` : ""}
<question>${body.question}</question>${challenge}`,
    schema: AskOutput,
    effort: "low",
    maxTokens: 16000,
  });

  const { valid, dropped } = validateCitations(result.evidence_ids, known);
  const updates = result.insight_updates
    .filter((u) => insightIds.has(u.insight_id))
    .map((u) => ({ ...u, evidence_ids: validateCitations(u.evidence_ids, known).valid }));

  return Response.json({
    ...result,
    confidence: valid.length === 0 && result.confidence !== "low" ? "low" : result.confidence,
    evidence_ids: valid,
    dropped_citations: dropped,
    insight_updates: updates,
  });
});
