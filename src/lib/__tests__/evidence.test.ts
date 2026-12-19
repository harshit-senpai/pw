import { describe, expect, it } from "vitest";
import {
  activeInsights,
  buildSearchIndex,
  buildShareableContext,
  citationsInText,
  computeCoverage,
  mapStrings,
  searchEvidence,
  splitCitations,
  stripCitations,
  stripMarkdown,
  summariseSources,
  validateCitations,
} from "../evidence";
import { formatEvidence } from "../prompts";
import { ev, insight, month } from "./fixtures";

describe("computeCoverage", () => {
  it("fills empty months and flags thin ones", () => {
    const c = computeCoverage([ev("E1", "2026-01-02"), ev("E2", "2026-01-05"), ev("E3", "2026-01-09"), ev("E4", "2026-03"), ev("E5", null)]);
    expect(c.months).toEqual([
      { month: "2026-01", count: 3, thin: false },
      { month: "2026-02", count: 0, thin: true },
      { month: "2026-03", count: 1, thin: true },
    ]);
    expect(c.undated).toBe(1);
    expect(c.total).toBe(5);
  });

  it("handles year boundaries and empty input", () => {
    expect(computeCoverage([ev("E1", "2025-12-30"), ev("E2", "2026-01-02")]).months.map((m) => m.month)).toEqual(["2025-12", "2026-01"]);
    expect(computeCoverage([])).toEqual({ months: [], undated: 0, total: 0 });
  });
});

describe("citations", () => {
  it("keeps real ids, normalises and dedupes them, and reports invented ones", () => {
    expect(validateCitations(["E1", " e1 ", "E9", "E2"], new Set(["E1", "E2"]))).toEqual({
      valid: ["E1", "E2"],
      dropped: ["E9"],
    });
  });

  it("finds citations in order of first mention", () => {
    expect(citationsInText("Busy [E3] and [E4, E5], again [E3].")).toEqual(["E3", "E4", "E5"]);
  });

  it("splits text into plain runs and citation groups", () => {
    expect(splitCitations("Busy [E3] and [E4, E5].")).toEqual([
      { text: "Busy " },
      { ids: ["E3"] },
      { text: " and " },
      { ids: ["E4", "E5"] },
      { text: "." },
    ]);
    expect(splitCitations("No citations")).toEqual([{ text: "No citations" }]);
  });

  it("strips citation markers and the space before them", () => {
    expect(stripCitations("Busy [E3] and tired [E4, E5].\n\nNext.")).toBe("Busy and tired.\n\nNext.");
  });
});

describe("text helpers", () => {
  it("removes Markdown bold", () => {
    expect(stripMarkdown("A **big** and __bold__ claim, 2 * 3 = 6")).toBe("A big and bold claim, 2 * 3 = 6");
  });

  it("maps every string in a nested value without touching other types", () => {
    const value = { a: "x", b: [1, "y", { c: "z", d: null, e: true }] };
    expect(mapStrings(value, (s) => s.toUpperCase())).toEqual({ a: "X", b: [1, "Y", { c: "Z", d: null, e: true }] });
  });
});

describe("activeInsights", () => {
  it("leaves out withdrawn insights", () => {
    const list = [insight("I1"), insight("I2", [], { status: "withdrawn" }), insight("I3", [], { status: "revised" })];
    expect(activeInsights(list).map((i) => i.id)).toEqual(["I1", "I3"]);
  });
});

describe("buildShareableContext (privacy boundary)", () => {
  const evidence = [ev("E1", "2026-01-01"), ev("E2", "2026-02-01", true), ev("E3", "2026-03-01")];
  const insights = [
    insight("I1", ["E1"]),
    insight("I2", ["E1", "E2"]),
    insight("I3", ["E3"], { private: true }),
    insight("I4", ["E3"], { status: "withdrawn" }),
    insight("I5", ["E3"], { status: "revised" }),
  ];
  const months = [month("2026-01", ["E1"]), month("2026-02", ["E2"])];

  it("removes private evidence and everything derived from it", () => {
    const ctx = buildShareableContext(evidence, insights, months);
    expect(ctx.evidence.map((e) => e.id)).toEqual(["E1", "E3"]);
    expect(ctx.insights.map((i) => i.id)).toEqual(["I1", "I5"]);
    expect(ctx.months.map((m) => m.month)).toEqual(["2026-01"]);
    expect(ctx.excluded).toEqual({ evidence: 1, insights: 3, months: 1 });
  });

  it("never lets private text through", () => {
    const secret = [ev("E1", null, true, "my private diagnosis"), ev("E2", null)];
    const ctx = buildShareableContext(secret, [], []);
    expect(formatEvidence(ctx.evidence)).not.toContain("diagnosis");
  });
});

describe("evidence search", () => {
  const evidence = [ev("E1", "2026-03-02", false, "Long DAY at the studio"), ev("E2", "2026-04-01", true, "Therapy"), ev("E12", null, false, "x")];
  const index = buildSearchIndex(evidence);

  it("matches text case-insensitively, exact ids and date prefixes", () => {
    expect(searchEvidence(index, "day").map((e) => e.id)).toEqual(["E1"]);
    expect(searchEvidence(index, "e1").map((e) => e.id)).toEqual(["E1"]);
    expect(searchEvidence(index, "2026-04").map((e) => e.id)).toEqual(["E2"]);
    expect(searchEvidence(index, "  ").map((e) => e.id)).toEqual(["E1", "E2", "E12"]);
  });

  it("can show private items only", () => {
    expect(searchEvidence(index, "", true).map((e) => e.id)).toEqual(["E2"]);
  });
});

describe("summariseSources", () => {
  it("counts items and privacy per source in one pass", () => {
    const evidence = [
      { ...ev("E1"), sourceName: "a.md", sourceId: "S1", private: true },
      { ...ev("E2"), sourceName: "b.csv", sourceId: "S2" },
      { ...ev("E3"), sourceName: "a.md", sourceId: "S1", private: true },
    ];
    const summary = summariseSources(evidence);
    expect(summary.get("a.md")).toEqual({ sourceId: "S1", count: 2, allPrivate: true });
    expect(summary.get("b.csv")).toEqual({ sourceId: "S2", count: 1, allPrivate: false });
  });
});
