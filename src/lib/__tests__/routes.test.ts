import { beforeEach, describe, expect, it, vi } from "vitest";
import { LIMITS } from "../constants";
import { ev, insight, month } from "./fixtures";

vi.mock("server-only", () => ({}));

// The model is replaced; everything else (validation, grounding, privacy, errors) runs for real.
const callStructured = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ callStructured }));

const { POST: analyze } = await import("../../app/api/analyze/route");
const { POST: ask } = await import("../../app/api/ask/route");
const { POST: plan } = await import("../../app/api/plan/route");
const { POST: story } = await import("../../app/api/story/route");

let ip = 0;
/** Each request comes from a new client unless `client` is given, so rate limits don't leak between tests. */
const req = (body: unknown, headers: Record<string, string> = {}, client = `10.0.0.${++ip}`) =>
  new Request("http://localhost:3000/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:3000", "x-forwarded-for": client, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const evidence = [ev("E1", "2026-01-01"), ev("E2", "2026-02-01")];

/** A request whose JSON body is gzip-compressed, as the browser sends large ones. */
const gzipReq = async (body: unknown) => {
  const json = typeof body === "string" ? body : JSON.stringify(body);
  const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return new Request("http://localhost:3000/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:3000", "x-forwarded-for": `10.1.0.${++ip}`, "x-body-encoding": "gzip" },
    body: gz,
  });
};

beforeEach(() => callStructured.mockReset());

describe("request handling (shared by every route)", () => {
  it("rejects wrong content types, malformed JSON and invalid bodies with clear messages", async () => {
    const plain = new Request("http://localhost:3000/api/x", { method: "POST", body: "x", headers: { host: "localhost:3000" } });
    expect((await analyze(plain)).status).toBe(415);
    expect((await analyze(req("{bad"))).status).toBe(400);
    const invalid = await analyze(req({ evidence: [] }));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toMatch(/Invalid request at evidence/);
    expect(callStructured).not.toHaveBeenCalled();
  });

  it("rejects cross-origin posts", async () => {
    expect((await analyze(req({ evidence }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await analyze(req({ evidence }, { origin: "not a url" }))).status).toBe(403);
  });

  it("stops reading a body that is too large", async () => {
    const res = await analyze(req("x".repeat(LIMITS.bodyBytes + 1)));
    expect(res.status).toBe(413);
  });

  it("accepts gzip-compressed bodies", async () => {
    callStructured.mockResolvedValue({ headline: "h", overview: "", gaps: [], insights: [], months: [] });
    const res = await analyze(await gzipReq({ evidence }));
    expect(res.status).toBe(200);
    expect((await res.json()).headline).toBe("h");
  });

  it("measures the size cap after decompression, so a small zip bomb is refused", async () => {
    const bomb = `[${" ".repeat(LIMITS.bodyBytes + 1)}]`;
    const res = await analyze(await gzipReq(bomb));
    expect(res.status).toBe(413);
    expect(callStructured).not.toHaveBeenCalled();
  });

  it("rejects corrupt gzip and unknown encodings", async () => {
    expect((await analyze(req("not gzip at all", { "x-body-encoding": "gzip" }))).status).toBe(400);
    expect((await analyze(req({ evidence }, { "x-body-encoding": "br" }))).status).toBe(415);
  });

  it("rate-limits each client", async () => {
    callStructured.mockResolvedValue({ headline: "", overview: "", gaps: [], insights: [], months: [] });
    const statuses = [];
    for (let i = 0; i < 7; i++) statuses.push((await analyze(req({ evidence }, {}, "10.9.9.9"))).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

describe("POST /api/analyze", () => {
  it("grounds the model's insights against the real evidence", async () => {
    callStructured.mockResolvedValue({
      headline: "h",
      overview: "o",
      gaps: ["g"],
      insights: [{ kind: "drain", title: "t", claim: "c", evidence_ids: ["E9"], confidence: "high", evidence_note: "" }],
      months: [month("2026-01", ["E1"])],
    });
    const res = await analyze(req({ evidence, focus: "health" }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.insights[0]).toMatchObject({ id: "I1", confidence: "low", evidence_ids: [], dropped_citations: ["E9"] });
    const [args] = callStructured.mock.calls[0];
    expect(args.context).toContain('<evidence id="E1"');
    expect(args.task).toContain("<user_focus>health</user_focus>");
    expect(args.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("POST /api/ask", () => {
  const body = { evidence, insights: [insight("I1")], history: [], question: "Why?" };

  it("refuses a challenge to an insight that no longer exists, without calling the model", async () => {
    const res = await ask(req({ ...body, challengeInsightId: "I7" }));
    expect(res.status).toBe(404);
    expect(callStructured).not.toHaveBeenCalled();
  });

  it("returns the citations found in the answer", async () => {
    callStructured.mockResolvedValue({ answer: "January [E1].", confidence: "high", evidence_note: "n", insight_updates: [] });
    const data = await (await ask(req(body))).json();
    expect(data.evidence_ids).toEqual(["E1"]);
    expect(data.confidence).toBe("medium");
  });
});

describe("POST /api/plan", () => {
  it("totals the hours of the plan", async () => {
    const goal = { title: "g", why: "", linked_insight_ids: ["I1"], milestones: [], weekly_habit: "", hours_per_week: 2.5, risk: "", guardrail: "" };
    callStructured.mockResolvedValue({ theme: "t", rationale: "r", goals: [goal, goal], stop_doing: [], capacity_check: "" });
    const res = await plan(req({ insights: [insight("I1")], months: [], preferences: { hoursPerWeek: 6, priorities: "", constraints: "" } }));
    expect((await res.json()).total_hours).toBe(5);
  });
});

describe("POST /api/story", () => {
  it("refuses when everything is private, without calling the model", async () => {
    const res = await story(req({ evidence: [ev("E1", null, true)], insights: [], months: [], tone: "warm", audience: "" }));
    expect(res.status).toBe(422);
    expect(callStructured).not.toHaveBeenCalled();
  });

  it("sends only shareable material, without ids, and returns text without citations", async () => {
    callStructured.mockResolvedValue({ title: "My year [E1]", subtitle: "", sections: [{ heading: "h", body: "Busy [E2]." }], by_the_numbers: [], closing: "" });
    const items = [ev("E1", null, false, "public note"), ev("E2", null, true, "private diagnosis")];
    const res = await story(req({ evidence: items, insights: [insight("I1", ["E2"])], months: [], tone: "warm", audience: "" }));
    const [args] = callStructured.mock.calls[0];
    expect(args.context).toContain("public note");
    expect(args.context).not.toContain("private diagnosis");
    expect(args.context).not.toContain('id="E1"');
    expect(args.task).not.toContain("Claim I1");
    const data = await res.json();
    expect(data.story.title).toBe("My year");
    expect(data.story.sections[0].body).toBe("Busy.");
  });
});
