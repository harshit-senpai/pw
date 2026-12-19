import { describe, expect, it } from "vitest";
import { LIMITS } from "../constants";
import {
  buildEvidence,
  detectKind,
  EvidenceTooLargeError,
  extractDate,
  isAcceptedFile,
  mergeSources,
  parseCsv,
  parseCsvRows,
  parseIcs,
  parseJson,
  parseSource,
  parseText,
} from "../ingest";
import { SAMPLE_SOURCES } from "../sample";

describe("extractDate", () => {
  it.each([
    ["2026-03-14", "2026-03-14"],
    ["2026/3/4", "2026-03-04"],
    ["20260314T090000Z", "2026-03-14"],
    ["14/03/2026", "2026-03-14"],
    ["03/04/2026", "2026-03-04"],
    ["March 3, 2026", "2026-03-03"],
    ["3rd Mar 2026", "2026-03-03"],
    ["Sept 9 2026", "2026-09-09"],
    ["September 2026", "2026-09"],
    ["2026-11", "2026-11"],
    ["Journal 2026", null],
    ["no date here", null],
    ["2026-02-30", null],
  ])("%s -> %s", (input, expected) => {
    expect(extractDate(input)).toBe(expected);
  });
});

describe("CSV parsing", () => {
  it("handles quoted fields with delimiters, escaped quotes and newlines", () => {
    const rows = parseCsvRows('a,b\n"x, y","say ""hi""\nthere"\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });

  it("handles CRLF, blank lines, trailing delimiters and a missing final newline", () => {
    expect(parseCsvRows("a,b\r\n\r\n1,\r\n2,3")).toEqual([
      ["a", "b"],
      ["1", ""],
      ["2", "3"],
    ]);
  });

  it("keeps an unterminated quoted field rather than losing it", () => {
    expect(parseCsvRows('a\n"open')).toEqual([["a"], ["open"]]);
  });

  it("turns rows into dated items using the date column", () => {
    const items = parseCsv("date,description,amount\n2026-02-09,Food delivery,720\n2026-03-01,Books,300\n");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: "csv", date: "2026-02-09" });
    expect(items[0].text).toContain("description: Food delivery");
  });

  it("prefers the date column over other dates in the row", () => {
    const [item] = parseCsv("note,when\nmoved from 2025-01-01 plan,2026-06-01\n");
    expect(item.date).toBe("2026-06-01");
  });

  it("falls back to any date in the row when there is no date column", () => {
    const [item] = parseCsv("what,notes\nRun,done on 2026-04-02\n");
    expect(item.date).toBe("2026-04-02");
  });

  it("detects semicolon delimiters", () => {
    const items = parseCsv("day;what\n2026-01-01;Run\n");
    expect(items[0].text).toBe("day: 2026-01-01; what: Run");
  });
});

describe("ICS parsing", () => {
  it("reads events with folded lines, parameters and escapes", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "DTSTART;TZID=Asia/Kolkata:20260410T090000",
      "DTEND;TZID=Asia/Kolkata:20260410T100000",
      "SUMMARY:Planning\\, Q2",
      "LOCATION:Room 4",
      "DESCRIPTION:Long notes that are",
      "  folded onto a second line",
      "END:VEVENT",
      "BEGIN:VEVENT",
      "DTSTART:20260411",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const items = parseIcs(ics);
    expect(items).toHaveLength(1); // the second event has no summary or description
    expect(items[0].date).toBe("2026-04-10");
    expect(items[0].text).toContain("Event: Planning, Q2");
    expect(items[0].text).toContain("Location: Room 4");
    expect(items[0].text).toContain("folded onto a second line");
  });
});

describe("JSON parsing", () => {
  it("finds a nested array of records", () => {
    const items = parseJson(JSON.stringify({ data: { entries: [{ when: "2026-05-01", note: "Kickoff" }] } }));
    expect(items).toEqual([{ kind: "json", date: "2026-05-01", text: "when: 2026-05-01; note: Kickoff" }]);
  });

  it("falls back to text when JSON is invalid", () => {
    expect(parseJson("{not json")[0].kind).toBe("notes");
  });

  it("keeps a long non-record document whole, split rather than cut", () => {
    const doc = { summary: "word ".repeat(LIMITS.itemChars) };
    const items = parseSource({ name: "doc.json", content: JSON.stringify(doc) });
    expect(items.length).toBeGreaterThan(1);
    expect(items.map((i) => i.text).join(" ").split("word").length - 1).toBe(LIMITS.itemChars);
  });
});

describe("text parsing", () => {
  it("splits journals on dated headings and ignores dates mid-sentence", () => {
    const items = parseText("## 2026-01-04\nNew year.\nMet Sam on 2026-01-05 too.\n\n## 2026-01-19\nGood week.");
    expect(items.map((i) => i.date)).toEqual(["2026-01-04", "2026-01-19"]);
    expect(items[0].text).toContain("Met Sam");
  });

  it("splits undated notes into paragraphs", () => {
    const items = parseText("First thought.\n\nSecond thought in March 2026.");
    expect(items).toHaveLength(2);
    expect(items[1].date).toBe("2026-03");
  });

  it("does not count a file title as evidence, with or without dated entries", () => {
    expect(parseText("# Journal 2026\n\n## 2026-01-04\nNew year.").map((i) => i.date)).toEqual(["2026-01-04"]);
    expect(parseText("# My notes\n## Work\n\nShipped it.").map((i) => i.text)).toEqual(["Shipped it."]);
  });

  it("splits long entries instead of truncating them, once", () => {
    const long = "word ".repeat(LIMITS.itemChars);
    const items = parseSource({ name: "journal.md", content: `## 2026-01-01\n${long}` });
    expect(items.length).toBeGreaterThan(1);
    expect(items.every((i) => i.text.length <= LIMITS.itemChars && i.date === "2026-01-01")).toBe(true);
    expect(items.map((i) => i.text).join(" ").split(/\s+/).filter((w) => w === "word")).toHaveLength(LIMITS.itemChars);
  });
});

describe("buildEvidence", () => {
  it("detects source kinds", () => {
    expect(detectKind("cal.ics", "")).toBe("ics");
    expect(detectKind("x.txt", "[{}]")).toBe("json");
    expect(detectKind("x.csv", "")).toBe("csv");
    expect(detectKind("journal.md", "hello")).toBe("text");
  });

  it("numbers items E1..En sorted by date with undated last, keeping source order on ties", () => {
    const evidence = buildEvidence([
      { name: "notes.txt", content: "An undated thought." },
      { name: "log.csv", content: "date,what\n2026-05-01,B\n2026-01-01,A\n2026-01-01,A2\n" },
    ]);
    expect(evidence.map((e) => [e.id, e.date, e.sourceId])).toEqual([
      ["E1", "2026-01-01", "S2"],
      ["E2", "2026-01-01", "S2"],
      ["E3", "2026-05-01", "S2"],
      ["E4", null, "S1"],
    ]);
    expect(evidence.slice(0, 2).map((e) => e.text)).toEqual(["date: 2026-01-01; what: A", "date: 2026-01-01; what: A2"]);
    expect(evidence.every((e) => e.private === false)).toBe(true);
  });

  it("refuses oversized input instead of silently dropping it, with a 413 status", () => {
    const content = `date,text\n${Array.from({ length: 400 }, (_, i) => `2026-01-01,${"x".repeat(1400)} ${i}`).join("\n")}`;
    expect(content.length).toBeGreaterThan(LIMITS.evidenceChars);
    expect(() => buildEvidence([{ name: "big.csv", content }])).toThrow(EvidenceTooLargeError);
    try {
      buildEvidence([{ name: "big.csv", content }]);
    } catch (e) {
      expect((e as EvidenceTooLargeError).status).toBe(413);
    }
  });

  it("parses the bundled sample into a full, dated year", () => {
    const evidence = buildEvidence(SAMPLE_SOURCES);
    expect(evidence.length).toBeGreaterThan(80);
    const months = new Set(evidence.filter((e) => e.date).map((e) => e.date!.slice(0, 7)));
    expect(months.size).toBe(12);
  });
});

describe("source list", () => {
  const src = (name: string, content = "x") => ({ name, content });

  it("accepts only supported file types", () => {
    expect(isAcceptedFile("Year.MD")).toBe(true);
    expect(isAcceptedFile("cal.ics")).toBe(true);
    expect(isAcceptedFile("photo.png")).toBe(false);
    expect(isAcceptedFile("notes.md.exe")).toBe(false);
  });

  it("adds new sources and replaces ones with the same name", () => {
    const { sources, errors } = mergeSources([src("a.md", "old")], [src("a.md", "new"), src("b.md")]);
    expect(sources).toEqual([src("a.md", "new"), src("b.md")]);
    expect(errors).toEqual([]);
  });

  it("reports every problem instead of keeping only the last", () => {
    const big = "x".repeat(LIMITS.sourceChars + 1);
    const { sources, errors } = mergeSources([], [src("big1.md", big), src("ok.md"), src("big2.md", big)]);
    expect(sources.map((s) => s.name)).toEqual(["ok.md"]);
    expect(errors).toHaveLength(2);
  });

  it("refuses to go over the source limit and leaves the list unchanged", () => {
    const current = Array.from({ length: LIMITS.sources }, (_, i) => src(`${i}.md`));
    const result = mergeSources(current, [src("one-more.md")]);
    expect(result.sources).toBe(current);
    expect(result.errors[0]).toMatch(/up to 12/);
  });
});
