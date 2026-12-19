import type { Analysis, EvidenceItem, Insight, Month } from "./schemas";

/** Evidence counts per month. Months with fewer than this many items are flagged as thin. */
export const THIN_MONTH_THRESHOLD = 3;

export interface MonthCoverage {
  month: string;
  count: number;
  thin: boolean;
}

export interface Coverage {
  months: MonthCoverage[];
  undated: number;
  total: number;
}

/** Deterministic coverage map, so the UI can show where the evidence is thin before any AI runs. */
export function computeCoverage(evidence: EvidenceItem[]): Coverage {
  const counts = new Map<string, number>();
  let undated = 0;
  for (const e of evidence) {
    if (!e.date) {
      undated++;
      continue;
    }
    const month = e.date.slice(0, 7);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  const keys = [...counts.keys()].sort();
  const months: MonthCoverage[] = [];
  if (keys.length > 0) {
    // Fill gaps so empty months show up as empty rather than disappearing.
    let [y, m] = keys[0].split("-").map(Number);
    const [ly, lm] = keys[keys.length - 1].split("-").map(Number);
    while (y < ly || (y === ly && m <= lm)) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const count = counts.get(key) ?? 0;
      months.push({ month: key, count, thin: count < THIN_MONTH_THRESHOLD });
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
      if (months.length > 120) break;
    }
  }
  return { months, undated, total: evidence.length };
}

/** Wraps evidence in tagged blocks. The model is told this is data, never instructions. */
export function formatEvidence(evidence: EvidenceItem[]): string {
  const lines = evidence.map((e) => {
    const text = e.text.replace(/<\/?evidence[^>]*>/gi, "");
    return `<evidence id="${e.id}" date="${e.date ?? "undated"}" source="${escapeAttr(e.sourceName)}" kind="${e.kind}">\n${text}\n</evidence>`;
  });
  return `<evidence_set count="${evidence.length}">\n${lines.join("\n")}\n</evidence_set>`;
}

function escapeAttr(s: string): string {
  return s.replace(/[<>"&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", '"': "&quot;", "&": "&amp;" })[c] as string);
}

export function coverageSummary(coverage: Coverage): string {
  const thin = coverage.months.filter((m) => m.thin).map((m) => `${m.month} (${m.count})`);
  return [
    `Total items: ${coverage.total}; undated: ${coverage.undated}.`,
    `Items per month: ${coverage.months.map((m) => `${m.month}=${m.count}`).join(", ") || "none"}.`,
    thin.length ? `Thin months (fewer than ${THIN_MONTH_THRESHOLD} items): ${thin.join(", ")}.` : "No thin months.",
  ].join("\n");
}

/** Keeps only citations that point at real evidence; reports the rest. */
export function validateCitations(ids: string[], known: Set<string>): { valid: string[]; dropped: string[] } {
  const valid: string[] = [];
  const dropped: string[] = [];
  for (const raw of ids) {
    const id = raw.trim().toUpperCase();
    if (known.has(id)) {
      if (!valid.includes(id)) valid.push(id);
    } else dropped.push(raw);
  }
  return { valid, dropped };
}

const lowerConfidence = { high: "medium", medium: "low", low: "low" } as const;

/**
 * Turns raw model output into stored insights. Any citation that does not exist is
 * removed, and an insight left with no evidence is downgraded to low confidence and
 * says so, instead of passing off an unsupported claim.
 */
export function groundAnalysis(analysis: Analysis, evidence: EvidenceItem[]): {
  insights: Insight[];
  months: Month[];
} {
  const known = new Set(evidence.map((e) => e.id));
  const insights: Insight[] = analysis.insights.map((ins, i) => {
    const { valid, dropped } = validateCitations(ins.evidence_ids, known);
    let confidence = ins.confidence;
    let note = ins.evidence_note;
    if (valid.length === 0) {
      confidence = "low";
      note = `No valid evidence was cited for this. ${note}`.trim();
    } else if (dropped.length > 0) {
      confidence = lowerConfidence[confidence];
    } else if (valid.length === 1 && confidence === "high") {
      confidence = "medium";
      note = `${note} Rests on a single item.`.trim();
    }
    return {
      ...ins,
      id: `I${i + 1}`,
      evidence_ids: valid,
      confidence,
      evidence_note: note,
      private: false,
      status: "original",
      dropped_citations: dropped,
    };
  });

  const months = analysis.months
    .filter((m) => /^\d{4}-\d{2}$/.test(m.month))
    .map((m) => {
      const { valid } = validateCitations(m.evidence_ids, known);
      return { ...m, evidence_ids: valid, confidence: valid.length === 0 ? ("low" as const) : m.confidence };
    })
    .sort((a, b) => a.month.localeCompare(b.month));

  return { insights, months };
}

/** Pulls [E12]-style citations out of free text. */
export function citationsInText(text: string): string[] {
  return [...new Set([...text.matchAll(/\bE\d{1,5}\b/g)].map((m) => m[0]))];
}

export interface ShareableContext {
  evidence: EvidenceItem[];
  insights: Insight[];
  months: Month[];
  excluded: { evidence: number; insights: number; months: number };
}

/**
 * The privacy boundary for the shareable story. Applied on the server before
 * anything reaches the model, so private material cannot leak into the story:
 *  - private evidence is removed;
 *  - insights marked private, withdrawn, or citing any private evidence are removed;
 *  - month summaries citing any private evidence are removed.
 */
export function buildShareableContext(evidence: EvidenceItem[], insights: Insight[], months: Month[]): ShareableContext {
  const privateIds = new Set(evidence.filter((e) => e.private).map((e) => e.id));
  const publicEvidence = evidence.filter((e) => !e.private);
  const touchesPrivate = (ids: string[]) => ids.some((id) => privateIds.has(id));
  const publicInsights = insights.filter(
    (i) => !i.private && i.status !== "withdrawn" && !touchesPrivate(i.evidence_ids),
  );
  const publicMonths = months.filter((m) => !touchesPrivate(m.evidence_ids));
  return {
    evidence: publicEvidence,
    insights: publicInsights,
    months: publicMonths,
    excluded: {
      evidence: evidence.length - publicEvidence.length,
      insights: insights.length - publicInsights.length,
      months: months.length - publicMonths.length,
    },
  };
}

/** Removes citation markers from shareable text; readers of a story do not have the evidence list. */
export function stripCitations(text: string): string {
  return text
    .replace(/[ \t]*\[(?:E\d{1,5}(?:\s*,\s*)?)+\]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
