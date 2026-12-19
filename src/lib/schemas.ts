import { z } from "zod";

/**
 * Shared data contracts between the browser, the API routes and the model.
 *
 * Schemas named `*Output` are sent to Claude as structured-output formats, so they
 * avoid validation keywords (min/max/regex) that structured outputs do not accept.
 * Request schemas are stricter because they guard the server.
 */

// ---------- Evidence ----------

export const SOURCE_KINDS = ["journal", "calendar", "csv", "json", "notes"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const EvidenceItemSchema = z.object({
  id: z.string().regex(/^E\d{1,5}$/),
  sourceId: z.string().max(64),
  sourceName: z.string().max(200),
  kind: z.enum(SOURCE_KINDS),
  /** `YYYY-MM-DD`, `YYYY-MM`, or null when the item carries no date. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}(-\d{2})?$/)
    .nullable(),
  text: z.string().max(4000),
  private: z.boolean(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

// ---------- Insights (model output) ----------

export const INSIGHT_KINDS = [
  "pattern",
  "turning_point",
  "blind_spot",
  "highlight",
  "drain",
] as const;
export const CONFIDENCE = ["high", "medium", "low"] as const;
export const ENERGY = ["energising", "mixed", "draining", "unknown"] as const;

export type Confidence = (typeof CONFIDENCE)[number];

export const InsightOutput = z.object({
  id: z.string().describe("Short stable id such as I1, I2"),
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

/** Insight as stored in the browser: model output plus user-controlled state. */
export const InsightSchema = InsightOutput.extend({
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

export const AskOutput = z.object({
  answer: z.string().describe("Direct answer in plain prose. Cite evidence inline as [E12]."),
  evidence_ids: z.array(z.string()),
  confidence: z.enum(CONFIDENCE),
  evidence_note: z.string().describe("One sentence on how well the evidence supports the answer"),
  insight_updates: z
    .array(InsightUpdateOutput)
    .describe("Only when the user challenges or reshapes an insight; otherwise empty"),
});
export type AskResult = z.infer<typeof AskOutput>;
export type InsightUpdate = z.infer<typeof InsightUpdateOutput>;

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

const MAX_SOURCES = 12;
export const MAX_SOURCE_CHARS = 300_000;

export const IngestRequest = z.object({
  sources: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        content: z.string().min(1).max(MAX_SOURCE_CHARS),
      }),
    )
    .min(1)
    .max(MAX_SOURCES),
});

const EvidenceList = z.array(EvidenceItemSchema).min(1).max(3000);
const InsightList = z.array(InsightSchema).max(60);
const MonthList = z.array(MonthOutput).max(36);

export const AnalyzeRequest = z.object({
  evidence: EvidenceList,
  focus: z.string().max(500).optional(),
});

export const AskRequest = z.object({
  evidence: EvidenceList,
  insights: InsightList,
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(8000) }))
    .max(20),
  question: z.string().trim().min(1).max(2000),
  challengeInsightId: z.string().max(20).optional(),
});

export const PlanRequest = z.object({
  insights: InsightList.min(1),
  months: MonthList,
  preferences: z.object({
    hoursPerWeek: z.number().int().min(1).max(80),
    priorities: z.string().max(1000),
    constraints: z.string().max(1000),
  }),
});

export const StoryRequest = z.object({
  evidence: EvidenceList,
  insights: InsightList,
  months: MonthList,
  headline: z.string().max(500),
  tone: z.enum(["warm", "candid", "playful", "professional"]),
  audience: z.string().max(200),
});
