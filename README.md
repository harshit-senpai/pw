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

To test with a team's year instead, open **Download test data: a team's year** in the app, or use the files in [`public/test-data/`](public/test-data/README.md): six files in every supported format, with a guide to what the analysis should find and a step-by-step test script.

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
1 Bring your year  parse files on the device → numbered evidence E1..En (no upload, no AI)
   mark items/sources private
2 Insights         ── evidence ────────────────▶ POST /api/analyze  Claude → insights, months, gaps
                                                   └ citations validated; unsupported claims downgraded
3 Ask & challenge  ── evidence + insights + Q ──▶ POST /api/ask      Claude → cited answer, keep/revise/withdraw
4 Plan             ── insights + preferences ──▶ POST /api/plan     Claude → goals, guardrails, capacity check
5 Story            ── evidence + insights ─────▶ POST /api/story    private material removed BEFORE the model call
```

- **Evidence first.** `src/lib/ingest.ts` deterministically parses Markdown/text journals (split on dated headings), CSV/TSV (quoted fields, any delimiter), iCalendar `.ics`, and JSON into small, dated items numbered `E1..En`. It runs in the browser, so raw files never leave the device. Long entries are split, never truncated; oversized input is refused with a message rather than silently cut.
- **Grounding.** Every model call uses structured outputs (Zod schemas in `src/lib/schemas.ts`). One rule set in `src/lib/grounding.ts` (`groundClaim`) checks every citation against the real evidence and lowers confidence when support is missing, partly invented, or a single item. It applies to insights, month summaries, chat answers (whose citations are read from the answer text) and challenge revisions. Coverage per month is computed before any AI runs, so thin months are visible and passed to the model.
- **Honesty.** Each insight carries a confidence level and a one-line note on how strong the evidence is; the analysis also lists what the data cannot answer and which sources would close each gap.
- **Challenge and reshape.** Pick an insight and say why you disagree. Claude re-examines the evidence and proposes keep, revise or withdraw; you decide whether to apply it. Revised and withdrawn insights flow into the plan and story.
- **Privacy.** Mark individual items, whole sources, or insights as private. `buildShareableContext` (unit-tested, and enforced on the server) removes private evidence, private or withdrawn insights, and anything that cites private evidence before the story prompt is built, so the model never sees it. The story's evidence is sent without ids, so there is nothing to cite.

## Security

- The Anthropic key is read on the server only (`ANTHROPIC_API_KEY`, or an `ant auth login` profile). The browser never sees it.
- Every route goes through one wrapper (`route()` in `src/lib/http.ts`): same-origin check, per-client rate limit, JSON-only bodies read with a hard byte cap (reading stops as soon as it is exceeded), strict UTF-8 decoding, and Zod validation. Compressed request bodies are refused, so nothing can expand past the cap or hide from edge inspection.
- User material (evidence, questions, chat history, preferences) is wrapped in tags it cannot close or fake, and prompts tell the model to treat it as data, never instructions.
- Strict security headers: a CSP with `frame-ancestors 'none'`, `object-src 'none'` and `worker-src 'self'`, plus HSTS, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` set to same-origin, `nosniff`, no referrer, and `Cache-Control: no-store` on the API.
- Nothing is stored on the server. Your workspace lives in your browser's localStorage; **Delete my data** clears it.
- Model refusals, length limits, timeouts and API errors are mapped to clear user-facing messages without leaking internals.

## Efficiency

- **Tokens:** the evidence block and system prompts use prompt caching, so follow-up questions read the evidence from cache. Effort is tuned per route (`low` for chat, `medium` for analysis, plan and story). Chat answers no longer repeat their citations in a separate list.
- **No wasted generation:** each Claude call is tied to the browser request, so closing the tab or leaving the screen cancels it. One 290-second deadline covers every attempt, retries included, so nothing is generated after the function's 300-second limit.
- **One parse:** the SDK validates structured output once. Each zod-to-JSON-Schema conversion is built once and reused.
- **No round trip for parsing, and no frozen page:** files are parsed on the device, in a same-origin Web Worker (`src/lib/ingest.worker.ts`) that checks every message before parsing, so a few megabytes of input never block typing or scrolling; where workers are unavailable it falls back to parsing in place. Nothing is uploaded until you ask for analysis. The parser slices CSV fields instead of building them a character at a time, finds the date column once per file, reads calendar events in one pass, and stops as soon as the size budget is exceeded.
- **Storage:** the workspace is saved one slice per key, only for the slices that changed, when the browser is idle, and flushed when the page is hidden. Sending a chat message writes the chat, not the evidence. If the browser refuses to save, you are told.
- **Rendering:** state and actions are separate contexts; search lower-cases the evidence once per change and filters at low priority; source counts are one pass; chat messages and insight cards are memoised, so typing does not re-render them.
- **Loading:** the four later screens and the sample data load on demand (preloaded when you hover or focus a tab). zod never ships to the browser.
- **Server memory:** the rate limiter prunes expired entries in O(1) amortised time and caps the number of tracked clients.

## Accessibility

Keyboard-operable tabs (arrow keys, Home/End), a skip link, visible focus rings, labelled form controls, live regions for long-running AI steps, a native modal `<dialog>` for evidence, an accessible table behind the coverage chart, and energy labels that use text and symbols rather than colour alone. Colours come from one set of named tokens. Respects `prefers-reduced-motion`. Layout reflows down to phone width.

## Testing

`npm test` runs 134 Vitest tests:
- parsers, coverage, citations, search and the privacy boundary;
- the grounding rules;
- prompt building, including the tag-escaping defence;
- the reducer and its invalidation rules;
- storage, including migration and quota failure;
- the rate limiter, with an injected clock;
- the Claude client against a mocked SDK (refusal, truncation, cancellation, timeouts, error mapping);
- request hardening (body cap, refused compression, strict UTF-8), the worker's input check, and the browser API helper;
- every API route, end to end, with only the model replaced;
- the `public/test-data/` dataset, parsed exactly as a user would upload it, and the app's download list for it.

## Project layout

```
src/app/api/*/route.ts       analyze, ask, plan, story (read → call Claude → ground → respond)
src/lib/constants.ts         enums and size limits shared by browser and server (no zod)
src/lib/ingest.ts            parsers, evidence numbering, source-list rules
src/lib/parse-sources.ts     runs the parser in a Web Worker (ingest.worker.ts), with a fallback
src/lib/parse-protocol.ts    the worker's message types and input check
src/lib/evidence.ts          coverage, citations, search, privacy boundary
src/lib/grounding.ts         one rule set that checks model output against the evidence
src/lib/prompts.ts           system prompts and per-request task builders
src/lib/ai.ts                the single Claude client and structured-output call
src/lib/http.ts              route wrapper: origin, rate limit, body cap, validation, errors
src/lib/rate-limit.ts        bounded fixed-window limiter
src/lib/schemas.ts           Zod contracts for requests, model outputs and responses
src/lib/workspace.ts         client state reducer and invalidation rules
src/lib/storage.ts           per-slice localStorage persistence
src/components/              app shell, the five screens (ingest split into parts) and shared UI
src/lib/__tests__/           Vitest suites and shared fixtures
public/test-data/            a team's year in every file format, with a testing guide (downloadable in the app)
```
