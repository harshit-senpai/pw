# Year-in-Review Analyst

A GenAI assistant that turns a person's or team's year into an honest, evidence-backed reflection. Bring journal notes, calendar exports, expense or activity CSVs, project logs or retros. Claude finds the patterns, turning points and blind spots, ties every insight to specific source items, and says plainly when the evidence is thin. You can ask anything about your year, challenge the conclusions, turn them into a realistic plan, and write a shareable story that leaves out anything you mark private.

Built with Next.js (App Router), TypeScript, Tailwind CSS and the Anthropic SDK (Claude Opus 5.5).

## Run it

```bash
npm install
cp .env.example .env.local   # then put your key in it, or export ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3000
```

Click **Try a sample year** to load a fictional designer's 2026 (journal, calendar, spending and a project log) without uploading anything personal.

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit and route tests (Vitest) |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint |

## How it works

```
Browser (state in localStorage)                  Next.js route handlers (stateless)
───────────────────────────────                  ──────────────────────────────────
1 Bring your year  ── sources ─────────────────▶ POST /api/ingest   parse → numbered evidence E1..En (no AI)
   mark items/sources private                    
2 Insights         ── evidence ────────────────▶ POST /api/analyze  Claude → insights, months, gaps
                                                   └ citations validated; unsupported claims downgraded
3 Ask & challenge  ── evidence + insights + Q ──▶ POST /api/ask      Claude → cited answer, keep/revise/withdraw
4 Plan             ── insights + preferences ──▶ POST /api/plan     Claude → goals, guardrails, capacity check
5 Story            ── evidence + insights ─────▶ POST /api/story    private material removed BEFORE the model call
```

- **Evidence first.** `src/lib/ingest.ts` deterministically parses Markdown/text journals (split on dated headings), CSV/TSV (quoted fields, any delimiter), iCalendar `.ics`, and JSON into small, dated items numbered `E1..En`. Long entries are split, never truncated; oversized uploads are refused with a message rather than silently cut.
- **Grounding.** Every model call uses structured outputs (Zod schemas in `src/lib/schemas.ts`). `groundAnalysis` drops citations that point to non-existent items and lowers confidence when an insight loses its support or rests on a single item. Coverage per month is computed before any AI runs, so thin months are visible and passed to the model.
- **Honesty.** Each insight carries a confidence level and a one-line note on how strong the evidence is; the analysis also lists what the data cannot answer and which sources would close each gap.
- **Challenge and reshape.** Pick an insight and say why you disagree. Claude re-examines the evidence and proposes keep, revise or withdraw; you decide whether to apply it. Revised and withdrawn insights flow into the plan and story.
- **Privacy.** Mark individual items, whole sources, or insights as private. `buildShareableContext` (server-side, unit-tested) removes private evidence, private or withdrawn insights, and anything that cites private evidence before the story prompt is built, so the model never sees it. Citation markers are stripped from the shared text.

## Security

- The Anthropic key is read on the server only (`ANTHROPIC_API_KEY`, or an `ant auth login` profile). The browser never sees it.
- All request bodies are validated with Zod, capped in size, and must be JSON. Cross-origin POSTs are rejected; each AI route is rate-limited per IP (in-memory, single instance).
- Evidence is wrapped in tagged blocks and prompts tell the model to treat it as data, never instructions; attempts to close the tag are neutralised.
- Strict security headers (CSP, `frame-ancestors 'none'`, `nosniff`, no referrer) and `Cache-Control: no-store` on the API.
- Nothing is stored on the server. Your workspace lives in your browser's localStorage; **Delete my data** clears it.
- Model refusals, length limits and API errors are mapped to clear user-facing messages without leaking internals.

## Efficiency

- The evidence block and system prompts are sent with prompt caching, so follow-up questions about the same year are faster and cheaper.
- Effort is tuned per route (`low` for chat answers, `medium` for analysis, plan and story); responses stream server-side to avoid timeouts.
- Parsing, coverage, citation checks and privacy filtering are plain functions, with no extra model calls.

## Accessibility

Keyboard-operable tabs (arrow keys, Home/End), a skip link, visible focus rings, labelled form controls, live regions for long-running AI steps, a native modal `<dialog>` for evidence, an accessible table behind the coverage chart, and energy labels that use text and symbols rather than colour alone. Respects `prefers-reduced-motion`. Layout reflows down to phone width.

## Project layout

```
src/app/api/*/route.ts     ingest, analyze, ask, plan, story, sample
src/lib/ingest.ts          parsers and evidence numbering
src/lib/evidence.ts        coverage, prompt formatting, citation grounding, privacy boundary
src/lib/ai.ts              the single Claude client and structured-output call
src/lib/prompts.ts         system prompts
src/lib/schemas.ts         Zod contracts for requests and model outputs
src/lib/workspace.ts       client state reducer and persistence
src/components/*           the five screens and shared UI
src/lib/__tests__/*        Vitest suites
```
