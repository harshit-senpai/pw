import { describe, expect, it } from "vitest";
import { groundAnalysis, groundAnswer, groundClaim, groundPlan } from "../grounding";
import type { Analysis, AskOutput, Plan } from "../schemas";
import { ev, insight, month, update } from "./fixtures";

const known = new Set(["E1", "E2", "E3"]);

describe("groundClaim", () => {
  it("keeps well-supported confidence", () => {
    expect(groundClaim({ evidence_ids: ["E1", "E2"], confidence: "high", note: "n" }, known)).toEqual({
      evidence_ids: ["E1", "E2"],
      dropped: [],
      confidence: "high",
      note: "n",
    });
  });

  it("drops to low and says so when nothing valid is cited", () => {
    const g = groundClaim({ evidence_ids: ["E99"], confidence: "high", note: "Strong." }, known);
    expect(g).toMatchObject({ evidence_ids: [], dropped: ["E99"], confidence: "low" });
    expect(g.note).toBe("No valid evidence was cited for this. Strong.");
  });

  it("lowers one level when some citations are invented", () => {
    expect(groundClaim({ evidence_ids: ["E1", "E7"], confidence: "high" }, known).confidence).toBe("medium");
    expect(groundClaim({ evidence_ids: ["E1", "E7"], confidence: "medium" }, known).confidence).toBe("low");
  });

  it("never calls a single item strong evidence", () => {
    const g = groundClaim({ evidence_ids: ["E1"], confidence: "high" }, known);
    expect(g.confidence).toBe("medium");
    expect(g.note).toBe("Rests on a single item.");
  });
});

describe("groundAnalysis", () => {
  const analysis: Analysis = {
    headline: "h",
    overview: "o",
    gaps: [],
    insights: [
      { kind: "pattern", title: "A", claim: "a", evidence_ids: ["E1", "E2"], confidence: "high", evidence_note: "" },
      { kind: "drain", title: "B", claim: "b", evidence_ids: ["E99"], confidence: "high", evidence_note: "n" },
    ],
    months: [month("2026-02", ["E2"]), month("bad", ["E1"]), month("2026-01", ["E50"])],
  };
  const evidence = [ev("E1", "2026-01-01"), ev("E2", "2026-02-01")];

  it("numbers insights, sets user state, and grounds each one", () => {
    const { insights } = groundAnalysis(analysis, evidence);
    expect(insights.map((i) => [i.id, i.confidence, i.status, i.private])).toEqual([
      ["I1", "high", "original", false],
      ["I2", "low", "original", false],
    ]);
    expect(insights[1].dropped_citations).toEqual(["E99"]);
  });

  it("drops malformed months, sorts them, and grounds them with the same rules", () => {
    const { months } = groundAnalysis(analysis, evidence);
    expect(months.map((m) => [m.month, m.confidence])).toEqual([
      ["2026-01", "low"],
      ["2026-02", "medium"],
    ]);
  });
});

describe("groundAnswer", () => {
  const evidence = [ev("E1"), ev("E2")];
  const insights = [insight("I1"), insight("I2")];
  const answer = (extra: Partial<AskOutput> = {}): AskOutput => ({
    answer: "May was hardest [E1, E2], see also [E9].",
    confidence: "high",
    evidence_note: "n",
    insight_updates: [],
    ...extra,
  });

  it("reads citations from the answer text so the two cannot disagree", () => {
    const r = groundAnswer(answer(), evidence, insights);
    expect(r.evidence_ids).toEqual(["E1", "E2"]);
    expect(r.confidence).toBe("medium"); // one invented citation lowers it
  });

  it("marks answers with no valid citation as thin", () => {
    expect(groundAnswer(answer({ answer: "No idea." }), evidence, insights).confidence).toBe("low");
  });

  it("drops updates for unknown insights and grounds revisions", () => {
    const r = groundAnswer(
      answer({
        insight_updates: [
          update("revise", { insight_id: "I1", revised_confidence: "high", evidence_ids: ["E9"] }),
          update("withdraw", { insight_id: "I7" }),
          update("keep", { insight_id: "I2", evidence_ids: ["e2", "E5"] }),
        ],
      }),
      evidence,
      insights,
    );
    expect(r.insight_updates.map((u) => u.insight_id)).toEqual(["I1", "I2"]);
    expect(r.insight_updates[0]).toMatchObject({ revised_confidence: "low", evidence_ids: [] });
    expect(r.insight_updates[1].evidence_ids).toEqual(["E2"]);
  });
});

describe("groundPlan", () => {
  const goal = (hours: number, links: string[]) => ({
    title: `Goal ${hours}`,
    why: "",
    linked_insight_ids: links,
    milestones: [],
    weekly_habit: "",
    hours_per_week: hours,
    risk: "",
    guardrail: "",
  });
  const plan: Plan = { theme: "t", rationale: "r", goals: [goal(2.25, ["I1", "I2", "I9"]), goal(3, [])], stop_doing: [], capacity_check: "" };

  it("keeps links only to standing insights and totals the hours", () => {
    const r = groundPlan(plan, [insight("I1"), insight("I2", [], { status: "withdrawn" })]);
    expect(r.goals[0].linked_insight_ids).toEqual(["I1"]);
    expect(r.total_hours).toBe(5.3);
  });
});
