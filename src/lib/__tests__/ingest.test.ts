import { describe, expect, it } from "vitest";
import {
  buildEvidence,
  detectKind,
  EvidenceTooLargeError,
  extractDate,
  MAX_ITEM_CHARS,
  MAX_TOTAL_CHARS,
  parseCsv,
  parseCsvRows,
  parseIcs,
  parseJson,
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
    ["September 2026", "2026-09"],
    ["no date here", null],
    ["2026-02-30", null],
  ])("%s -> %s", (input, expected) => {
    expect(extractDate(input)).toBe(expected);
  });
});

describe("CSV parsing", () => {
  it("handles quoted fields with commas, quotes and newlines", () => {
    const rows = parseCsvRows('a,b\n"x, y","say ""hi""\nthere"\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });

  it("turns rows into dated items using the date column", () => {
    const items = parseCsv("date,description,amount\n2026-02-09,Food delivery,720\n2026-03-01,Books,300\n");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: "csv", date: "2026-02-09" });
    expect(items[0].text).toContain("description: Food delivery");
  });

  it("detects semicolon delimiters", () => {
    const items = parseCsv("day;what\n2026-01-01;Run\n");
    expect(items[0].text).toBe("day: 2026-01-01; what: Run");
  });
});

describe("ICS parsing", () => {
  it("reads events with folded lines and escapes", () => {
    const ics = [
      "BEGIN:VCALENDAR",
      "BEGIN:VEVENT",
      "DTSTART;TZID=Asia/Kolkata:20260410T090000",
      "SUMMARY:Planning\\, Q2",
      "DESCRIPTION:Long notes that are",
      "  folded onto a second line",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const [item] = parseIcs(ics);
    expect(item.date).toBe("2026-04-10");
    expect(item.text).toContain("Event: Planning, Q2");
    expect(item.text).toContain("folded onto a second line");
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

  it("splits long entries instead of truncating them", () => {
    const long = "word ".repeat(MAX_ITEM_CHARS);
    const items = parseText(`## 2026-01-01\n${long}`);
    expect(items.length).toBeGreaterThan(1);
    expect(items.every((i) => i.text.length <= MAX_ITEM_CHARS && i.date === "2026-01-01")).toBe(true);
    expect(items.map((i) => i.text).join(" ").split(/\s+/).filter((w) => w === "word")).toHaveLength(MAX_ITEM_CHARS);
  });
});

describe("buildEvidence", () => {
  it("detects source kinds", () => {
    expect(detectKind("cal.ics", "")).toBe("ics");
    expect(detectKind("x.txt", "[{}]")).toBe("json");
    expect(detectKind("x.csv", "")).toBe("csv");
    expect(detectKind("journal.md", "hello")).toBe("text");
  });

  it("numbers items E1..En sorted by date with undated last", () => {
    const evidence = buildEvidence([
      { name: "notes.txt", content: "An undated thought." },
      { name: "log.csv", content: "date,what\n2026-05-01,B\n2026-01-01,A\n" },
    ]);
    expect(evidence.map((e) => [e.id, e.date])).toEqual([
      ["E1", "2026-01-01"],
      ["E2", "2026-05-01"],
      ["E3", null],
    ]);
    expect(evidence.every((e) => e.private === false)).toBe(true);
  });

  it("refuses oversized input instead of silently dropping it", () => {
    const content = `date,text\n${Array.from({ length: 400 }, (_, i) => `2026-01-01,${"x".repeat(1400)} ${i}`).join("\n")}`;
    expect(content.length).toBeGreaterThan(MAX_TOTAL_CHARS);
    expect(() => buildEvidence([{ name: "big.csv", content }])).toThrow(EvidenceTooLargeError);
  });

  it("parses the bundled sample into a full, dated year", () => {
    const evidence = buildEvidence(SAMPLE_SOURCES);
    expect(evidence.length).toBeGreaterThan(80);
    const months = new Set(evidence.filter((e) => e.date).map((e) => e.date!.slice(0, 7)));
    expect(months.size).toBe(12);
  });
});

describe("title lines", () => {
  it("does not count a lone file title as evidence", () => {
    const items = parseText("# Journal 2026\n\n## 2026-01-04\nNew year.");
    expect(items).toHaveLength(1);
    expect(items[0].date).toBe("2026-01-04");
  });
});
