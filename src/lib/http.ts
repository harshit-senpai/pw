import "server-only";
import type { z } from "zod";
import { AiError } from "./ai";

/** Upper bound on any request body; evidence stays well under this. */
const MAX_BODY_BYTES = 2_500_000;

export class HttpError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new HttpError("Expected a JSON body.", 415);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) throw new HttpError("Request is too large.", 413);

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw new HttpError("Request is too large.", 413);

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    throw new HttpError("Body is not valid JSON.", 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` at ${issue.path.join(".")}` : "";
    throw new HttpError(`Invalid request${where}: ${issue?.message ?? "unknown problem"}.`, 400);
  }
  return parsed.data;
}

// ---------- Rate limiting ----------

/**
 * Fixed-window, in-memory limiter per client IP. Good enough for a single instance;
 * a multi-instance deployment would move this to a shared store.
 */
const WINDOW_MS = 60_000;
const buckets = new Map<string, { count: number; reset: number }>();

export function rateLimit(request: Request, limit: number, scope: string): void {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.reset < now) {
    buckets.set(key, { count: 1, reset: now + WINDOW_MS });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    }
    return;
  }
  bucket.count++;
  if (bucket.count > limit) {
    throw new HttpError("Too many requests. Please wait a minute and try again.", 429);
  }
}

/** Rejects cross-site POSTs: the API is only for this app's own pages. */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // same-origin fetches from some browsers and server-side tools omit it
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new HttpError("Cross-origin requests are not allowed.", 403);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError("Bad origin.", 403);
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof HttpError || error instanceof AiError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: "Unexpected server error." }, { status: 500 });
}

/** Wraps a route: origin check, rate limit, and uniform JSON errors. */
export function route(scope: string, limit: number, handler: (request: Request) => Promise<Response>) {
  return async (request: Request): Promise<Response> => {
    try {
      assertSameOrigin(request);
      rateLimit(request, limit, scope);
      return await handler(request);
    } catch (error) {
      return errorResponse(error);
    }
  };
}
