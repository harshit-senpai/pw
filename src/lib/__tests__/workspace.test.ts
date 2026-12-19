import { describe, expect, it } from "vitest";
import { applyInsightUpdate, EMPTY_WORKSPACE, reducer } from "../workspace";
import { analysedWorkspace, ev, insight, story, update } from "./fixtures";

const base = insight("I1", ["E1"], { confidence: "high", dropped_citations: ["E9"] });

describe("applyInsightUpdate", () => {
  it("revises title, claim, confidence and citations, and marks it revised", () => {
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
      dropped_citations: [],
    });
  });

  it("keeps old values where a revision leaves them out", () => {
    const [out] = applyInsightUpdate([base], update("revise", { revised_claim: "  " }));
    expect(out).toMatchObject({ title: base.title, claim: base.claim, confidence: "high", evidence_ids: ["E1"] });
  });

  it("withdraws and keeps, leaving other insights untouched", () => {
    const other = insight("I2");
    expect(applyInsightUpdate([base, other], update("withdraw"))[0].status).toBe("withdrawn");
    expect(applyInsightUpdate([base, other], update("keep"))).toEqual([base, other]);
    expect(applyInsightUpdate([base, other], update("withdraw"))[1]).toBe(other);
  });
});

describe("reducer", () => {
  const withStory = analysedWorkspace({
    story: { story: story(), tone: "warm", audience: "" },
    plan: { theme: "", rationale: "", goals: [], stop_doing: [], capacity_check: "", total_hours: 0, preferences: { hoursPerWeek: 6, priorities: "", constraints: "" } },
  });

  it("marks evidence stale when sources change, and fresh when evidence is rebuilt", () => {
    const changed = reducer(withStory, { type: "setSources", sources: [] });
    expect(changed.evidenceStale).toBe(true);
    expect(changed.analysis).not.toBeNull(); // nothing is thrown away until the user re-reads
    expect(reducer(changed, { type: "setEvidence", evidence: [ev("E1")] }).evidenceStale).toBe(false);
  });

  it("new evidence clears everything derived from the old evidence", () => {
    const s = reducer(withStory, { type: "setEvidence", evidence: [] });
    expect([s.analysis, s.plan, s.story, s.chat]).toEqual([null, null, null, []]);
  });

  it("a new analysis clears the chat, plan and story built on the old one", () => {
    const s = reducer(withStory, { type: "setAnalysis", analysis: withStory.analysis! });
    expect([s.plan, s.story, s.chat]).toEqual([null, null, []]);
    expect(s.evidence).toBe(withStory.evidence);
  });

  it("changing privacy invalidates only the story", () => {
    for (const action of [
      { type: "toggleEvidencePrivate", id: "E1" },
      { type: "setSourcePrivate", sourceId: "S1", private: true },
      { type: "toggleInsightPrivate", id: "I1" },
    ] as const) {
      const s = reducer(withStory, action);
      expect(s.story).toBeNull();
      expect(s.plan).toBe(withStory.plan);
    }
    expect(reducer(withStory, { type: "toggleEvidencePrivate", id: "E1" }).evidence[0].private).toBe(true);
  });

  it("applying an update changes the insight and records the resolution", () => {
    const s = reducer(withStory, { type: "applyUpdate", messageId: "m1", update: update("withdraw") });
    expect(s.analysis!.insights[0].status).toBe("withdrawn");
    expect(s.chat[0].resolved).toEqual({ I1: "applied" });
    expect(s.story).toBeNull();
  });

  it("dismissing an update leaves insights alone", () => {
    const s = reducer(withStory, { type: "dismissUpdate", messageId: "m1", insightId: "I1" });
    expect(s.analysis).toBe(withStory.analysis);
    expect(s.chat[0].resolved).toEqual({ I1: "dismissed" });
  });

  it("insight actions are ignored before any analysis", () => {
    expect(reducer(EMPTY_WORKSPACE, { type: "toggleInsightPrivate", id: "I1" })).toBe(EMPTY_WORKSPACE);
  });

  it("reset empties the workspace", () => {
    expect(reducer(withStory, { type: "reset" })).toBe(EMPTY_WORKSPACE);
  });
});
