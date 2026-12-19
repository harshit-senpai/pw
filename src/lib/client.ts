import { BODY_ENCODING_HEADER } from "./constants";

/** Bodies smaller than this go as plain JSON: compressing them saves less than it costs. */
export const COMPRESS_OVER_CHARS = 32 * 1024;

/**
 * Serialises a request body, gzip-compressing large ones. Evidence is repetitive
 * prose and JSON keys, so it shrinks several-fold, and it is re-sent on every AI
 * step because the server keeps nothing between requests.
 */
export async function encodeBody(body: unknown): Promise<{ body: BodyInit; headers: Record<string, string> }> {
  const json = JSON.stringify(body);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (json.length < COMPRESS_OVER_CHARS || typeof CompressionStream === "undefined") return { body: json, headers };
  const compressed = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
  return { body: await new Response(compressed).blob(), headers: { ...headers, [BODY_ENCODING_HEADER]: "gzip" } };
}

/** Browser-side helper for the app's own API. Surfaces the server's error message. */
export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const request = await encodeBody(body);
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", ...request, signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !data) {
    throw new Error(data?.error ?? `Request failed (${response.status}).`);
  }
  return data;
}

export function uid(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
