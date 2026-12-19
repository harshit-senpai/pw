import { describe, expect, it } from "vitest";
import { LIMITS } from "../constants";
import { parseSources } from "../parse-sources";
import { SAMPLE_SOURCES } from "../sample";

describe("parseSources", () => {
  it("parses in place where Web Workers are unavailable (as in Node)", async () => {
    expect(typeof Worker).toBe("undefined");
    const evidence = await parseSources(SAMPLE_SOURCES);
    expect(evidence[0].id).toBe("E1");
    expect(evidence.length).toBeGreaterThan(80);
  });

  it("keeps the 413 status on oversized input", async () => {
    const content = `date,text\n${Array.from({ length: 400 }, (_, i) => `2026-01-01,${"x".repeat(1400)} ${i}`).join("\n")}`;
    expect(content.length).toBeGreaterThan(LIMITS.evidenceChars);
    await expect(parseSources([{ name: "big.csv", content }])).rejects.toMatchObject({ status: 413 });
  });
});
