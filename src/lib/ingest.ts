import type { EvidenceItem, SourceKind } from "./schemas";

/**
 * Turns whatever the user brings (journals, calendar exports, CSVs, JSON, notes)
 * into a flat list of small, dated, citable evidence items. Parsing is deterministic
 * so every insight the model produces can point back to an exact item.
 */

export const MAX_ITEM_CHARS = 1500;
/** Roughly 100k tokens of evidence; beyond this we ask the user to trim instead of silently dropping data. */
export const MAX_TOTAL_CHARS = 400_000;

export interface RawSource {
  name: string;
  content: string;
}

export interface ParsedItem {
  kind: SourceKind;
  date: string | null;
  text: string;
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

const pad = (n: number) => String(n).padStart(2, "0");

function validYmd(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

function monthIndex(name: string): number {
  const lower = name.toLowerCase();
  return MONTHS.findIndex((m) => m === lower || (lower.length >= 3 && m.startsWith(lower)));
}

/**
 * Finds the first date in a string. Returns `YYYY-MM-DD`, or `YYYY-MM` when only a
 * month is given, or null. Slash dates are read as DD/MM when the first part is
 * over 12, otherwise as MM/DD.
 */
export function extractDate(input: string): string | null {
  const s = input.trim();

  let m = s.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);

  m = s.match(/\b(\d{4})(\d{2})(\d{2})(?:T\d{4,6}Z?)?\b/);
  if (m) {
    const d = validYmd(+m[1], +m[2], +m[3]);
    if (d) return d;
  }

  m = s.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    return a > 12 ? validYmd(+m[3], b, a) : validYmd(+m[3], a, b);
  }

  // "March 3, 2026" / "Mar 3 2026"
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m && monthIndex(m[1]) >= 0) return validYmd(+m[3], monthIndex(m[1]) + 1, +m[2]);

  // "3 March 2026"
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (m && monthIndex(m[2]) >= 0) return validYmd(+m[3], monthIndex(m[2]) + 1, +m[1]);

  // "March 2026" -> month granularity
  m = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{4})\b/);
  if (m && monthIndex(m[1]) >= 0) {
    const y = +m[2];
    if (y >= 1900 && y <= 2100) return `${y}-${pad(monthIndex(m[1]) + 1)}`;
  }

  m = s.match(/\b(\d{4})-(\d{2})\b/);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;

  return null;
}

// ---------- CSV ----------

/** RFC 4180-style parser: quoted fields, escaped quotes, embedded commas and newlines. */
export function parseCsvRows(input: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (inQuotes) {
      if (c === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === delimiter) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && input[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

const DATE_HEADERS = /^(date|day|when|start|start date|start_date|dtstart|timestamp|created|created_at|time)$/i;

function recordToItem(record: Record<string, string>, kind: SourceKind): ParsedItem | null {
  const entries = Object.entries(record).filter(([, v]) => v != null && String(v).trim() !== "");
  if (entries.length === 0) return null;

  let date: string | null = null;
  const dateKey = entries.find(([k]) => DATE_HEADERS.test(k.trim()));
  if (dateKey) date = extractDate(String(dateKey[1]));
  if (!date) {
    for (const [, v] of entries) {
      date = extractDate(String(v));
      if (date) break;
    }
  }
  const text = entries.map(([k, v]) => `${k.trim()}: ${String(v).trim()}`).join("; ");
  return { kind, date, text };
}

function detectDelimiter(firstLine: string): string {
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

export function parseCsv(content: string): ParsedItem[] {
  const delimiter = detectDelimiter(content.split(/\r?\n/, 1)[0] ?? "");
  const rows = parseCsvRows(content, delimiter);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h, i) => h.trim() || `column ${i + 1}`);
  const items: ParsedItem[] = [];
  for (const r of rows.slice(1)) {
    const record: Record<string, string> = {};
    headers.forEach((h, i) => (record[h] = r[i] ?? ""));
    const item = recordToItem(record, "csv");
    if (item) items.push(item);
  }
  return items;
}

// ---------- ICS (calendar) ----------

export function parseIcs(content: string): ParsedItem[] {
  // Unfold continuation lines (RFC 5545 §3.1).
  const unfolded = content.replace(/\r?\n[ \t]/g, "");
  const events = unfolded.split(/BEGIN:VEVENT/).slice(1);
  const items: ParsedItem[] = [];
  for (const block of events) {
    const body = block.split(/END:VEVENT/)[0];
    const get = (name: string) => {
      const m = body.match(new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*)$`, "m"));
      return m ? m[1].replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim() : "";
    };
    const summary = get("SUMMARY");
    const description = get("DESCRIPTION");
    const location = get("LOCATION");
    const start = get("DTSTART");
    const end = get("DTEND");
    if (!summary && !description) continue;
    const parts = [`Event: ${summary || "(untitled)"}`];
    if (start && end) parts.push(`Time: ${start} to ${end}`);
    if (location) parts.push(`Location: ${location}`);
    if (description) parts.push(`Notes: ${description}`);
    items.push({ kind: "calendar", date: extractDate(start), text: parts.join("; ") });
  }
  return items;
}

// ---------- JSON ----------

function findRecordArray(value: unknown, depth = 0): Record<string, unknown>[] | null {
  if (depth > 3) return null;
  if (Array.isArray(value)) {
    if (value.length > 0 && value.every((v) => v && typeof v === "object" && !Array.isArray(v))) {
      return value as Record<string, unknown>[];
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) {
      const found = findRecordArray(v, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

export function parseJson(content: string): ParsedItem[] {
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    return parseText(content, "notes");
  }
  const records = findRecordArray(data);
  if (!records) return [{ kind: "json", date: null, text: JSON.stringify(data).slice(0, MAX_ITEM_CHARS) }];
  const items: ParsedItem[] = [];
  for (const rec of records) {
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      flat[k] = typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
    }
    const item = recordToItem(flat, "json");
    if (item) items.push(item);
  }
  return items;
}

// ---------- Free text (journals, notes, retros, project logs) ----------

/** A line that opens a new dated entry, e.g. "## 2026-03-14", "March 3, 2026:", "14/03/2026 - ...". */
function headingDate(line: string): string | null {
  const t = line.trim();
  if (t.length === 0 || t.length > 120) return null;
  const stripped = t.replace(/^[#>*\-\s]+/, "");
  // Only a date at the start of the line opens an entry; dates mid-sentence do not.
  const startsLikeDate = /^\d/.test(stripped) || monthIndex(stripped.split(/[\s.,]/)[0]) >= 0;
  return startsLikeDate ? extractDate(stripped.slice(0, 40)) : null;
}

export function parseText(content: string, kind: SourceKind = "journal"): ParsedItem[] {
  const lines = content.replace(/\r\n?/g, "\n").split("\n");
  const entries: ParsedItem[] = [];
  let current: { date: string | null; lines: string[] } | null = null;
  let sawDate = false;

  const flush = () => {
    if (!current) return;
    const text = current.lines.join("\n").trim();
    // A lone title line ("# Journal 2026") is a label for the file, not evidence.
    if (text && !(current.date === null && /^#{1,6} [^\n]*$/.test(text))) {
      entries.push({ kind, date: current.date, text });
    }
  };

  for (const line of lines) {
    const d = headingDate(line);
    if (d) {
      sawDate = true;
      flush();
      // Keep any text that follows the date on the same line.
      current = { date: d, lines: [line.trim()] };
    } else {
      if (!current) current = { date: null, lines: [] };
      current.lines.push(line);
    }
  }
  flush();

  if (sawDate) return entries.flatMap((e) => splitLong(e));

  // No dated headings: fall back to paragraphs, each carrying any inline date.
  return content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ kind: "notes" as SourceKind, date: extractDate(p), text: p }))
    .flatMap((e) => splitLong(e));
}

/** Splits an over-long entry into parts so nothing is cut off, keeping its date. */
function splitLong(item: ParsedItem): ParsedItem[] {
  if (item.text.length <= MAX_ITEM_CHARS) return [item];
  const parts: ParsedItem[] = [];
  let rest = item.text;
  while (rest.length > 0) {
    let cut = rest.length <= MAX_ITEM_CHARS ? rest.length : rest.lastIndexOf(" ", MAX_ITEM_CHARS);
    if (cut <= 0) cut = MAX_ITEM_CHARS;
    parts.push({ ...item, text: rest.slice(0, cut).trim() });
    rest = rest.slice(cut).trim();
  }
  return parts;
}

// ---------- Entry point ----------

export function detectKind(name: string, content: string): "csv" | "ics" | "json" | "text" {
  const lower = name.toLowerCase();
  if (lower.endsWith(".ics") || content.includes("BEGIN:VCALENDAR")) return "ics";
  if (lower.endsWith(".json")) return "json";
  if (lower.endsWith(".csv") || lower.endsWith(".tsv")) return "csv";
  const trimmed = content.trimStart();
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return "json";
  return "text";
}

export function parseSource(source: RawSource): ParsedItem[] {
  const kind = detectKind(source.name, source.content);
  const items =
    kind === "ics"
      ? parseIcs(source.content)
      : kind === "json"
        ? parseJson(source.content)
        : kind === "csv"
          ? parseCsv(source.content)
          : parseText(source.content, /retro|log|project/i.test(source.name) ? "notes" : "journal");
  return items.flatMap(splitLong);
}

export class EvidenceTooLargeError extends Error {
  constructor(public totalChars: number) {
    super(
      `These sources add up to ${totalChars.toLocaleString("en-US")} characters, over the ${MAX_TOTAL_CHARS.toLocaleString("en-US")} limit. Remove a source or trim it, so nothing is silently left out.`,
    );
  }
}

/** Parses every source and numbers items E1..En in a stable order (by date, undated last). */
export function buildEvidence(sources: RawSource[]): EvidenceItem[] {
  const all: Omit<EvidenceItem, "id">[] = [];
  sources.forEach((src, sIdx) => {
    for (const item of parseSource(src)) {
      all.push({
        sourceId: `S${sIdx + 1}`,
        sourceName: src.name,
        kind: item.kind,
        date: item.date,
        text: item.text,
        private: false,
      });
    }
  });

  const total = all.reduce((n, i) => n + i.text.length, 0);
  if (total > MAX_TOTAL_CHARS) throw new EvidenceTooLargeError(total);

  const sorted = all
    .map((item, order) => ({ item, order }))
    .sort((a, b) => {
      if (a.item.date && b.item.date && a.item.date !== b.item.date) return a.item.date < b.item.date ? -1 : 1;
      if (a.item.date && !b.item.date) return -1;
      if (!a.item.date && b.item.date) return 1;
      return a.order - b.order;
    });

  return sorted.map(({ item }, i) => ({ id: `E${i + 1}`, ...item }));
}
