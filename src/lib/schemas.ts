import { z } from "zod";
import { CONFIDENCE, ENERGY, INSIGHT_KINDS, LIMITS, SOURCE_KINDS, TONES } from "./constants";

/**
 * Data contracts between the browser, the API routes and the model.
 *
 * Schemas named `*Output` are sent to Claude as structured-output formats, so they
 * avoid validation keywords (min/max/regex) that structured outputs do not accept.
 * Request schemas are strict because they guard the server.
 * Client code imports only the types from here, so zod stays out of the browser bundle.
 */

export type { Confidence, SourceKind, Tone } from "./constants";

// ---------- Evidence ----------

export const EVIDENCE_ID = /^E\d{1,5}$/;

export const EvidenceItemSchema = z.object({
  id: z.string().regex(EVIDENCE_ID),
  sourceId: z.string().max(64),
  sourceName: z.string().max(200),
  kind: z.enum(SOURCE_KINDS),
  /** `YYYY-MM-DD`, `YYYY-MM`, or null when the item carries no date. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/)
    .nullable(),
  text: z.string().max(LIMITS.itemChars),
  private: z.boolean(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

// ---------- Insights (model output) ----------

export const InsightOutput = z.object({
  kind: z.enum(INSIGHT_KINDS),
  title: z.string().describe("Six to ten words"),
  claim: z.string().describe("Two or three plain sentences stating the insight"),
  evidence_ids: z.array(z.string()).describe("Ids of the evidence items (E-numbers) that support the claim"),
  confidence: z.enum(CONFIDENCE),
  evidence_note: z
    .string()
    .describe("One sentence on how strong the evidence is; say plainly when it is thin or indirect"),
});

export const MonthOutput = z.object({
  month: z.string().describe("YYYY-MM"),
  energy: z.enum(ENERGY),
  label: z.string().describe("Three to six word label for the month"),
  why: z.string().describe("One or two sentences explaining the label"),
  evidence_ids: z.array(z.string()),
  confidence: z.enum(CONFIDENCE),
});

export const AnalysisOutput = z.object({
  headline: z.string().describe("One sentence that captures the year"),
  overview: z.string().describe("A short paragraph, honest rather than flattering"),
  insights: z.array(InsightOutput),
  months: z.array(MonthOutput),
  gaps: z
    .array(z.string())
    .describe("What the data cannot tell us, and which sources would close each gap"),
});
export type Analysis = z.infer<typeof AnalysisOutput>;

/** Insight as stored in the browser: model output plus an id and user-controlled state. */
export const InsightSchema = InsightOutput.extend({
  id: z.string().max(20),
  private: z.boolean(),
  status: z.enum(["original", "revised", "withdrawn"]),
  /** Ids the model cited that do not exist; kept so the UI can be honest about it. */
  dropped_citations: z.array(z.string()),
});
export type Insight = z.infer<typeof InsightSchema>;
export type Month = z.infer<typeof MonthOutput>;

// ---------- Ask / challenge ----------

export const InsightUpdateOutput = z.object({
  insight_id: z.string(),
  action: z.enum(["keep", "revise", "withdraw"]),
  reason: z.string(),
  revised_title: z.string().nullable(),
  revised_claim: z.string().nullable(),
  revised_confidence: z.enum(CONFIDENCE).nullable(),
  evidence_ids: z.array(z.string()),
});
export type InsightUpdate = z.infer<typeof InsightUpdateOutput>;

export const AskOutput = z.object({
  answer: z.string().describe("Direct answer in plain prose. Cite evidence inline as [E12]."),
  confidence: z.enum(CONFIDENCE),
  evidence_note: z.string().describe("One sentence on how well the evidence supports the answer"),
  insight_updates: z
    .array(InsightUpdateOutput)
    .describe("Only when the user challenges or reshapes an insight; otherwise empty"),
});
export type AskOutput = z.infer<typeof AskOutput>;

// ---------- Plan ----------

export const PlanOutput = z.object({
  theme: z.string().describe("A short phrase for the year ahead"),
  rationale: z.string(),
  goals: z.array(
    z.object({
      title: z.string(),
      why: z.string().describe("Tie the goal to the insights it responds to"),
      linked_insight_ids: z.array(z.string()),
      milestones: z.array(
        z.object({
          quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
          milestone: z.string(),
        }),
      ),
      weekly_habit: z.string(),
      hours_per_week: z.number(),
      risk: z.string().describe("The pattern from this year most likely to derail it"),
      guardrail: z.string().describe("A concrete rule that protects against that risk"),
    }),
  ),
  stop_doing: z.array(z.string()),
  capacity_check: z
    .string()
    .describe("Compare total weekly hours with the time the user said they have, and say if it is realistic"),
});
export type Plan = z.infer<typeof PlanOutput>;

// ---------- Story ----------

export const StoryOutput = z.object({
  title: z.string(),
  subtitle: z.string(),
  sections: z.array(z.object({ heading: z.string(), body: z.string() })),
  by_the_numbers: z.array(z.object({ label: z.string(), value: z.string() })),
  closing: z.string(),
});
export type Story = z.infer<typeof StoryOutput>;

// ---------- Request bodies ----------

const EvidenceList = z.array(EvidenceItemSchema).min(1).max(LIMITS.evidenceItems);
const InsightList = z.array(InsightSchema).max(LIMITS.insights);
const MonthList = z.array(MonthOutput).max(LIMITS.months);

export const AnalyzeRequest = z.object({
  evidence: EvidenceList,
  focus: z.string().max(LIMITS.focus).optional(),
});

export const AskRequest = z.object({
  evidence: EvidenceList,
  insights: InsightList,
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(LIMITS.historyChars) }))
    .max(LIMITS.historyTurns * 2),
  question: z.string().trim().min(1).max(LIMITS.question),
  challengeInsightId: z.string().max(20).optional(),
});

const Preferences = z.object({
  hoursPerWeek: z.number().int().min(LIMITS.hoursPerWeek.min).max(LIMITS.hoursPerWeek.max),
  priorities: z.string().max(LIMITS.preferences),
  constraints: z.string().max(LIMITS.preferences),
});
export type Preferences = z.infer<typeof Preferences>;

export const PlanRequest = z.object({
  insights: InsightList.min(1),
  months: MonthList,
  preferences: Preferences,
});

export const StoryRequest = z.object({
  evidence: EvidenceList,
  insights: InsightList,
  months: MonthList,
  tone: z.enum(TONES),
  audience: z.string().max(LIMITS.audience),
});

// ---------- Response bodies (what each route returns after grounding) ----------

export interface AnalyzeResponse {
  headline: string;
  overview: string;
  gaps: string[];
  insights: Insight[];
  months: Month[];
}

export interface AskResponse extends AskOutput {
  /** Valid citations found in the answer text. */
  evidence_ids: string[];
}

export interface PlanResponse extends Plan {
  total_hours: number;
}

export interface StoryResponse {
  story: Story;
}
