import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

// Replace only the network call; the SDK's real error classes stay, so error mapping is tested as written.
const stream = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic extends actual.default {
    constructor() {
      super({ apiKey: "test-key" });
      (this as unknown as { beta: unknown }).beta = { messages: { stream } };
    }
  }
  return { ...actual, default: FakeAnthropic };
});

const { callStructured } = await import("../ai");
const { AppError } = await import("../errors");

const Schema = z.object({ headline: z.string() });
const call = (extra = {}) =>
  callStructured({ system: "sys", context: "<evidence_set/>", task: "go", schema: Schema, effort: "low", ...extra });

/** A stream whose final message resolves, or rejects with `error` after streaming `snapshot`. */
function respond(opts: { message?: object; error?: unknown; snapshot?: object }) {
  stream.mockReturnValueOnce({
    finalMessage: () => (opts.error ? Promise.reject(opts.error) : Promise.resolve(opts.message)),
    currentMessage: opts.snapshot,
  });
}

const parseError = () => new Anthropic.AnthropicError("Failed to parse structured output: SyntaxError");

async function expectAppError(promise: Promise<unknown>, status: number, message?: RegExp) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AppError);
  expect((error as InstanceType<typeof AppError>).status).toBe(status);
  if (message) expect((error as Error).message).toMatch(message);
}

beforeEach(() => stream.mockReset());

describe("callStructured", () => {
  it("returns the SDK's parsed output, with Markdown removed", async () => {
    respond({ message: { stop_reason: "end_turn", parsed_output: { headline: "A **big** year" } } });
    await expect(call()).resolves.toEqual({ headline: "A big year" });
  });

  it("caches the evidence and system prompt, and sends the caller's signal", async () => {
    respond({ message: { stop_reason: "end_turn", parsed_output: { headline: "x" } } });
    const controller = new AbortController();
    await call({ signal: controller.signal });
    const [params, options] = stream.mock.calls[0];
    expect(params.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(params.messages[0].content[0]).toMatchObject({ text: "<evidence_set/>", cache_control: { type: "ephemeral" } });
    expect(params.messages[0].content[1].cache_control).toBeUndefined();
    expect(options.signal).toBeInstanceOf(AbortSignal);
    controller.abort();
    expect(options.signal.aborted).toBe(true);
  });

  it("builds each output format once", async () => {
    respond({ message: { stop_reason: "end_turn", parsed_output: { headline: "x" } } });
    respond({ message: { stop_reason: "end_turn", parsed_output: { headline: "y" } } });
    await call();
    await call();
    expect(stream.mock.calls[0][0].output_config.format).toBe(stream.mock.calls[1][0].output_config.format);
  });

  it("explains a refusal, even though it surfaces as a parse error", async () => {
    respond({ error: parseError(), snapshot: { stop_reason: "refusal" } });
    await expectAppError(call(), 422, /declined/);
  });

  it("explains a reply cut off at the token limit", async () => {
    respond({ error: parseError(), snapshot: { stop_reason: "max_tokens" } });
    await expectAppError(call(), 502, /too long/);
  });

  it("reports unreadable output", async () => {
    respond({ error: parseError(), snapshot: { stop_reason: "end_turn" } });
    await expectAppError(call(), 502, /unreadable/);
    respond({ message: { stop_reason: "end_turn", parsed_output: null } });
    await expectAppError(call(), 502, /unreadable/);
  });

  it("maps API errors to clear statuses", async () => {
    respond({ error: new Anthropic.RateLimitError(429, {}, "busy", new Headers()) });
    await expectAppError(call(), 429);
    respond({ error: new Anthropic.AuthenticationError(401, {}, "bad key", new Headers()) });
    await expectAppError(call(), 503, /credentials/);
  });

  it("tells a cancelled request apart from one that ran out of time", async () => {
    const controller = new AbortController();
    controller.abort();
    respond({ error: new Anthropic.APIUserAbortError() });
    await expectAppError(call({ signal: controller.signal }), 499);
    respond({ error: new Anthropic.APIUserAbortError() });
    await expectAppError(call(), 504, /too long/);
  });
});
