process.env.TZ = 'Europe/Bucharest';

import { expect, it } from 'vitest';
import { BROADCAST_LOG_CSV_HEADERS, type BroadcastLogRow } from '@soono/shared';
import { csvHeader, csvLines } from './csv.js';

const row = (over: Partial<BroadcastLogRow> = {}): BroadcastLogRow => ({
  id: 1,
  started_at: Date.UTC(2026, 8, 5, 6, 7, 9), // 09:07:09 in Bucharest (summer)
  media_id: 7,
  category: 'spot',
  title: 'Promoție',
  artist: null,
  duration_seconds: 30,
  customer: 'ACME',
  campaign: 'Toamnă',
  source: 'auto',
  aborted: false,
  ...over,
});

it('starts with a byte-order mark and the Romanian headers', () => {
  expect(csvHeader()).toBe(`\uFEFF${BROADCAST_LOG_CSV_HEADERS.join(';')}\r\n`);
});

it('writes a play in station time with Romanian values', () => {
  expect(csvLines([row()])).toBe('05.09.2026;09:07:09;Reclamă;Promoție;;0:30;ACME;Toamnă;Automat\r\n');
});

it('quotes a field holding a separator, a quote or a line break', () => {
  const line = csvLines([row({ title: 'He said "hi"; ok\nnext' })]);
  expect(line).toContain(';"He said ""hi""; ok\nnext";');
  expect(line.endsWith('\r\n')).toBe(true);
});

it('marks an interrupted play and a deleted clip', () => {
  expect(csvLines([row({ aborted: true })])).toContain(';Promoție (întrerupt);');
  expect(csvLines([row({ media_id: null, category: null, title: null, duration_seconds: null })]))
    .toBe('05.09.2026;09:07:09;;(conținut șters);;;ACME;Toamnă;Automat\r\n');
});

it('keeps a value starting with a formula character as text', () => {
  // A spreadsheet would read "+1" as a formula and show 1, or #NAME? for "-intro.mp3".
  const line = csvLines([row({ title: '+1', artist: '=SUM(A1)', customer: '-intro', campaign: '@home' })]);
  expect(line).toBe("05.09.2026;09:07:09;Reclamă;'+1;'=SUM(A1);0:30;'-intro;'@home;Automat\r\n");
});

it('writes one line per play', () => {
  expect(csvLines([row(), row({ id: 2 })]).split('\r\n')).toHaveLength(3);
  expect(csvLines([])).toBe('');
});
