import { describe, expect, it } from "vitest";
import type { Insight } from "../schemas";
import { applyInsightUpdate, EMPTY_WORKSPACE, loadWorkspace, reducer } from "../workspace";

const base: Insight = {
  id: "I1",
  kind: "drain",
  title: "Meetings ate May",
  claim: "Original claim",
  evidence_ids: ["E1"],
  confidence: "high",
  evidence_note: "note",
  private: false,
  status: "original",
  dropped_citations: [],
};

const update = (action: "keep" | "revise" | "withdraw", extra = {}) => ({
  insight_id: "I1",
  action,
  reason: "Because the user explained the context",
  revised_title: null,
  revised_claim: null,
  revised_confidence: null,
  evidence_ids: [],
  ...extra,
});

describe("applyInsightUpdate", () => {
  it("revises title, claim and confidence and marks it revised", () => {
    const [out] = applyInsightUpdate(
      [base],
      update("revise", { revised_title: "New title", revised_claim: "New claim", revised_confidence: "low", evidence_ids: ["E2"] }),
    );
    expect(out).toMatchObject({
      title: "New title",
      claim: "New claim",
      confidence: "low",
      evidence_ids: ["E2"],
      status: "revised",
      evidence_note: "Because the user explained the context",
    });
  });

  it("keeps old values where a revision leaves them out", () => {
    const [out] = applyInsightUpdate([base], update("revise", { revised_claim: "  " }));
    expect(out).toMatchObject({ title: base.title, claim: base.claim, confidence: "high", evidence_ids: ["E1"] });
  });

  it("withdraws and keeps", () => {
    expect(applyInsightUpdate([base], update("withdraw"))[0].status).toBe("withdrawn");
    expect(applyInsightUpdate([base], update("keep"))[0]).toEqual(base);
  });
});

describe("reducer", () => {
  const withAnalysis = {
    ...EMPTY_WORKSPACE,
    evidence: [{ id: "E1", sourceId: "S1", sourceName: "a.md", kind: "journal" as const, date: null, text: "x", private: false }],
    analysis: { headline: "", overview: "", gaps: [], insights: [base], months: [], createdAt: "" },
    chat: [{ id: "m1", role: "assistant" as const, content: "hi" }],
  };

  it("new evidence clears everything derived from the old evidence", () => {
    const s = reducer(withAnalysis, { type: "setEvidence", evidence: [], coverage: { months: [], undated: 0, total: 0 } });
    expect(s.analysis).toBeNull();
    expect(s.chat).toEqual([]);
  });

  it("changing privacy invalidates the story", () => {
    const withStory = { ...withAnalysis, story: { story: { title: "", subtitle: "", sections: [], by_the_numbers: [], closing: "" }, excluded: { evidence: 0, insights: 0, months: 0 }, tone: "warm" as const, audience: "" } };
    expect(reducer(withStory, { type: "toggleEvidencePrivate", id: "E1" }).story).toBeNull();
    expect(reducer(withStory, { type: "toggleInsightPrivate", id: "I1" }).story).toBeNull();
  });

  it("applying an update records the resolution on the message", () => {
    const s = reducer(withAnalysis, { type: "applyUpdate", messageId: "m1", update: update("withdraw") });
    expect(s.analysis!.insights[0].status).toBe("withdrawn");
    expect(s.chat[0].resolved).toEqual({ I1: "applied" });
  });
});

describe("loadWorkspace", () => {
  it("falls back to empty on bad or old data", () => {
    expect(loadWorkspace(null)).toBe(EMPTY_WORKSPACE);
    expect(loadWorkspace("{nope")).toBe(EMPTY_WORKSPACE);
    expect(loadWorkspace(JSON.stringify({ version: 0 }))).toBe(EMPTY_WORKSPACE);
  });
});
