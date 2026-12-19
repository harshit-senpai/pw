import type { Confidence } from "./constants";
import { activeInsights, citationsInText, validateCitations } from "./evidence";
import type { Analysis, AskOutput, AskResponse, EvidenceItem, Insight, Month, Plan, PlanResponse } from "./schemas";

/**
 * Turns raw model output into what the app stores and shows. The model is never
 * trusted on its citations: every id is checked against the real evidence, and the
 * stated confidence is lowered when the support does not hold up. One rule set,
 * used for insights, month summaries, answers and challenge revisions alike.
 */

const ONE_LEVEL_DOWN: Record<Confidence, Confidence> = { high: "medium", medium: "low", low: "low" };

export interface GroundedClaim {
  evidence_ids: string[];
  dropped: string[];
  confidence: Confidence;
  note: string;
}

/**
 * - no valid citation: low confidence, and the note says so;
 * - some citations invalid: one level lower;
 * - a single supporting item cannot be "high".
 */
export function groundClaim(
  claim: { evidence_ids: string[]; confidence: Confidence; note?: string },
  known: ReadonlySet<string>,
): GroundedClaim {
  const { valid, dropped } = validateCitations(claim.evidence_ids, known);
  let confidence = claim.confidence;
  let note = claim.note ?? "";
  if (valid.length === 0) {
    confidence = "low";
    note = `No valid evidence was cited for this. ${note}`.trim();
  } else if (dropped.length > 0) {
    confidence = ONE_LEVEL_DOWN[confidence];
  } else if (valid.length === 1 && confidence === "high") {
    confidence = "medium";
    note = `${note} Rests on a single item.`.trim();
  }
  return { evidence_ids: valid, dropped, confidence, note };
}

const knownIds = (evidence: EvidenceItem[]) => new Set(evidence.map((e) => e.id));

export function groundAnalysis(analysis: Analysis, evidence: EvidenceItem[]): { insights: Insight[]; months: Month[] } {
  const known = knownIds(evidence);

  const insights = analysis.insights.map((ins, i): Insight => {
    const g = groundClaim({ ...ins, note: ins.evidence_note }, known);
    return {
      ...ins,
      id: `I${i + 1}`,
      evidence_ids: g.evidence_ids,
      confidence: g.confidence,
      evidence_note: g.note,
      private: false,
      status: "original",
      dropped_citations: g.dropped,
    };
  });

  const months = analysis.months
    .filter((m) => /^\d{4}-\d{2}$/.test(m.month))
    .map((m): Month => {
      const g = groundClaim(m, known);
      return { ...m, evidence_ids: g.evidence_ids, confidence: g.confidence };
    })
    .sort((a, b) => a.month.localeCompare(b.month));

  return { insights, months };
}

/**
 * Answers cite inline as [E12]; the cited ids are read from the text so the answer and
 * its evidence list cannot disagree. Updates for unknown insights are dropped, and
 * revisions are grounded with the same rules as the original insights.
 */
export function groundAnswer(result: AskOutput, evidence: EvidenceItem[], insights: Insight[]): AskResponse {
  const known = knownIds(evidence);
  const insightIds = new Set(insights.map((i) => i.id));
  const answer = groundClaim({ evidence_ids: citationsInText(result.answer), confidence: result.confidence }, known);

  const insight_updates = result.insight_updates
    .filter((u) => insightIds.has(u.insight_id))
    .map((u) => {
      if (u.action === "revise" && u.revised_confidence) {
        const g = groundClaim({ evidence_ids: u.evidence_ids, confidence: u.revised_confidence }, known);
        return { ...u, evidence_ids: g.evidence_ids, revised_confidence: g.confidence };
      }
      return { ...u, evidence_ids: validateCitations(u.evidence_ids, known).valid };
    });

  return { ...result, evidence_ids: answer.evidence_ids, confidence: answer.confidence, insight_updates };
}

/** Keeps goal links to insights that exist and are still standing, and totals the hours. */
export function groundPlan(plan: Plan, insights: Insight[]): PlanResponse {
  const ids = new Set(activeInsights(insights).map((i) => i.id));
  const goals = plan.goals.map((g) => ({ ...g, linked_insight_ids: g.linked_insight_ids.filter((id) => ids.has(id)) }));
  const total = goals.reduce((n, g) => n + g.hours_per_week, 0);
  return { ...plan, goals, total_hours: Math.round(total * 10) / 10 };
}
