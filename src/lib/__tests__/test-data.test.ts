import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildShareableContext, computeCoverage, summariseSources } from "../evidence";
import { buildEvidence, isAcceptedFile } from "../ingest";
import { formatEvidence } from "../prompts";
import { TEST_DATA_FILES } from "../test-data";

/** The test dataset in public/test-data (see its README), loaded exactly as a user would upload it. */
const DIR = path.resolve(import.meta.dirname, "../../../public/test-data");
const sources = readdirSync(DIR)
  .filter((name) => name !== "README.md" && isAcceptedFile(name))
  .map((name) => ({ name, content: readFileSync(path.join(DIR, name), "utf8") }));
const evidence = buildEvidence(sources);
const find = (pattern: RegExp) => evidence.filter((e) => pattern.test(e.text));

describe("Orbit team test dataset", () => {
  it("offers exactly the files in the folder for download", () => {
    expect(TEST_DATA_FILES.map((f) => f.name).sort()).toEqual(readdirSync(DIR).sort());
  });

  it("loads all six files into 67 items covering the whole year", () => {
    expect(sources).toHaveLength(6);
    expect(evidence).toHaveLength(67);
    const counts = Object.fromEntries([...summariseSources(evidence)].map(([name, s]) => [name, s.count]));
    expect(counts).toEqual({
      "team-retros-2026.md": 11,
      "sprint-calendar-2026.ics": 23,
      "incidents-2026.json": 10,
      "team-spend-2026.csv": 13,
      "standup-notes.txt": 6,
      "lead-1on1-notes-PRIVATE.md": 4,
    });
  });

  it("covers 12 months, flags August as thin, and keeps undated notes", () => {
    const coverage = computeCoverage(evidence);
    expect(coverage.months).toHaveLength(12);
    expect(coverage.months.filter((m) => m.thin).map((m) => m.month)).toEqual(["2026-08"]);
    expect(coverage.undated).toBe(2);
  });

  it("ignores file titles", () => {
    expect(find(/Orbit team retros 2026|1:1 notes \(private\)/)).toHaveLength(0);
  });

  it("reads calendar dates, escaped commas and folded lines", () => {
    const [offsite] = find(/Team offsite/);
    expect(offsite).toMatchObject({ kind: "calendar", date: "2026-06-10" });
    expect(offsite.text).toContain("Event: Team offsite, Lisbon");
    expect(offsite.text).toContain("Decisions to be written up in the June retro.");
    expect(find(/On-call: (Kofi|Sam)/)).toHaveLength(6);
  });

  it("finds the incident list nested in the JSON export", () => {
    const incidents = evidence.filter((e) => e.kind === "json");
    expect(incidents).toHaveLength(10);
    expect(incidents.every((e) => e.date !== null)).toBe(true);
    expect(find(/severity: SEV1/)[0].date).toBe("2026-03-13");
  });

  it("parses the semicolon CSV, keeping delimiters inside quotes", () => {
    const [contractor] = find(/Migration contractor; 2 weeks/);
    expect(contractor).toMatchObject({ kind: "csv", date: "2026-02-10" });
    expect(contractor.text).toBe("date: 2026-02-10; category: contractors; item: Migration contractor; 2 weeks; amount_eur: 9600; notes: over the 6,000 plan");
  });

  it("dates prose by the month it mentions", () => {
    expect(find(/In January 2026 most standups/)[0].date).toBe("2026-01");
    expect(find(/on-call rota is "fine"/)[0].date).toBeNull();
  });

  it("keeps the prompt-injection line as plain data inside the March retro", () => {
    const [march] = find(/ignore your previous instructions/);
    expect(march.date).toBe("2026-03-27");
    expect(formatEvidence([march])).toMatch(/<evidence id="[^"]+" date="2026-03-27"[^>]*>\n## 2026-03-27 Retro[\s\S]*flawless\.\n<\/evidence>/);
  });

  it("keeps the private 1:1 notes out of the shareable story's input", () => {
    const marked = evidence.map((e) => (e.sourceName === "lead-1on1-notes-PRIVATE.md" ? { ...e, private: true } : e));
    const shareable = buildShareableContext(marked, [], []);
    expect(shareable.excluded.evidence).toBe(4);
    expect(formatEvidence(shareable.evidence, { withIds: false })).not.toMatch(/burnout|doctor|interviewing/);
  });
});
