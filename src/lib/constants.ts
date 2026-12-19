/**
 * Enumerations and size limits shared by the browser, the API routes and the schemas.
 * Kept free of zod so client components can import it without shipping the validator.
 */

export const SOURCE_KINDS = ["journal", "calendar", "csv", "json", "notes"] as const;
export const INSIGHT_KINDS = ["pattern", "turning_point", "blind_spot", "highlight", "drain"] as const;
export const CONFIDENCE = ["high", "medium", "low"] as const;
export const ENERGY = ["energising", "mixed", "draining", "unknown"] as const;
export const TONES = ["warm", "candid", "playful", "professional"] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];
export type InsightKind = (typeof INSIGHT_KINDS)[number];
export type Confidence = (typeof CONFIDENCE)[number];
export type Tone = (typeof TONES)[number];

/** Request header marking a gzip-compressed body (a custom name, so no proxy tries to decode it). */
export const BODY_ENCODING_HEADER = "x-body-encoding";

/** File types the parser understands. */
export const ACCEPTED_EXTENSIONS = ["txt", "md", "markdown", "csv", "tsv", "json", "ics"] as const;

export const LIMITS = {
  sources: 12,
  /** Characters per uploaded file. */
  sourceChars: 300_000,
  /** One evidence item; longer entries are split, never cut. */
  itemChars: 1500,
  /** All evidence together, roughly 100k tokens. Over this the user trims instead of data being dropped. */
  evidenceChars: 400_000,
  evidenceItems: 3000,
  insights: 60,
  months: 36,
  focus: 500,
  question: 2000,
  /** Chat turns sent back as context, and the length kept per turn. */
  historyTurns: 10,
  historyChars: 8000,
  preferences: 1000,
  audience: 200,
  hoursPerWeek: { min: 1, max: 80 },
  /** Request bodies: the evidence plus per-item metadata stays well under this. */
  bodyBytes: 2_500_000,
} as const;
