import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { POST: ingest } = await import("../../app/api/ingest/route");
const { POST: story } = await import("../../app/api/story/route");
const { SAMPLE_SOURCES } = await import("../sample");

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/x", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost:3000", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/ingest", () => {
  it("parses the sample into evidence and coverage", async () => {
    const res = await ingest(req({ sources: SAMPLE_SOURCES }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.evidence[0].id).toBe("E1");
    expect(data.coverage.months).toHaveLength(12);
  });

  it("rejects invalid bodies with a clear message", async () => {
    const res = await ingest(req({ sources: [] }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Invalid request/);
  });

  it("rejects malformed JSON and wrong content types", async () => {
    expect((await ingest(req("{bad"))).status).toBe(400);
    const plain = new Request("http://localhost:3000/api/x", { method: "POST", body: "x", headers: { host: "localhost:3000" } });
    expect((await ingest(plain)).status).toBe(415);
  });

  it("rejects cross-origin posts", async () => {
    const res = await ingest(req({ sources: SAMPLE_SOURCES }, { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
  });
});

describe("POST /api/story", () => {
  it("refuses when everything is private, without calling the model", async () => {
    const evidence = [{ id: "E1", sourceId: "S1", sourceName: "a.md", kind: "journal", date: null, text: "secret", private: true }];
    const res = await story(req({ evidence, insights: [], months: [], headline: "", tone: "warm", audience: "" }));
    expect(res.status).toBe(422);
  });
});
