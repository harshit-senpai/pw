/**
 * The team test dataset, served as static files from public/test-data. Listed here so
 * the app can offer each file for download; a test keeps this list and the folder in step.
 */
export const TEST_DATA_PATH = "/test-data";

export const TEST_DATA_FILES = [
  { name: "README.md", label: "Testing guide", format: "what to expect, step by step" },
  { name: "team-retros-2026.md", label: "Team retros", format: "Markdown" },
  { name: "sprint-calendar-2026.ics", label: "Team calendar", format: "iCalendar" },
  { name: "incidents-2026.json", label: "Incident log", format: "JSON" },
  { name: "team-spend-2026.csv", label: "Team spending", format: "CSV" },
  { name: "standup-notes.txt", label: "Standup notes", format: "plain text" },
  { name: "lead-1on1-notes-PRIVATE.md", label: "Private 1:1 notes", format: "Markdown, mark it private" },
] as const;
