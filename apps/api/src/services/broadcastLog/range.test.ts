process.env.TZ = 'Europe/Bucharest';

import { expect, it } from 'vitest';
import { parseRange } from './range.js';

const H = 3_600_000;
const span = (from: string, to: string) => {
  const r = parseRange(from, to);
  if (!r.ok) throw new Error(r.error);
  return r.toMs - r.fromMs;
};

it('reads both ends in station time', () => {
  const r = parseRange('2026-02-15T10:00', '2026-03-10T00:00');
  expect(r).toEqual({ ok: true, fromMs: Date.UTC(2026, 1, 15, 8), toMs: Date.UTC(2026, 2, 9, 22) });
  expect(span('2026-02-15T10:00', '2026-03-10T00:00')).toBe(22 * 24 * H + 14 * H);
});

it('covers the true elapsed time across both clock changes', () => {
  expect(span('2026-03-28T12:00', '2026-03-30T12:00')).toBe(47 * H);
  expect(span('2026-10-24T12:00', '2026-10-26T12:00')).toBe(49 * H);
});

it('accepts a time inside the hour skipped in spring', () => {
  expect(parseRange('2026-03-29T03:30', '2026-03-29T05:00').ok).toBe(true);
});

it('rejects a date that does not exist', () => {
  expect(parseRange('2026-02-31T10:00', '2026-03-10T00:00').ok).toBe(false);
  expect(parseRange('2026-02-15T24:00', '2026-03-10T00:00').ok).toBe(false);
  expect(parseRange('15.02.2026 10:00', '2026-03-10T00:00').ok).toBe(false);
});

it('rejects an end that is not after the start', () => {
  expect(parseRange('2026-02-15T10:00', '2026-02-15T10:00')).toEqual({ ok: false, error: 'The end must be after the start.' });
  expect(parseRange('2026-02-15T10:00', '2026-02-15T09:59').ok).toBe(false);
});

it('allows 366 days and no more', () => {
  expect(parseRange('2026-01-01T00:00', '2027-01-02T00:00').ok).toBe(true);
  expect(parseRange('2026-01-01T00:00', '2027-01-02T00:01')).toEqual({ ok: false, error: 'A report covers at most 366 days.' });
});
