import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaMessageStream } from "@anthropic-ai/sdk/lib/BetaMessageStream";
import type { z } from "zod";
import { AppError } from "./errors";
import { mapStrings, stripMarkdown } from "./evidence";

/**
 * Single place where the app talks to Claude. Every call returns schema-validated
 * JSON so the UI never has to trust free-form model text.
 */

const MODEL = process.env.YIR_MODEL || "claude-opus-5-5";

/**
 * Routes may run for 300 s (`maxDuration`). One deadline covers every attempt,
 * retries included, so no generation is paid for after the function has been stopped.
 */
export const DEADLINE_MS = 290_000;

let client: Anthropic | null = null;
function getClient(): Anthropic {
  // Credentials come from ANTHROPIC_API_KEY (or an `ant auth login` profile); never from the browser.
  client ??= new Anthropic({ maxRetries: 2 });
  return client;
}

/** zod-to-JSON-Schema conversion runs once per schema, not on every request. */
const formats = new WeakMap<z.ZodType, unknown>();
function formatFor<S extends z.ZodType>(schema: S) {
  let format = formats.get(schema) as ReturnType<typeof betaZodOutputFormat<S>> | undefined;
  if (!format) {
    format = betaZodOutputFormat(schema);
    formats.set(schema, format);
  }
  return format;
}

export interface StructuredCall<S extends z.ZodType> {
  system: string;
  /** Large, stable context (the evidence). Cached so follow-up questions are fast and cheap. */
  context?: string;
  /** The per-request part: question, history, preferences. */
  task: string;
  schema: S;
  effort: "low" | "medium" | "high";
  maxTokens?: number;
  /** The incoming request's signal: when the browser goes away, generation stops too. */
  signal?: AbortSignal;
}

export async function callStructured<S extends z.ZodType>(call: StructuredCall<S>): Promise<z.infer<S>> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (call.context) {
    content.push({ type: "text", text: call.context, cache_control: { type: "ephemeral" } });
  }
  content.push({ type: "text", text: call.task });

  const deadline = AbortSignal.timeout(DEADLINE_MS);
  const signal = call.signal ? AbortSignal.any([call.signal, deadline]) : deadline;

  let stream: BetaMessageStream<z.infer<S>> | undefined;
  let message: Awaited<ReturnType<BetaMessageStream<z.infer<S>>["finalMessage"]>>;
  try {
    stream = getClient().beta.messages.stream(
      {
        model: MODEL,
        max_tokens: call.maxTokens ?? 32000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
        output_config: { effort: call.effort, format: formatFor(call.schema) },
      },
      { signal },
    );
    // The SDK parses and validates the structured output itself when the stream ends.
    message = await stream.finalMessage();
  } catch (error) {
    // A refused or cut-off reply is not valid JSON, so it surfaces here as a parse error.
    throw stopReasonError(stream?.currentMessage?.stop_reason) ?? toAiError(error, call.signal);
  }

  const stopped = stopReasonError(message.stop_reason);
  if (stopped) throw stopped;
  if (message.parsed_output == null) {
    throw new AppError("The model returned an unreadable response. Please try again.", 502);
  }
  // Prompts ask for plain text; this enforces it once for every screen.
  return mapStrings(message.parsed_output, stripMarkdown);
}

export function stopReasonError(reason: string | null | undefined): AppError | null {
  if (reason === "refusal") {
    return new AppError("The model declined this request. Try rephrasing, or remove the sensitive part of the data.", 422);
  }
  if (reason === "max_tokens") {
    return new AppError("The response was too long to finish. Try fewer sources or a narrower question.", 502);
  }
  return null;
}

export function toAiError(error: unknown, clientSignal?: AbortSignal): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Anthropic.APIUserAbortError) {
    return clientSignal?.aborted
      ? new AppError("The request was cancelled.", 499)
      : new AppError("The analysis took too long. Try fewer sources or a narrower question.", 504);
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return new AppError("The server's Anthropic credentials are missing or invalid. Set ANTHROPIC_API_KEY and restart.", 503);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new AppError("The AI service is busy. Wait a moment and try again.", 429);
  }
  if (error instanceof Anthropic.BadRequestError) {
    console.error("Anthropic bad request:", error.message);
    return new AppError("The AI service rejected the request. Try fewer or smaller sources.", 400);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new AppError("Could not reach the AI service. Check the server's network connection.", 503);
  }
  if (error instanceof Anthropic.APIError) {
    console.error("Anthropic API error:", error.status, error.message);
    return new AppError("The AI service had a problem. Please try again.", 502);
  }
  if (error instanceof Anthropic.AnthropicError && /structured output/i.test(error.message)) {
    return new AppError("The model returned an unreadable response. Please try again.", 502);
  }
  if (error instanceof Error && /credential|api key|apiKey/i.test(error.message)) {
    return new AppError("No Anthropic credentials are configured on the server. Set ANTHROPIC_API_KEY and restart.", 503);
  }
  console.error("Unexpected AI error:", error);
  return new AppError("Something went wrong while analysing. Please try again.", 500);
}
