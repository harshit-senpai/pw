import { pad2 } from "./format";
import type { EvidenceItem, Insight, Month } from "./schemas";

/**
 * Pure helpers over the evidence list. Shared by the browser and the API routes, so
 * the privacy rule the UI previews is the same one the server enforces.
 */

// ---------- Coverage ----------

/** Months with fewer than this many items are flagged as thin. */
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
    while ((y < ly || (y === ly && m <= lm)) && months.length <= 120) {
      const key = `${y}-${pad2(m)}`;
      const count = counts.get(key) ?? 0;
      months.push({ month: key, count, thin: count < THIN_MONTH_THRESHOLD });
      if (++m > 12) {
        m = 1;
        y++;
      }
    }
  }
  return { months, undated, total: evidence.length };
}

// ---------- Citations ----------

/** One bracketed citation group, e.g. "[E12]" or "[E3, E4]". */
const CITATION_GROUP = /\[(?:E\d{1,5}(?:\s*,\s*)?)+\]/g;
const EVIDENCE_REF = /\bE\d{1,5}\b/g;

/** Unique evidence ids mentioned in free text, in order of first mention. */
export function citationsInText(text: string): string[] {
  return [...new Set(text.match(EVIDENCE_REF) ?? [])];
}

export type TextPart = { text: string } | { ids: string[] };

/** Splits model text into plain runs and citation groups, for rendering citations as buttons. */
export function splitCitations(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CITATION_GROUP)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ ids: citationsInText(m[0]) });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** Removes citation markers; readers of a shared story do not have the evidence list. */
export function stripCitations(text: string): string {
  return text
    .replace(new RegExp(`[ \\t]*${CITATION_GROUP.source}`, "g"), "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/** Turns **bold** and __bold__ into plain words; model text is shown as plain text everywhere. */
export function stripMarkdown(text: string): string {
  return text.replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/__([^_\n]+)__/g, "$1");
}

/** Keeps only citations that point at real evidence; reports the rest. */
export function validateCitations(ids: string[], known: ReadonlySet<string>): { valid: string[]; dropped: string[] } {
  const valid = new Set<string>();
  const dropped: string[] = [];
  for (const raw of ids) {
    const id = raw.trim().toUpperCase();
    if (known.has(id)) valid.add(id);
    else dropped.push(raw);
  }
  return { valid: [...valid], dropped };
}

/** Applies `fn` to every string inside a JSON-like value, returning a new value of the same shape. */
export function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)])) as T;
  }
  return value;
}

// ---------- Insights and privacy ----------

/** Insights still standing: withdrawn ones stay visible in the UI but are never built on. */
export function activeInsights<T extends Pick<Insight, "status">>(insights: T[]): T[] {
  return insights.filter((i) => i.status !== "withdrawn");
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
  const privateIds = new Set<string>();
  const publicEvidence: EvidenceItem[] = [];
  for (const e of evidence) {
    if (e.private) privateIds.add(e.id);
    else publicEvidence.push(e);
  }
  const touchesPrivate = (ids: string[]) => ids.some((id) => privateIds.has(id));
  const publicInsights = activeInsights(insights).filter((i) => !i.private && !touchesPrivate(i.evidence_ids));
  const publicMonths = months.filter((m) => !touchesPrivate(m.evidence_ids));
  return {
    evidence: publicEvidence,
    insights: publicInsights,
    months: publicMonths,
    excluded: {
      evidence: privateIds.size,
      insights: insights.length - publicInsights.length,
      months: months.length - publicMonths.length,
    },
  };
}

// ---------- Browsing ----------

export interface SearchEntry {
  item: EvidenceItem;
  /** Lower-cased text, computed once per evidence change instead of on every keystroke. */
  haystack: string;
}

export function buildSearchIndex(evidence: EvidenceItem[]): SearchEntry[] {
  return evidence.map((item) => ({ item, haystack: item.text.toLowerCase() }));
}

/** Matches text, an exact id ("e12") or a date prefix ("2026-03"). */
export function searchEvidence(index: SearchEntry[], query: string, onlyPrivate = false): EvidenceItem[] {
  const q = query.trim().toLowerCase();
  const out: EvidenceItem[] = [];
  for (const { item, haystack } of index) {
    if (onlyPrivate && !item.private) continue;
    if (!q || haystack.includes(q) || item.id.toLowerCase() === q || (item.date ?? "").startsWith(q)) out.push(item);
  }
  return out;
}

export interface SourceSummary {
  sourceId: string;
  count: number;
  allPrivate: boolean;
}

/** Item counts and privacy per source name, in one pass over the evidence. */
export function summariseSources(evidence: EvidenceItem[]): Map<string, SourceSummary> {
  const out = new Map<string, SourceSummary>();
  for (const e of evidence) {
    const s = out.get(e.sourceName);
    if (s) {
      s.count++;
      s.allPrivate &&= e.private;
    } else {
      out.set(e.sourceName, { sourceId: e.sourceId, count: 1, allPrivate: e.private });
    }
  }
  return out;
}
