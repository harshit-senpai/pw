import { ACCEPTED_EXTENSIONS, LIMITS, type SourceKind } from "./constants";
import { AppError } from "./errors";
import { LONG_MONTHS, pad2 } from "./format";
import type { EvidenceItem } from "./schemas";

/**
 * Turns whatever the user brings (journals, calendar exports, CSVs, JSON, notes)
 * into a flat list of small, dated, citable evidence items. Parsing is deterministic
 * and has no server dependencies, so it runs in the browser: raw files never leave
 * the device, and only the numbered items are sent when the user asks for analysis.
 */

export interface Source {
  name: string;
  content: string;
}

export interface ParsedItem {
  kind: SourceKind;
  date: string | null;
  text: string;
}

const MONTHS = LONG_MONTHS.map((m) => m.toLowerCase());

function validYmd(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/** 1-based month for "March", "mar" or "Sept"; 0 when the word is not a month. */
function monthNumber(name: string): number {
  const lower = name.toLowerCase();
  return MONTHS.findIndex((m) => m === lower || (lower.length >= 3 && m.startsWith(lower))) + 1;
}

const ISO_DATE = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/;
const COMPACT_DATE = /\b(\d{4})(\d{2})(\d{2})(?:T\d{4,6}Z?)?\b/;
const SLASH_DATE = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/;
const MONTH_DAY_YEAR = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/;
const DAY_MONTH_YEAR = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/;
const MONTH_YEAR = /\b([A-Za-z]{3,9})\.?\s+(\d{4})\b/;
const ISO_MONTH = /\b(\d{4})-(\d{2})\b/;

/**
 * Finds the first date in a string. Returns `YYYY-MM-DD`, or `YYYY-MM` when only a
 * month is given, or null. Slash dates are read as DD/MM when the first part is
 * over 12, otherwise as MM/DD.
 */
export function extractDate(input: string): string | null {
  const s = input.trim();

  let m = s.match(ISO_DATE);
  if (m) return validYmd(+m[1], +m[2], +m[3]);

  m = s.match(COMPACT_DATE);
  if (m) {
    const d = validYmd(+m[1], +m[2], +m[3]);
    if (d) return d;
  }

  m = s.match(SLASH_DATE);
  if (m) {
    const a = +m[1];
    const b = +m[2];
    return a > 12 ? validYmd(+m[3], b, a) : validYmd(+m[3], a, b);
  }

  m = s.match(MONTH_DAY_YEAR); // "March 3, 2026" / "Mar 3 2026"
  let month = m ? monthNumber(m[1]) : 0;
  if (m && month) return validYmd(+m[3], month, +m[2]);

  m = s.match(DAY_MONTH_YEAR); // "3 March 2026"
  month = m ? monthNumber(m[2]) : 0;
  if (m && month) return validYmd(+m[3], month, +m[1]);

  m = s.match(MONTH_YEAR); // "March 2026" -> month granularity
  month = m ? monthNumber(m[1]) : 0;
  if (m && month) {
    const y = +m[2];
    if (y >= 1900 && y <= 2100) return `${y}-${pad2(month)}`;
  }

  m = s.match(ISO_MONTH);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${m[2]}`;

  return null;
}

// ---------- CSV ----------

const isLineBreak = (c: string | undefined) => c === "\n" || c === "\r";

/**
 * RFC 4180-style parser: quoted fields, escaped quotes, embedded delimiters and newlines.
 * Fields are sliced out of the input in one step rather than built a character at a time.
 */
export function parseCsvRows(input: string, delimiter = ","): string[][] {
  const rows: string[][] = [];
  const n = input.length;
  let row: string[] = [];
  let i = 0;

  while (i < n) {
    let field = "";
    if (input[i] === '"') {
      // Quoted field: copy runs between quotes, turning each "" into ".
      let start = ++i;
      for (;;) {
        const q = input.indexOf('"', i);
        if (q === -1) {
          field += input.slice(start);
          i = n;
          break;
        }
        if (input[q + 1] === '"') {
          field += input.slice(start, q + 1);
          i = start = q + 2;
          continue;
        }
        field += input.slice(start, q);
        i = q + 1;
        break;
      }
      // Anything between the closing quote and the next delimiter is dropped, as in most readers.
      while (i < n && input[i] !== delimiter && !isLineBreak(input[i])) i++;
    } else {
      const start = i;
      while (i < n && input[i] !== delimiter && !isLineBreak(input[i])) i++;
      field = input.slice(start, i);
    }
    row.push(field);

    if (input[i] === delimiter) {
      i++;
      if (i === n) row.push(""); // trailing delimiter means one more empty field
    } else {
      if (input[i] === "\r" && input[i + 1] === "\n") i++;
      i++;
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  return rows.filter((r) => r.some((v) => v.trim() !== ""));
}

const DATE_HEADERS = /^(date|day|when|start|start date|start_date|dtstart|timestamp|created|created_at|time)$/i;
const isDateHeader = (key: string) => DATE_HEADERS.test(key.trim());

/** One record (CSV row or JSON object) as an item. `dateKey` is the column known to hold the date, if any. */
function recordToItem(entries: [string, string][], kind: SourceKind, dateKey?: string): ParsedItem | null {
  const filled = entries.filter(([, v]) => v.trim() !== "");
  if (filled.length === 0) return null;

  const key = dateKey ?? filled.find(([k]) => isDateHeader(k))?.[0];
  let date = key ? extractDate(filled.find(([k]) => k === key)?.[1] ?? "") : null;
  if (!date) {
    for (const [, v] of filled) {
      date = extractDate(v);
      if (date) break;
    }
  }
  const text = filled.map(([k, v]) => `${k.trim()}: ${v.trim()}`).join("; ");
  return { kind, date, text };
}

function detectDelimiter(firstLine: string): string {
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

export function parseCsv(content: string): ParsedItem[] {
  const lineEnd = content.search(/\r?\n/);
  const delimiter = detectDelimiter(lineEnd === -1 ? content : content.slice(0, lineEnd));
  const rows = parseCsvRows(content, delimiter);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h, i) => h.trim() || `column ${i + 1}`);
  // The date column is the same for every row, so find it once.
  const dateKey = headers.find(isDateHeader);
  const items: ParsedItem[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const item = recordToItem(
      headers.map((h, i) => [h, row[i] ?? ""]),
      "csv",
      dateKey,
    );
    if (item) items.push(item);
  }
  return items;
}

// ---------- ICS (calendar) ----------

const ICS_FIELDS = new Set(["SUMMARY", "DESCRIPTION", "LOCATION", "DTSTART", "DTEND"]);
const ICS_PROPERTY = /^([A-Z-]+)(?:;[^:]*)?:(.*)$/;

function unescapeIcs(value: string): string {
  return value.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

export function parseIcs(content: string): ParsedItem[] {
  // Unfold continuation lines (RFC 5545 §3.1), then read each event's properties in one pass.
  const lines = content.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const items: ParsedItem[] = [];
  let event: Map<string, string> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      event = new Map();
    } else if (line === "END:VEVENT" && event) {
      const item = eventToItem(event);
      if (item) items.push(item);
      event = null;
    } else if (event) {
      const m = line.match(ICS_PROPERTY);
      if (m && ICS_FIELDS.has(m[1]) && !event.has(m[1])) event.set(m[1], unescapeIcs(m[2]));
    }
  }
  return items;
}

function eventToItem(event: Map<string, string>): ParsedItem | null {
  const summary = event.get("SUMMARY") ?? "";
  const description = event.get("DESCRIPTION") ?? "";
  if (!summary && !description) return null;
  const start = event.get("DTSTART") ?? "";
  const end = event.get("DTEND") ?? "";
  const location = event.get("LOCATION");
  const parts = [`Event: ${summary || "(untitled)"}`];
  if (start && end) parts.push(`Time: ${start} to ${end}`);
  if (location) parts.push(`Location: ${location}`);
  if (description) parts.push(`Notes: ${description}`);
  return { kind: "calendar", date: extractDate(start), text: parts.join("; ") };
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
  // Not a list of records: keep the whole document; parseSource splits it if it is long.
  if (!records) return [{ kind: "json", date: null, text: JSON.stringify(data) }];
  const items: ParsedItem[] = [];
  for (const rec of records) {
    const entries = Object.entries(rec).map(
      ([k, v]): [string, string] => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v ?? "")],
    );
    const item = recordToItem(entries, "json");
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
  const startsLikeDate = /^\d/.test(stripped) || monthNumber(stripped.split(/[\s.,]/)[0]) > 0;
  return startsLikeDate ? extractDate(stripped.slice(0, 40)) : null;
}

const MARKDOWN_HEADING = /^#{1,6}\s/;

/** An undated item made only of Markdown headings ("# Journal 2026") labels the file; it is not evidence. */
function isContent(item: ParsedItem): boolean {
  if (item.date !== null) return true;
  return !item.text.split("\n").every((line) => line.trim() === "" || MARKDOWN_HEADING.test(line.trim()));
}

export function parseText(content: string, kind: SourceKind = "journal"): ParsedItem[] {
  const normalised = content.replace(/\r\n?/g, "\n");
  const entries: ParsedItem[] = [];
  let current: { date: string | null; lines: string[] } | null = null;
  let sawDate = false;

  const flush = () => {
    const text = current?.lines.join("\n").trim();
    if (current && text) entries.push({ kind, date: current.date, text });
  };

  for (const line of normalised.split("\n")) {
    const d = headingDate(line);
    if (d) {
      sawDate = true;
      flush();
      // Keep any text that follows the date on the same line.
      current = { date: d, lines: [line.trim()] };
    } else {
      current ??= { date: null, lines: [] };
      current.lines.push(line);
    }
  }
  flush();

  if (sawDate) return entries.filter(isContent);

  // No dated headings: fall back to paragraphs, each carrying any inline date.
  return normalised
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p): ParsedItem => ({ kind: "notes", date: extractDate(p), text: p }))
    .filter(isContent);
}

/** Splits an over-long entry into parts so nothing is cut off, keeping its date. */
export function splitLong(item: ParsedItem, max: number = LIMITS.itemChars): ParsedItem[] {
  if (item.text.length <= max) return [item];
  const parts: ParsedItem[] = [];
  let rest = item.text;
  while (rest.length > 0) {
    let cut = rest.length <= max ? rest.length : rest.lastIndexOf(" ", max);
    if (cut <= 0) cut = max;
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

/** Parses one source and splits long entries; this is the only place splitting happens. */
export function parseSource(source: Source): ParsedItem[] {
  let items: ParsedItem[];
  switch (detectKind(source.name, source.content)) {
    case "ics":
      items = parseIcs(source.content);
      break;
    case "json":
      items = parseJson(source.content);
      break;
    case "csv":
      items = parseCsv(source.content);
      break;
    default:
      items = parseText(source.content, /retro|log|project/i.test(source.name) ? "notes" : "journal");
  }
  return items.flatMap((item) => splitLong(item));
}

export class EvidenceTooLargeError extends AppError {
  constructor() {
    super(
      `These sources add up to more than ${LIMITS.evidenceChars.toLocaleString("en-US")} characters of evidence. Remove a source or trim it, so nothing is silently left out.`,
      413,
    );
  }
}

/** Parses every source and numbers items E1..En in a stable order (by date, undated last). */
export function buildEvidence(sources: Source[]): EvidenceItem[] {
  const all: Omit<EvidenceItem, "id">[] = [];
  let total = 0;
  sources.forEach((src, sIdx) => {
    for (const item of parseSource(src)) {
      total += item.text.length;
      // Stop as soon as the budget is exceeded instead of parsing everything first.
      if (total > LIMITS.evidenceChars) throw new EvidenceTooLargeError();
      all.push({ sourceId: `S${sIdx + 1}`, sourceName: src.name, kind: item.kind, date: item.date, text: item.text, private: false });
    }
  });

  // Array.prototype.sort is stable, so items on the same date keep their source order.
  all.sort((a, b) => {
    if (a.date === b.date) return 0;
    if (!a.date) return 1;
    if (!b.date) return -1;
    return a.date < b.date ? -1 : 1;
  });
  return all.map((item, i) => ({ id: `E${i + 1}`, ...item }));
}

// ---------- Source list ----------

const ACCEPTED = new RegExp(`\\.(${ACCEPTED_EXTENSIONS.join("|")})$`, "i");

export function isAcceptedFile(name: string): boolean {
  return ACCEPTED.test(name);
}

/** Adds sources, replacing any with the same name. Problems are reported for the UI, never thrown. */
export function mergeSources(current: Source[], incoming: Source[]): { sources: Source[]; errors: string[] } {
  const errors: string[] = [];
  const merged = [...current];
  for (const src of incoming) {
    if (src.content.length > LIMITS.sourceChars) {
      errors.push(`"${src.name}" is too large (over ${LIMITS.sourceChars.toLocaleString("en-US")} characters). Split it or trim it first.`);
      continue;
    }
    const existing = merged.findIndex((s) => s.name === src.name);
    if (existing >= 0) merged[existing] = src;
    else merged.push(src);
  }
  if (merged.length > LIMITS.sources) {
    return { sources: current, errors: [...errors, `You can add up to ${LIMITS.sources} sources.`] };
  }
  return { sources: merged, errors };
}
