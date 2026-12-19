import { describe, expect, it } from "vitest";
import { LIMITS } from "../constants";
import { isParseRequest } from "../parse-protocol";

const ok = { id: 1, sources: [{ name: "journal.md", content: "## 2026-01-01\nRan 5k." }] };

describe("isParseRequest (worker input check)", () => {
  it("accepts a well-formed request", () => {
    expect(isParseRequest(ok)).toBe(true);
  });

  it.each([
    ["nothing", null],
    ["a string", "sources"],
    ["a missing id", { sources: ok.sources }],
    ["a fractional id", { ...ok, id: 1.5 }],
    ["no sources", { id: 1, sources: [] }],
    ["too many sources", { id: 1, sources: Array.from({ length: LIMITS.sources + 1 }, (_, i) => ({ name: `${i}.md`, content: "x" })) }],
    ["a source without a name", { id: 1, sources: [{ name: "", content: "x" }] }],
    ["a non-text source", { id: 1, sources: [{ name: "a.md", content: 42 }] }],
    ["an oversized source", { id: 1, sources: [{ name: "a.md", content: "x".repeat(LIMITS.sourceChars + 1) }] }],
  ])("rejects %s", (_, data) => {
    expect(isParseRequest(data)).toBe(false);
  });
});
