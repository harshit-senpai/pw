import { afterEach, describe, expect, it, vi } from "vitest";
import { postJson } from "../client";

afterEach(() => vi.unstubAllGlobals());

describe("postJson", () => {
  it("sends plain JSON and returns the parsed response", async () => {
    const fetch = vi.fn(async () => Response.json({ answer: "ok" }));
    vi.stubGlobal("fetch", fetch);
    await expect(postJson("/api/ask", { q: "why?" })).resolves.toEqual({ answer: "ok" });
    expect(fetch).toHaveBeenCalledWith("/api/ask", expect.objectContaining({ body: '{"q":"why?"}', headers: { "content-type": "application/json" } }));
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
