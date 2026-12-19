import { AppError } from "./errors";
import { buildEvidence, type Source } from "./ingest";
import type { EvidenceItem } from "./schemas";

export interface ParseRequest {
  id: number;
  sources: Source[];
}

export type ParseReply =
  | { id: number; ok: true; evidence: EvidenceItem[] }
  | { id: number; ok: false; message: string; status: number };

let worker: Worker | null = null;
let workerBroken = false;
let nextId = 0;
const pending = new Map<number, { resolve: (e: EvidenceItem[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined") return null;
  if (!worker) {
    worker = new Worker(new URL("./ingest.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<ParseReply>) => {
      const call = pending.get(data.id);
      if (!call) return;
      pending.delete(data.id);
      if (data.ok) call.resolve(data.evidence);
      else call.reject(new AppError(data.message, data.status));
    };
    worker.onerror = () => {
      // The worker could not start (for example, blocked by policy): parse on the main thread from now on.
      workerBroken = true;
      worker?.terminate();
      worker = null;
      for (const [id, call] of pending) {
        pending.delete(id);
        call.reject(new Error("worker unavailable"));
      }
    };
  }
  return worker;
}

/**
 * Turns sources into numbered evidence. In the browser this runs in a Web Worker,
 * so parsing a few megabytes never blocks typing or scrolling; where workers are
 * unavailable it falls back to parsing in place. Size errors keep their 413 status.
 */
export async function parseSources(sources: Source[]): Promise<EvidenceItem[]> {
  const w = getWorker();
  if (!w) return buildEvidence(sources);
  const id = nextId++;
  try {
    return await new Promise<EvidenceItem[]>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage({ id, sources } satisfies ParseRequest);
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    return buildEvidence(sources);
  }
}
