import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/**
 * Single place where the app talks to Claude. Every call returns schema-validated
 * JSON so the UI never has to trust free-form model text.
 */

const MODEL = process.env.YIR_MODEL || "claude-opus-5-5";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Credentials come from ANTHROPIC_API_KEY (or an `ant auth login` profile); never from the browser.
  client ??= new Anthropic({ maxRetries: 2, timeout: 5 * 60 * 1000 });
  return client;
}

export class AiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

type Effort = "low" | "medium" | "high";

export interface StructuredCall<S extends z.ZodType> {
  system: string;
  /** Large, stable context (the evidence). Cached so follow-up questions are fast and cheap. */
  context?: string;
  /** The per-request part: question, history, preferences. */
  task: string;
  schema: S;
  effort: Effort;
  maxTokens?: number;
}

export async function callStructured<S extends z.ZodType>(call: StructuredCall<S>): Promise<z.infer<S>> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (call.context) {
    content.push({ type: "text", text: call.context, cache_control: { type: "ephemeral" } });
  }
  content.push({ type: "text", text: call.task });

  let message: Anthropic.Beta.BetaMessage;
  try {
    const stream = getClient().beta.messages.stream({
      model: MODEL,
      max_tokens: call.maxTokens ?? 32000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content }],
      output_config: { effort: call.effort, format: betaZodOutputFormat(call.schema) },
    });
    message = await stream.finalMessage();
  } catch (error) {
    throw toAiError(error);
  }

  if (message.stop_reason === "refusal") {
    throw new AiError("The model declined this request. Try rephrasing, or remove the sensitive part of the data.", 422);
  }
  if (message.stop_reason === "max_tokens") {
    throw new AiError("The response was too long to finish. Try fewer sources or a narrower question.", 502);
  }

  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiError("The model returned an unreadable response. Please try again.", 502);
  }
  const parsed = call.schema.safeParse(json);
  if (!parsed.success) {
    throw new AiError("The model returned an unexpected shape. Please try again.", 502);
  }
  return parsed.data;
}

function toAiError(error: unknown): AiError {
  if (error instanceof Anthropic.AuthenticationError) {
    return new AiError("The server's Anthropic credentials are missing or invalid. Set ANTHROPIC_API_KEY and restart.", 503);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AiError("The AI service is busy. Wait a moment and try again.", 429);
  }
  if (error instanceof Anthropic.BadRequestError) {
    console.error("Anthropic bad request:", error.message);
    return new AiError("The AI service rejected the request. Try fewer or smaller sources.", 400);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AiError("Could not reach the AI service. Check the server's network connection.", 503);
  }
  if (error instanceof Anthropic.APIError) {
    console.error("Anthropic API error:", error.status, error.message);
    return new AiError("The AI service had a problem. Please try again.", 502);
  }
  if (error instanceof Error && /credential|api key|apiKey/i.test(error.message)) {
    return new AiError("No Anthropic credentials are configured on the server. Set ANTHROPIC_API_KEY and restart.", 503);
  }
  console.error("Unexpected AI error:", error);
  return new AiError("Something went wrong while analysing. Please try again.", 500);
}
