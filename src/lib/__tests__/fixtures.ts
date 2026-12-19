import type { EvidenceItem, Insight, InsightUpdate, Month, Story } from "../schemas";
import { EMPTY_WORKSPACE, type Workspace } from "../workspace";

/** Shared builders, so each test states only what it is about. */

export const ev = (id: string, date: string | null = null, priv = false, text = `text ${id}`): EvidenceItem => ({
  id,
  sourceId: "S1",
  sourceName: "journal.md",
  kind: "journal",
  date,
  text,
  private: priv,
});

export const insight = (id: string, evidence_ids: string[] = ["E1"], extra: Partial<Insight> = {}): Insight => ({
  id,
  kind: "pattern",
  title: `Title ${id}`,
  claim: `Claim ${id}`,
  evidence_ids,
  confidence: "medium",
  evidence_note: "",
  private: false,
  status: "original",
  dropped_citations: [],
  ...extra,
});

export const month = (m: string, evidence_ids: string[] = [], extra: Partial<Month> = {}): Month => ({
  month: m,
  energy: "mixed",
  label: "label",
  why: "why",
  evidence_ids,
  confidence: "medium",
  ...extra,
});

export const update = (action: InsightUpdate["action"], extra: Partial<InsightUpdate> = {}): InsightUpdate => ({
  insight_id: "I1",
  action,
  reason: "Because the user explained the context",
  revised_title: null,
  revised_claim: null,
  revised_confidence: null,
  evidence_ids: [],
  ...extra,
});

export const story = (extra: Partial<Story> = {}): Story => ({
  title: "A year",
  subtitle: "sub",
  sections: [],
  by_the_numbers: [],
  closing: "end",
  ...extra,
});

/** A workspace with evidence, one analysed insight and a chat message. */
export const analysedWorkspace = (extra: Partial<Workspace> = {}): Workspace => ({
  ...EMPTY_WORKSPACE,
  sources: [{ name: "journal.md", content: "## 2026-01-01\nx" }],
  evidence: [ev("E1", "2026-01-01")],
  analysis: { headline: "h", overview: "o", gaps: [], insights: [insight("I1", ["E1"], { confidence: "high" })], months: [] },
  chat: [{ id: "m1", role: "assistant", content: "hi" }],
  ...extra,
});
