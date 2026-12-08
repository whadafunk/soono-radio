import { expect, it } from 'vitest';
import { formatDuration, toLogRow, type RawLogRow } from './rows.js';

const raw = (over: Partial<RawLogRow> = {}): RawLogRow => ({
  id: 1,
  started_at: new Date(1_800_000_000_000),
  media_id: 7,
  category: 'music',
  title: 'Song',
  original_filename: 'song.mp3',
  artist: 'Band',
  duration_seconds: 185.2,
  customer: null,
  campaign: null,
  source: 'auto',
  aborted: false,
  ...over,
});

it('maps a play', () => {
  expect(toLogRow(raw())).toEqual({
    id: 1, started_at: 1_800_000_000_000, media_id: 7, category: 'music', title: 'Song', artist: 'Band',
    duration_seconds: 185.2, customer: null, campaign: null, source: 'auto', aborted: false,
  });
});

it('falls back to the file name when the title is empty', () => {
  expect(toLogRow(raw({ title: null })).title).toBe('song.mp3');
  expect(toLogRow(raw({ title: '  ' })).title).toBe('song.mp3');
});

it('a deleted clip has no title and no type', () => {
  const row = toLogRow(raw({ media_id: null, category: null, title: null, original_filename: null, artist: null, duration_seconds: null }));
  expect(row.title).toBeNull();
  expect(row.category).toBeNull();
});

it('formats a duration as m:ss', () => {
  expect(formatDuration(65.4)).toBe('1:05');
  expect(formatDuration(3600)).toBe('60:00');
  expect(formatDuration(59.6)).toBe('1:00');
});
