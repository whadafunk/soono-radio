import type { BroadcastLogRow, BroadcastLogSource, MediaCategory } from '@soono/shared';

// One play as the query returns it: play_history with its clip, campaign and
// customer joined on. The clip fields are null when the clip was deleted.
export interface RawLogRow {
  id: number;
  started_at: Date;
  media_id: number | null;
  category: MediaCategory | null;
  title: string | null;
  original_filename: string | null;
  artist: string | null;
  duration_seconds: number | null;
  customer: string | null;
  campaign: string | null;
  source: BroadcastLogSource;
  aborted: boolean;
}

export function toLogRow(raw: RawLogRow): BroadcastLogRow {
  const deleted = raw.media_id == null;
  const title = raw.title?.trim() ? raw.title : raw.original_filename;
  return {
    id: raw.id,
    started_at: raw.started_at.getTime(),
    media_id: raw.media_id,
    category: deleted ? null : raw.category,
    title: deleted ? null : title,
    artist: raw.artist,
    duration_seconds: raw.duration_seconds,
    customer: raw.customer,
    campaign: raw.campaign,
    source: raw.source,
    aborted: raw.aborted,
  };
}

export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
