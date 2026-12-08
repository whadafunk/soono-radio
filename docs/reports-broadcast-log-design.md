# Reports — Broadcast Log (design)

**Status: approved 2026-12-08; built per `plans/06-broadcast-log.md`.** Fills the **Broadcast Log** tab that
`docs/reports-recordings-design.md` left as a placeholder.

## Intent

The station must be able to show the CNA what it broadcast in a given period.
The Recordings tab holds the audio; this tab is the list that goes with it: one
row per item that went to air, with the time it started. It is a proof document,
not an operator tool — operator-level detail (pick reasons, plan items, drift)
belongs to the Logs section and stays there.

## Goals

- One report over a free range: *from* date-time, *to* date-time (station time).
  Start included, end excluded: 15.02 10:00 → 10.03 00:00 covers up to
  09.03 23:59:59. Defaults: today 00:00 → now.
- Everything that aired: music, spots, promos, jingles, beds, recordings, and show/segment envelopes (openers and closers).
- Filters: type, customer, campaign, plus the range.
- Search: text found in the title, artist, file name, customer or campaign,
  ignoring case and Romanian diacritics ("stefan banica" finds "Ștefan Bănică").
- The report is generated on purpose: filters are sent only when **Generate
  report** is pressed (or Enter in a field). The table and the CSV are always
  the generated report; after a filter change the old report is dimmed and
  Export is disabled until it is generated again. Opening the tab generates
  today's report. Paging stays immediate.
- CSV export of exactly what the filters select. The CSV is in Romanian (headers and values); the screen is in English like the rest of the app.
- Click a row to expand it inline: clip details, a play button, and a link to the
  item in the library.

## Non-goals

- End times, played duration, and anything that depends on them.
- Music rights data (ISRC, composer), editing rows, audit trail.
- PDF export. CSV only.
- A report of live-show content. Live shows have no per-item rows; they are not
  part of this list.
- A named-interval (daypart) filter. The range is a free from–to.

## Columns

| Column (CSV header; the screen shows the English equivalent) | Source | Note |
|---|---|---|
| Data | `play_history.started_at` | station date |
| Ora | `play_history.started_at` | `HH:MM:SS` station time |
| Tip | `media.category` | Romanian labels: Muzică, Reclamă, Promo, Jingle, Fundal, Înregistrare, Deschidere/închidere. Media has no jingle subcategory (it lives on playlists), so jingles are one type |
| Titlu | `media.title` | falls back to `original_filename` |
| Artist | `media.artist` | empty for non-music |
| Durată | `media.duration_seconds` | length of the file, `m:ss` |
| Client | `campaigns.customer_id` → `customers.name` | spots only |
| Campanie | `campaigns.name` | spots only |
| Sursă | `play_history.source` | Automat / Live / Manual |

Rows whose media has since been deleted (`media_id` set null) show
`(conținut șters)` in Titlu (`(deleted clip)` on screen) rather than disappearing — the play still happened.

## Approaches

- **A. Server filters and pages; server generates the CSV (chosen).** One query
  function shared by a paged endpoint and a streamed CSV endpoint. Handles
  ranges of weeks without loading them into the browser; table and CSV cannot
  disagree.
- B. Browser fetches the whole range and filters/pages locally. Simpler, but
  heavy on exactly the long ranges a CNA request produces. Rejected.

## Design

**Shared (`apps/shared/src/schemas/`)** — `BroadcastLogQuerySchema` (from, to,
types, customer_id, campaign_id, hide_aborted, page, page_size) and the
response types. Validated on both ends with the same schema.

**API** — new `routes/broadcastLog.ts`, registered next to `recordingsRoutes`:

- `GET /reports/broadcast-log` → `{ rows, total, by_type, page }`.
- `GET /reports/broadcast-log.csv` → same filters, streamed, no paging.
- One pure-ish query builder in `services/broadcastLog/` used by both. Range
  bounds are converted from station-time strings with the helpers in
  `supervisor2/localDay.ts` (never `new Date(str)`); the CSV formats times in
  station time. Tests set `process.env.TZ = 'Europe/Bucharest'` and cover the
  range edges and the two clock-change days.
- Ordered by `started_at`, then `id`.

**What counts as "aired".** Rows with `confirmed = true` (real on-air start
from LiquidSoap). Interrupted plays (`aborted = true`: cut by a hard start or an
operator skip, often minutes in) did go to air, so they are listed by default,
marked *interrupted* (*întrerupt* in the CSV). A toggle **Hide interrupted
plays** removes them.

**The log starts on 15 July 2026.** The confirmed marker was added that day
and earlier rows were not back-filled, so nothing before it is listed. Nothing
before September 2026 is needed (Daniel, 2026-12-08). A range that begins
earlier shows a note saying so.

**No show/segment column.** The supervisor does not record the segment on a
play, and the indirect route (play → plan → segment) is deleted by the
90-day maintenance sweep. Dropped rather than shown half-filled.

**Web** — `pages/reports/BroadcastLogTab.tsx` replaces the `ComingSoon` in
`ReportsPage.tsx`. Filter bar (from, to, type, customer, campaign, include
interrupted, Export CSV), a totals line (total plays and per type), the table,
paging. Row click expands inline: title, artist, album, filename, duration, an
`<audio controls>` on the existing `/library/:id/audio`, and an **Open in
library** link. Form validation follows the RHF + Zod rules in CLAUDE.md
(null-safe `setValueAs` on the customer/campaign selects, visible error
summary next to the Export button). Text uses `text-zinc-300`/`400`, never
darker.

**Library link** — the library has no per-item route. The link opens
`/library` with the item pre-searched by id. This is additive: a `?media=<id>`
param on `LibraryBrowse` that scrolls to / highlights that item. If that proves
awkward, the inline expansion alone is sufficient and the link is dropped
(raise it, don't drop it silently).

## Decisions I made (please check)

1. **Only confirmed plays are listed.** `play_history` rows are created when an
   item is *pushed* to LiquidSoap, before it plays, with a placeholder start
   time; only `LS_TRACK_STARTED` sets `confirmed`. An unconfirmed row can be an
   item queued but not yet aired, so listing it would claim something that did
   not air. This replaces my earlier suggestion to show such rows with a "~".
2. Interrupted plays are shown by default, marked, with a toggle to hide them (decided with Daniel).
3. Totals line above the table, with a separate count for plays whose clip was deleted (they have no type).
4. CSV: UTF-8 with BOM (so Excel opens Romanian diacritics correctly),
   `;`-separated, since Romanian-locale Excel expects it.

## Open for the builder

Page size, exact Romanian wording of labels, column widths, and whether the
customer filter narrows the campaign dropdown (I would narrow it).
