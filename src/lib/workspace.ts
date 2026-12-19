import type { Tone } from "./constants";
import type { Source } from "./ingest";
import type { AnalyzeResponse, AskResponse, EvidenceItem, Insight, InsightUpdate, PlanResponse, Preferences, Story } from "./schemas";

/**
 * Everything the user has built lives in the browser. The server is stateless: each
 * request carries the evidence it needs, and nothing is stored there. Values that
 * can be computed from this state (coverage, the shareable preview) are not stored.
 */

export type AnalysisState = AnalyzeResponse;

export type Resolution = "applied" | "dismissed";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Present on assistant messages. */
  result?: AskResponse;
  /** Present on user messages that challenged an insight. */
  challengeInsightId?: string;
  /** Update decisions the user has made, by insight id. */
  resolved?: Record<string, Resolution>;
}

export interface PlanState extends PlanResponse {
  preferences: Preferences;
}

export interface StoryState {
  story: Story;
  tone: Tone;
  audience: string;
}

export interface Workspace {
  version: 1;
  sources: Source[];
  evidence: EvidenceItem[];
  /** True when sources changed after the evidence was last built from them. */
  evidenceStale: boolean;
  analysis: AnalysisState | null;
  chat: ChatMessage[];
  plan: PlanState | null;
  story: StoryState | null;
}

export const EMPTY_WORKSPACE: Workspace = {
  version: 1,
  sources: [],
  evidence: [],
  evidenceStale: false,
  analysis: null,
  chat: [],
  plan: null,
  story: null,
};

export type Action =
  | { type: "reset" }
  | { type: "setSources"; sources: Source[] }
  | { type: "setEvidence"; evidence: EvidenceItem[] }
  | { type: "toggleEvidencePrivate"; id: string }
  | { type: "setSourcePrivate"; sourceId: string; private: boolean }
  | { type: "setAnalysis"; analysis: AnalysisState }
  | { type: "toggleInsightPrivate"; id: string }
  | { type: "addChat"; message: ChatMessage }
  | { type: "clearChat" }
  | { type: "applyUpdate"; messageId: string; update: InsightUpdate }
  | { type: "dismissUpdate"; messageId: string; insightId: string }
  | { type: "setPlan"; plan: PlanState }
  | { type: "setStory"; story: StoryState };

/**
 * What each kind of change invalidates, in one place. New evidence renumbers items,
 * so everything built on the old set goes; a new analysis replaces the insights the
 * chat, plan and story were built on; privacy and insight edits change what the story
 * may contain.
 */
export const INVALIDATES = {
  evidence: { analysis: null, chat: [], plan: null, story: null },
  analysis: { chat: [], plan: null, story: null },
  shareable: { story: null },
} as const satisfies Record<string, Partial<Workspace>>;

export function reducer(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "reset":
      return EMPTY_WORKSPACE;
    case "setSources":
      return { ...state, sources: action.sources, evidenceStale: true };
    case "setEvidence":
      return { ...state, ...INVALIDATES.evidence, evidence: action.evidence, evidenceStale: false };
    case "toggleEvidencePrivate":
      return {
        ...state,
        ...INVALIDATES.shareable,
        evidence: state.evidence.map((e) => (e.id === action.id ? { ...e, private: !e.private } : e)),
      };
    case "setSourcePrivate":
      return {
        ...state,
        ...INVALIDATES.shareable,
        evidence: state.evidence.map((e) => (e.sourceId === action.sourceId ? { ...e, private: action.private } : e)),
      };
    case "setAnalysis":
      return { ...state, ...INVALIDATES.analysis, analysis: action.analysis };
    case "toggleInsightPrivate":
      return updateInsights(state, (insights) =>
        insights.map((i) => (i.id === action.id ? { ...i, private: !i.private } : i)),
      );
    case "addChat":
      return { ...state, chat: [...state.chat, action.message] };
    case "clearChat":
      return { ...state, chat: [] };
    case "applyUpdate": {
      const next = updateInsights(state, (insights) => applyInsightUpdate(insights, action.update));
      return { ...next, chat: markResolved(state.chat, action.messageId, action.update.insight_id, "applied") };
    }
    case "dismissUpdate":
      return { ...state, chat: markResolved(state.chat, action.messageId, action.insightId, "dismissed") };
    case "setPlan":
      return { ...state, plan: action.plan };
    case "setStory":
      return { ...state, story: action.story };
  }
}

function updateInsights(state: Workspace, change: (insights: Insight[]) => Insight[]): Workspace {
  if (!state.analysis) return state;
  return { ...state, ...INVALIDATES.shareable, analysis: { ...state.analysis, insights: change(state.analysis.insights) } };
}

function markResolved(chat: ChatMessage[], messageId: string, insightId: string, how: Resolution) {
  return chat.map((m) => (m.id === messageId ? { ...m, resolved: { ...m.resolved, [insightId]: how } } : m));
}

/** Applies a keep/revise/withdraw decision from a challenge to the stored insights. */
export function applyInsightUpdate(insights: Insight[], update: InsightUpdate): Insight[] {
  return insights.map((ins) => {
    if (ins.id !== update.insight_id) return ins;
    if (update.action === "withdraw") return { ...ins, status: "withdrawn" };
    if (update.action === "keep") return ins;
    return {
      ...ins,
      title: update.revised_title?.trim() || ins.title,
      claim: update.revised_claim?.trim() || ins.claim,
      confidence: update.revised_confidence ?? ins.confidence,
      evidence_ids: update.evidence_ids.length > 0 ? update.evidence_ids : ins.evidence_ids,
      evidence_note: update.reason,
      status: "revised",
      dropped_citations: [],
    };
  });
}
