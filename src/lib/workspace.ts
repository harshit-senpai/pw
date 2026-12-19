import type { Coverage } from "./evidence";
import type { AskResult, Confidence, EvidenceItem, Insight, InsightUpdate, Month, Plan, Story } from "./schemas";

/**
 * Everything the user has built lives in the browser (localStorage). The server is
 * stateless: each request carries the evidence it needs, and nothing is stored there.
 */

export interface SourceDraft {
  name: string;
  content: string;
}

export interface AnalysisState {
  headline: string;
  overview: string;
  gaps: string[];
  insights: Insight[];
  months: Month[];
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** Present on assistant messages. */
  result?: AskResult & { dropped_citations: string[] };
  challengeInsightId?: string;
  /** Update ids the user has applied or dismissed. */
  resolved?: Record<string, "applied" | "dismissed">;
}

export interface PlanState extends Plan {
  total_hours: number;
  fits: boolean;
  preferences: { hoursPerWeek: number; priorities: string; constraints: string };
}

export interface StoryState {
  story: Story;
  excluded: { evidence: number; insights: number; months: number };
  tone: "warm" | "candid" | "playful" | "professional";
  audience: string;
}

export interface Workspace {
  version: 1;
  sources: SourceDraft[];
  evidence: EvidenceItem[];
  coverage: Coverage | null;
  analysis: AnalysisState | null;
  chat: ChatMessage[];
  plan: PlanState | null;
  story: StoryState | null;
}

export const EMPTY_WORKSPACE: Workspace = {
  version: 1,
  sources: [],
  evidence: [],
  coverage: null,
  analysis: null,
  chat: [],
  plan: null,
  story: null,
};

export type Action =
  | { type: "load"; workspace: Workspace }
  | { type: "reset" }
  | { type: "setSources"; sources: SourceDraft[] }
  | { type: "setEvidence"; evidence: EvidenceItem[]; coverage: Coverage }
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

export function reducer(state: Workspace, action: Action): Workspace {
  switch (action.type) {
    case "load":
      return action.workspace;
    case "reset":
      return EMPTY_WORKSPACE;
    case "setSources":
      return { ...state, sources: action.sources };
    case "setEvidence":
      // New evidence renumbers items, so everything derived from the old set is cleared.
      return {
        ...state,
        evidence: action.evidence,
        coverage: action.coverage,
        analysis: null,
        chat: [],
        plan: null,
        story: null,
      };
    case "toggleEvidencePrivate":
      return {
        ...state,
        evidence: state.evidence.map((e) => (e.id === action.id ? { ...e, private: !e.private } : e)),
        story: null,
      };
    case "setSourcePrivate":
      return {
        ...state,
        evidence: state.evidence.map((e) => (e.sourceId === action.sourceId ? { ...e, private: action.private } : e)),
        story: null,
      };
    case "setAnalysis":
      return { ...state, analysis: action.analysis, chat: [], plan: null, story: null };
    case "toggleInsightPrivate":
      if (!state.analysis) return state;
      return {
        ...state,
        analysis: {
          ...state.analysis,
          insights: state.analysis.insights.map((i) => (i.id === action.id ? { ...i, private: !i.private } : i)),
        },
        story: null,
      };
    case "addChat":
      return { ...state, chat: [...state.chat, action.message] };
    case "clearChat":
      return { ...state, chat: [] };
    case "applyUpdate": {
      if (!state.analysis) return state;
      const insights = applyInsightUpdate(state.analysis.insights, action.update);
      return {
        ...state,
        analysis: { ...state.analysis, insights },
        chat: markResolved(state.chat, action.messageId, action.update.insight_id, "applied"),
        story: null,
      };
    }
    case "dismissUpdate":
      return { ...state, chat: markResolved(state.chat, action.messageId, action.insightId, "dismissed") };
    case "setPlan":
      return { ...state, plan: action.plan };
    case "setStory":
      return { ...state, story: action.story };
  }
}

function markResolved(chat: ChatMessage[], messageId: string, insightId: string, how: "applied" | "dismissed") {
  return chat.map((m) => (m.id === messageId ? { ...m, resolved: { ...m.resolved, [insightId]: how } } : m));
}

/** Applies a keep/revise/withdraw decision from a challenge to the stored insights. */
export function applyInsightUpdate(insights: Insight[], update: InsightUpdate): Insight[] {
  return insights.map((ins) => {
    if (ins.id !== update.insight_id) return ins;
    if (update.action === "withdraw") return { ...ins, status: "withdrawn" };
    if (update.action === "keep") return ins;
    const confidence: Confidence = update.revised_confidence ?? ins.confidence;
    return {
      ...ins,
      title: update.revised_title?.trim() || ins.title,
      claim: update.revised_claim?.trim() || ins.claim,
      confidence,
      evidence_ids: update.evidence_ids.length > 0 ? update.evidence_ids : ins.evidence_ids,
      evidence_note: update.reason,
      status: "revised",
    };
  });
}

export const STORAGE_KEY = "year-in-review:v1";

export function loadWorkspace(raw: string | null): Workspace {
  if (!raw) return EMPTY_WORKSPACE;
  try {
    const parsed = JSON.parse(raw) as Partial<Workspace>;
    if (parsed?.version !== 1 || !Array.isArray(parsed.evidence)) return EMPTY_WORKSPACE;
    return { ...EMPTY_WORKSPACE, ...parsed } as Workspace;
  } catch {
    return EMPTY_WORKSPACE;
  }
}
