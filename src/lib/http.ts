import "server-only";
import type { z } from "zod";
import { BODY_ENCODING_HEADER, LIMITS } from "./constants";
import { AppError } from "./errors";
import { FixedWindowLimiter } from "./rate-limit";

/**
 * Reads the body as text, stopping as soon as it passes `maxBytes`, so an oversized
 * upload is rejected without being buffered in full. A gzip body (marked with
 * BODY_ENCODING_HEADER) is decompressed as it streams, and the cap applies to the
 * decompressed bytes, so a small "zip bomb" is refused just as early.
 */
async function readText(request: Request, maxBytes: number): Promise<string> {
  if (!request.body) return "";
  const encoding = request.headers.get(BODY_ENCODING_HEADER);
  if (encoding && encoding !== "gzip") throw new AppError("Unsupported body encoding.", 415);
  const stream = encoding === "gzip" ? request.body.pipeThrough(new DecompressionStream("gzip")) : request.body;

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    let next: ReadableStreamReadResult<Uint8Array>;
    try {
      next = await reader.read();
    } catch {
      throw new AppError("The request body could not be decompressed.", 400);
    }
    if (next.done) break;
    size += next.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new AppError("Request is too large.", 413);
    }
    chunks.push(next.value);
  }
  // Decode once at the end instead of growing a string chunk by chunk.
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export async function readJson<S extends z.ZodType>(request: Request, schema: S): Promise<z.infer<S>> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) throw new AppError("Expected a JSON body.", 415);

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > LIMITS.bodyBytes) throw new AppError("Request is too large.", 413);

  let body: unknown;
  try {
    body = JSON.parse(await readText(request, LIMITS.bodyBytes));
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("Body is not valid JSON.", 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` at ${issue.path.join(".")}` : "";
    throw new AppError(`Invalid request${where}: ${issue?.message ?? "unknown problem"}.`, 400);
  }
  return parsed.data;
}

export function clientIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
}

const limiter = new FixedWindowLimiter();

export function rateLimit(request: Request, limit: number, scope: string, store = limiter): void {
  if (!store.hit(`${scope}:${clientIp(request)}`, limit)) {
    throw new AppError("Too many requests. Please wait a minute and try again.", 429);
  }
}

/** Rejects cross-site POSTs: the API is only for this app's own pages. */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (!origin) return; // same-origin fetches from some browsers and server-side tools omit it
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!URL.canParse(origin) || new URL(origin).host !== host) {
    throw new AppError("Cross-origin requests are not allowed.", 403);
  }
}

export function errorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: "Unexpected server error." }, { status: 500 });
}

interface RouteOptions<S extends z.ZodType> {
  /** Rate-limit bucket name. */
  scope: string;
  /** Requests per client per minute. */
  limit: number;
  /** Request body schema. */
  body: S;
}

/**
 * Wraps a POST handler: origin check, rate limit, body parsing and validation, and
 * uniform JSON errors. The handler gets the validated body and the request (for its
 * abort signal).
 */
export function route<S extends z.ZodType>(
  options: RouteOptions<S>,
  handler: (body: z.infer<S>, request: Request) => Promise<unknown>,
) {
  return async (request: Request): Promise<Response> => {
    try {
      assertSameOrigin(request);
      rateLimit(request, options.limit, options.scope);
      const body = await readJson(request, options.body);
      return Response.json(await handler(body, request));
    } catch (error) {
      return errorResponse(error);
    }
  };
}
