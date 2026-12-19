import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPRESS_OVER_CHARS, encodeBody, postJson } from "../client";
import { BODY_ENCODING_HEADER } from "../constants";

const gunzip = async (blob: Blob) => new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text();

afterEach(() => vi.unstubAllGlobals());

describe("encodeBody", () => {
  it("sends small bodies as plain JSON", async () => {
    const { body, headers } = await encodeBody({ question: "why?" });
    expect(body).toBe('{"question":"why?"}');
    expect(headers[BODY_ENCODING_HEADER]).toBeUndefined();
  });

  it("gzips large bodies, several times smaller, and they decode back exactly", async () => {
    const payload = { evidence: Array.from({ length: 800 }, (_, i) => ({ id: `E${i}`, text: `Long day at the studio, ran 5k after work. Entry ${i}.` })) };
    const json = JSON.stringify(payload);
    expect(json.length).toBeGreaterThan(COMPRESS_OVER_CHARS);
    const { body, headers } = await encodeBody(payload);
    expect(headers[BODY_ENCODING_HEADER]).toBe("gzip");
    expect((body as Blob).size).toBeLessThan(json.length / 4);
    expect(await gunzip(body as Blob)).toBe(json);
  });
});

describe("postJson", () => {
  it("returns the parsed response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ answer: "ok" })));
    await expect(postJson("/api/ask", {})).resolves.toEqual({ answer: "ok" });
  });

  it("surfaces the server's error message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "Too many requests." }, { status: 429 })));
    await expect(postJson("/api/ask", {})).rejects.toThrow("Too many requests.");
  });

  it("explains a network failure, but lets a cancellation through unchanged", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(postJson("/api/ask", {})).rejects.toThrow(/Could not reach the server/);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("aborted", "AbortError"))));
    await expect(postJson("/api/ask", {})).rejects.toMatchObject({ name: "AbortError" });
  });
});
