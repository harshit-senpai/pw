import { LIMITS } from "./constants";
import type { Source } from "./ingest";
import type { EvidenceItem } from "./schemas";

/** Messages between the page and the parsing worker (src/lib/ingest.worker.ts). */

export interface ParseRequest {
  id: number;
  sources: Source[];
}

export type ParseReply =
  | { id: number; ok: true; evidence: EvidenceItem[] }
  | { id: number; ok: false; message: string; status: number };

/** The worker parses nothing it has not checked: shape, source count and size limits match the upload rules. */
export function isParseRequest(data: unknown): data is ParseRequest {
  if (!data || typeof data !== "object") return false;
  const { id, sources } = data as Record<string, unknown>;
  return (
    Number.isSafeInteger(id) &&
    Array.isArray(sources) &&
    sources.length >= 1 &&
    sources.length <= LIMITS.sources &&
    sources.every(
      (s) =>
        s !== null &&
        typeof s === "object" &&
        typeof s.name === "string" &&
        s.name.length >= 1 &&
        s.name.length <= 200 &&
        typeof s.content === "string" &&
        s.content.length <= LIMITS.sourceChars,
    )
  );
}
