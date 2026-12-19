import { callStructured } from "@/lib/ai";
import { AppError } from "@/lib/errors";
import { groundAnswer } from "@/lib/grounding";
import { route } from "@/lib/http";
import { ASK_SYSTEM, askTask, formatEvidence } from "@/lib/prompts";
import { AskOutput, AskRequest, type AskResponse } from "@/lib/schemas";

export const maxDuration = 300;

/** Answers questions about the year and handles challenges to individual insights. */
export const POST = route({ scope: "ask", limit: 20, body: AskRequest }, async (body, request) => {
  const challenge = body.challengeInsightId ? body.insights.find((i) => i.id === body.challengeInsightId) : undefined;
  if (body.challengeInsightId && !challenge) throw new AppError("That insight no longer exists.", 404);

  const result = await callStructured({
    system: ASK_SYSTEM,
    // Byte-identical on every question, so follow-ups read the evidence from the prompt cache.
    context: formatEvidence(body.evidence),
    task: askTask({ insights: body.insights, history: body.history, question: body.question, challenge }),
    schema: AskOutput,
    effort: "low",
    maxTokens: 16000,
    signal: request.signal,
  });
  return groundAnswer(result, body.evidence, body.insights) satisfies AskResponse;
});
