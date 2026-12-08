# Reports — Broadcast Log Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Reports → Broadcast Log tab lists everything that went to air over a free station-time range, filterable by type, customer and campaign, exportable as a Romanian-headed CSV, with each row expandable inline to listen to the clip.

**Architecture:** One query function over `play_history` (joined to media, campaigns, customers) feeds both a paged JSON endpoint and a streamed CSV endpoint, so table and file cannot disagree. Range parsing, row mapping and CSV building are pure modules with tests; the database call is a thin wrapper. The web tab is one component plus a row component.

**Tech Stack:** Fastify, Drizzle + libsql, Zod (`apps/shared`), React + React Query, vitest (`apps/api`).

**Spec:** `docs/reports-broadcast-log-design.md`

## Global Constraints

- Read-only feature: no migration, no schema change, nothing touches the mix engine, compose or recordings.
- Range is typed as `YYYY-MM-DDTHH:mm` (a `datetime-local` value) in **station time**; start included, end excluded. Follow "Time and timezone" in `CLAUDE.md`; tests start with `process.env.TZ = 'Europe/Bucharest'`. Never `new Date('YYYY-MM-DD…')` on a string; build the date from numeric parts.
- Listed rows: `confirmed = true`. Interrupted plays (`aborted = true`) are listed by default, marked `interrupted` on screen and `întrerupt` in the CSV; the **Hide interrupted plays** toggle removes them.
- The log starts on **2026-07-15** (station date; the confirmed marker did not exist before). A range starting earlier is allowed and shows the note `The broadcast log starts on 15 July 2026; nothing earlier is listed.`
- **Language:** the screen is English (headers Date, Time, Type, Title, Artist, Duration, Customer, Campaign, Source; English type and source labels). The CSV is Romanian (headers and values below).
- CSV headers, in order: `Data`, `Ora` (`HH:MM:SS`), `Tip`, `Titlu`, `Artist`, `Durată` (`m:ss`), `Client`, `Campanie`, `Sursă`. The screen shows the same nine columns.
- CSV: UTF-8 with byte-order mark, `;` separator, `\r\n` line ends, fields containing `;`, `"` or a line break quoted with `""` escaping.
- Deleted media: Title is `(deleted clip)` on screen and `(conținut șters)` in the CSV; an empty title falls back to `original_filename`.
- A range is at most **366** days; page size default **100**, max **500**.
- `apps/shared` resolves to `dist/`: run `pnpm --filter @soono/shared build` after changing it.
- No `any`, no `console.log`, no `// TODO`, no unused exports. Contrast: `text-zinc-400` minimum for hints, `text-zinc-300` for content. Every form surfaces validation failures visibly next to the Export button (`collectErrorPaths` pattern in `LiquidSoapSettings.tsx`); no `valueAsNumber` on selects, null-safe `setValueAs`.
- Do not commit, push or deploy unless Daniel asks; each task ends "stage and report".
- The live station is never touched; API checks run on a scratch copy (`RADIO_DB_PATH` pointing into the scratchpad).

## Rulings made while planning

- **Jingles have no subcategory on media** (the subcategory lives on playlists), so the design's "Jingle (identificare post / emisiune)" becomes plain **Jingle**. The type filter is the media category.
- **Envelopes air too** (show/segment openers and closers), so the type list is all seven categories, label **Deschidere/închidere** — otherwise the log would silently omit things that were broadcast.
- **No show/segment column** (Daniel, 2026-12-08): the supervisor never writes `play_history.clock_segment_id`, and plans are deleted after 90 days.
- **Totals** carry a separate `deleted` count for plays whose clip no longer exists.
- No code writes `play_history.source = 'live'` today; the label exists because the column allows it.
- The 366-day cap and page sizes are builder calls from the design, matching the Recordings tab.
- Web type-check is only green after Task 5; Tasks 1–4 verify with shared build, API type-check and API tests.

## Review Focus

- Range ending exactly at a play's start second: the play is excluded (end excluded) — Task 2 test.
- Ranges across the 2026-03-29 and 2026-10-25 clock changes cover the true elapsed time — Task 2 test.
- A spot whose campaign or customer was deleted (`campaign_id` set null) still lists, with empty Client/Campanie — Task 3 test.
- Title containing `;`, a quote or a newline survives the CSV round trip — Task 2 test.
- Filtering by type must not hide rows whose media was deleted when no type is chosen — Task 3 verification.

---

### Task 1: Shared schema, labels and row type

**Files:**
- Create: `apps/shared/src/schemas/broadcastLog.ts`
- Modify: `apps/shared/src/index.ts` (add `export * from './schemas/broadcastLog.js';`)

**Interfaces:**
- Produces:
  - `BROADCAST_LOG_TYPE_LABELS: Record<MediaCategory, { en: string; ro: string }>` — Music/Muzică, Spot/Reclamă, Promo/Promo, Jingle/Jingle, Bed/Fundal, Recording/Înregistrare, Envelope/Deschidere/închidere (for `music, spot, promo, jingle, bed, recording, envelope`).
  - `BROADCAST_LOG_SOURCE_LABELS: Record<'auto'|'live'|'manual', { en: string; ro: string }>` — Automatic/Automat, Live/Live, Manual/Manual.
  - `BROADCAST_LOG_CSV_HEADERS: readonly string[]` — the nine headers above, in order.
  - `BROADCAST_LOG_START_YMD = '2026-07-15'`.
  - `BroadcastLogQuerySchema` (zod): `from`, `to` (regex `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$`), `types` (comma string → `MediaCategory[]`, optional), `customer_id`, `campaign_id` (optional positive ints, coerced from strings), `hide_aborted` (`'true'|'false'` → boolean, default false), `page` (int ≥1, default 1), `page_size` (int 1–500, default 100). Type `BroadcastLogQuery`.
  - `BroadcastLogRow`: `{ id: number; started_at: number /* epoch ms */; media_id: number | null; category: MediaCategory | null; title: string | null /* null = clip deleted */; artist: string | null; duration_seconds: number | null; customer: string | null; campaign: string | null; source: 'auto'|'live'|'manual'; aborted: boolean }`.
  - `BroadcastLogResponse`: `{ rows: BroadcastLogRow[]; total: number; by_type: Partial<Record<MediaCategory, number>>; deleted: number; page: number; page_size: number }`.

- [ ] **Step 1:** Create the file with the exports above; reuse `MediaCategorySchema`/`MEDIA_CATEGORIES` from `./library.js`.
- [ ] **Step 2:** Run `pnpm --filter @soono/shared build`. Expected: exits 0.
- [ ] **Step 3:** Stage `apps/shared/src` and report.

### Task 2: Pure modules — range, row mapping, CSV

**Files:**
- Create: `apps/api/src/services/broadcastLog/range.ts`, `rows.ts`, `csv.ts`
- Test: `apps/api/src/services/broadcastLog/range.test.ts`, `rows.test.ts`, `csv.test.ts`

**Interfaces:**
- Consumes: Task 1 labels, `BroadcastLogRow`.
- Produces:
  - `parseRange(from: string, to: string): { ok: true; fromMs: number; toMs: number } | { ok: false; error: string }` in `range.ts`. Rejects a malformed or impossible value (`2026-02-31T10:00`, checked by round-tripping the parsed parts), `to <= from` (`'The end must be after the start.'`), and a span over 366 days (`'A report covers at most 366 days.'`).
  - `toLogRow(raw: RawLogRow): BroadcastLogRow` in `rows.ts`, where `RawLogRow` is the joined record the query returns (`id`, `started_at: Date`, `media_id`, `category`, `title`, `original_filename`, `artist`, `duration_seconds`, `customer`, `campaign`, `source`, `aborted`). Applies the filename fallback; a deleted clip gives `title: null` (each side words it in its own language).
  - `formatDuration(seconds: number): string` → `m:ss` in `rows.ts`.
  - `csvHeader(): string` (BOM + header line) and `csvLines(rows: BroadcastLogRow[]): string` (one `\r\n`-terminated line per row) in `csv.ts`, per the Global Constraints; time columns formatted in station time with local getters; interrupted rows append ` (întrerupt)` to Titlu. Two functions so the route can write a long report chunk by chunk instead of building one string.

- [ ] **Step 1: Write failing tests**
  - `range.test.ts`: `parseRange('2026-02-15T10:00','2026-03-10T00:00')` → ok with `toMs - fromMs === 22*86_400_000 + 14*3_600_000`; `parseRange('2026-03-28T12:00','2026-03-30T12:00')` → `toMs - fromMs === 47*3_600_000` (clock change, Bucharest); same for `2026-10-24T12:00`→`2026-10-26T12:00` equals `49*3_600_000`; `'2026-02-31T10:00'` → `ok:false`; `to === from` → `ok:false`; 367-day span → `ok:false`, 366-day span → ok.
  - `rows.test.ts`: null `media_id` → `title === null`; empty title → filename; `formatDuration(65.4) === '1:05'`, `formatDuration(3600) === '60:00'`.
  - `csv.test.ts`: `csvHeader()` starts with the byte-order mark and its line equals `BROADCAST_LOG_CSV_HEADERS.join(';')`; a title `He said "hi"; ok\nnext` is emitted as `"He said ""hi""; ok\nnext"`; lines end `\r\n`; an aborted row's Titlu ends ` (întrerupt)`; a `title: null` row's Titlu is `(conținut șters)`; Tip and Sursă use the `ro` labels.
- [ ] **Step 2:** `pnpm --filter api test broadcastLog` → FAIL (modules missing).
- [ ] **Step 3:** Implement the three modules per the signatures. `parseRange` builds `new Date(y, m-1, d, h, mi)` from numeric parts and verifies each part round-trips.
- [ ] **Step 4:** `pnpm --filter api test broadcastLog` → PASS; `pnpm --filter api type-check` → 0 errors.
- [ ] **Step 5:** Stage and report.

### Task 3: Query function and the two endpoints

**Files:**
- Create: `apps/api/src/services/broadcastLog/query.ts`, `apps/api/src/routes/broadcastLog.ts`
- Modify: `apps/api/src/index.ts` (import and `fastify.register(broadcastLogRoutes)` beside `recordingsRoutes`, line ~127)

**Interfaces:**
- Consumes: Task 1 schema/types; Task 2 `parseRange`, `toLogRow`, `csvHeader`, `csvLines`.
- Produces:
  - `queryBroadcastLog(q: { fromMs: number; toMs: number; types?: MediaCategory[]; customerId?: number; campaignId?: number; hideAborted: boolean }, paging: { limit: number; offset: number }): Promise<{ rows: BroadcastLogRow[]; total: number; byType: Partial<Record<MediaCategory, number>>; deleted: number }>` in `query.ts`. Left-joins `media`, `campaigns`, `customers` onto `play_history`; `started_at >= from AND < to`, `confirmed = 1`, `aborted = 0` only when hidden; type filter on `media.category` (rows with no media pass only when no type filter is set); ordered `started_at, id`; `total`, `byType` and `deleted` (rows with no media) come from the same `WHERE`. The CSV route calls it page after page (5,000 rows at a time) and writes each chunk to the response, so a year-long report is never held in memory whole. Mind the Drizzle select-column qualification gotcha (qualify any interpolated `${col}` in a selected `sql`).
  - `GET /reports/broadcast-log` — validates with `BroadcastLogQuerySchema` (400 with `{ errors }` on failure, 400 `{ error }` when `parseRange` fails), returns `BroadcastLogResponse`.
  - `GET /reports/broadcast-log.csv` — same validation and filters, all rows, written in chunks, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="jurnal-emisie_<from>_<to>.csv"` (`:` replaced by `-`).

- [ ] **Step 1:** Implement `query.ts` and the route file as specified.
- [ ] **Step 2:** `pnpm --filter api type-check` → 0 errors.
- [ ] **Step 3: Verify on a scratch DB.** Copy the dev DB into the scratchpad, point `RADIO_DB_PATH` at it, start the API, and with a throwaway node script insert six `play_history` rows (one confirmed music, one confirmed spot with a campaign, one unconfirmed, one aborted, one confirmed with `media_id` null, one spot whose campaign has since been deleted). Expected from `GET /reports/broadcast-log?from=…&to=…`: the unconfirmed row absent and the aborted one present; `hide_aborted=true` removes it; `types=spot` returns only the spots (the deleted-media row absent); with no `types` the deleted-media row appears with `title: null` and `deleted` is 1; the deleted-campaign spot lists with empty `customer`/`campaign`; `total` equals the row count across pages with `page_size=2`; the CSV has the same rows as the unpaged JSON.
- [ ] **Step 4:** Stage and report (include the scratch outputs).

### Task 4: Web API client

**Files:**
- Modify: `apps/web/src/api.ts` (beside the recordings functions)

**Interfaces:**
- Consumes: Task 1 types.
- Produces: `fetchBroadcastLog(q: BroadcastLogQueryInput): Promise<BroadcastLogResponse>` and `broadcastLogCsvUrl(q: BroadcastLogQueryInput): string` (a plain `/api/reports/broadcast-log.csv?…` URL so the browser downloads it directly), where `BroadcastLogQueryInput` is the query as strings/optionals as the form holds it. Both build the query string with one shared helper that omits empty values.

- [ ] **Step 1:** Add both functions and the helper.
- [ ] **Step 2:** `pnpm --filter @soono/shared build && pnpm --filter api type-check` → 0 errors (web check waits for Task 5).
- [ ] **Step 3:** Stage and report.

### Task 5: Broadcast Log tab

**Files:**
- Create: `apps/web/src/pages/reports/BroadcastLogTab.tsx`, `BroadcastLogRow.tsx`
- Modify: `apps/web/src/pages/reports/ReportsPage.tsx` (replace the `ComingSoon page="Broadcast Log"` line and drop the now-unneeded wording in the header comment; keep `ComingSoon` for Campaigns)

**Interfaces:**
- Consumes: Task 4 client; `BROADCAST_LOG_TYPE_LABELS`, `BROADCAST_LOG_SOURCE_LABELS`; `fetchCustomers`, `fetchCampaigns(customerId?)`; `libraryAudioUrl`-style helper at `apps/web/src/api.ts:449` for the audio `src`.
- Produces: `<BroadcastLogTab />`; `<BroadcastLogRow row={BroadcastLogRow} open={boolean} onToggle={() => void} />`.

- [ ] **Step 1: Filter bar.** From / to `datetime-local` inputs (defaults today 00:00 → now, from `localYmd()`), type checkboxes (all seven labels; none ticked = all), customer select, campaign select narrowed by the chosen customer, **Hide interrupted plays** checkbox, **Export CSV** button (an `<a href={broadcastLogCsvUrl(...)}>` styled as a button). Validate with `BroadcastLogQuerySchema`; a failure shows an error summary beside Export and disables nothing silently. An end not after the start shows the API's message. A start before `BROADCAST_LOG_START_YMD` shows the log-start note from Global Constraints.
- [ ] **Step 2: Totals line and table.** Above the table: `N plays — Music X · Spot Y … · Deleted Z` from `by_type` and `deleted` (zero counts omitted). The nine columns with English headers and `en` labels; interrupted rows show `interrupted` in `text-zinc-400`; a `title: null` row shows `(deleted clip)`. Paging with previous/next and `page_size` fixed at 100. Empty range shows `Nothing was played in this range.`; load and error states shown.
- [ ] **Step 3: Row expansion.** Clicking a row toggles one open at a time; open shows title, artist, filename, duration, an `<audio controls preload="none">` on `/api/library/<media_id>/audio`, and **Open in library** (`/library?media=<media_id>`). For `media_id === null` show `This clip is no longer in the library.` and no player.
- [ ] **Step 4:** `pnpm type-check` (root) → 0 errors; `pnpm --filter api test` → all pass.
- [ ] **Step 5: Verify in the browser** against the scratch API from Task 3 (`pnpm dev`, `http://localhost:5173/reports?tab=broadcast-log`): the Review Focus cases render as expected; Export CSV downloads and opens in a spreadsheet with correct diacritics; changing the customer narrows the campaign list; no console errors.
- [ ] **Step 6:** Stage and report.

### Task 6: Library `?media=` link

**Files:**
- Modify: `apps/web/src/pages/library/LibraryBrowse.tsx` (the `selectedId` state at line 143)

**Interfaces:**
- Consumes: the existing `selectedId` state and the detail panel at line 556, which fetches the item by id on its own.

- [ ] **Step 1:** Read `?media` with `useSearchParams` and initialise `selectedId` from it (positive integer only; anything else ignored). No other library behaviour changes.
- [ ] **Step 2: Verify in the browser:** open `/library?media=<id of a seeded item>` → the detail panel for that item opens; `/library?media=abc` → normal page; the link from an expanded Broadcast Log row lands on the item.
- [ ] **Step 3:** `pnpm type-check` → 0 errors. Stage and report.

### Task 7: Docs

**Files:**
- Modify: `docs/reports-recordings-design.md` (status line: Broadcast Log built per `plans/06-broadcast-log.md`), `docs/reports-broadcast-log-design.md` (status → approved/built, jingle-subcategory and envelope rulings), `docs/api-reference.md` (the two endpoints), `docs/frontend.md` only if it lists Reports tabs.

- [ ] **Step 1:** Make the edits; keep wording to what changed.
- [ ] **Step 2:** Stage everything from Tasks 1–7 and report the file list. Do not commit until Daniel asks.
