import { z } from 'zod';
import { MEDIA_CATEGORIES, type MediaCategory } from './library.js';

// Reports → Broadcast Log (docs/reports-broadcast-log-design.md): the list of
// what went to air over a station-time range. The screen is English; the CSV
// handed to the authority is Romanian, so every label carries both.

export const BROADCAST_LOG_TYPE_LABELS: Record<MediaCategory, { en: string; ro: string }> = {
  music: { en: 'Music', ro: 'Muzică' },
  jingle: { en: 'Jingle', ro: 'Jingle' },
  envelope: { en: 'Envelope', ro: 'Deschidere/închidere' },
  spot: { en: 'Spot', ro: 'Reclamă' },
  promo: { en: 'Promo', ro: 'Promo' },
  bed: { en: 'Bed', ro: 'Fundal' },
  recording: { en: 'Recording', ro: 'Înregistrare' },
};

const BROADCAST_LOG_SOURCES = ['auto', 'live', 'manual'] as const;
export type BroadcastLogSource = (typeof BROADCAST_LOG_SOURCES)[number];

export const BROADCAST_LOG_SOURCE_LABELS: Record<BroadcastLogSource, { en: string; ro: string }> = {
  auto: { en: 'Automatic', ro: 'Automat' },
  live: { en: 'Live', ro: 'Live' },
  manual: { en: 'Manual', ro: 'Manual' },
};

export const BROADCAST_LOG_CSV_HEADERS = [
  'Data', 'Ora', 'Tip', 'Titlu', 'Artist', 'Durată', 'Client', 'Campanie', 'Sursă',
] as const;

// Plays are only known to have aired from this station date on: the
// "confirmed on air" marker did not exist before it.
export const BROADCAST_LOG_START_YMD = '2026-07-15';

export const BROADCAST_LOG_MAX_DAYS = 366;
export const BROADCAST_LOG_DEFAULT_PAGE_SIZE = 100;
const BROADCAST_LOG_MAX_PAGE_SIZE = 500;

// A station-time moment as a `datetime-local` input holds it.
const LocalDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Expected a date and time');

const OptionalId = z
  .string()
  .optional()
  .transform((v) => (v == null || v === '' ? undefined : Number(v)))
  .refine((v) => v === undefined || (Number.isInteger(v) && v > 0), 'Expected a positive whole number');

const isCategory = (v: string): v is MediaCategory => (MEDIA_CATEGORIES as readonly string[]).includes(v);

// The query as it travels in the URL: every value is a string.
export const BroadcastLogQuerySchema = z.object({
  from: LocalDateTime,
  to: LocalDateTime,
  // Comma-separated media categories; empty = all types.
  types: z
    .string()
    .optional()
    .transform((v) => (v == null || v === '' ? [] : v.split(',')))
    .refine((list) => list.every(isCategory), 'Unknown type')
    .transform((list) => list as MediaCategory[]),
  // Text to find in the title, artist, file name, customer or campaign,
  // ignoring case and Romanian diacritics. Empty = no search.
  q: z.string().trim().max(100, 'At most 100 characters').optional().transform((v) => (v ? v : undefined)),
  customer_id: OptionalId,
  campaign_id: OptionalId,
  hide_aborted: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(BROADCAST_LOG_MAX_PAGE_SIZE).default(BROADCAST_LOG_DEFAULT_PAGE_SIZE),
});
export type BroadcastLogQueryInput = z.input<typeof BroadcastLogQuerySchema>;
export type BroadcastLogQuery = z.output<typeof BroadcastLogQuerySchema>;

export interface BroadcastLogRow {
  id: number;
  started_at: number; // epoch ms
  media_id: number | null;
  category: MediaCategory | null;
  title: string | null; // null = the clip was deleted from the library since
  artist: string | null;
  duration_seconds: number | null;
  customer: string | null;
  campaign: string | null;
  source: BroadcastLogSource;
  aborted: boolean; // cut short on air (hard start, operator skip)
}

export interface BroadcastLogResponse {
  rows: BroadcastLogRow[];
  total: number;
  by_type: Partial<Record<MediaCategory, number>>;
  deleted: number; // plays whose clip no longer exists (they have no type)
  page: number;
  page_size: number;
}
