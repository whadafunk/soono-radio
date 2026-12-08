import { BROADCAST_LOG_MAX_DAYS } from '@soono/shared';

type ParsedRange =
  | { ok: true; fromMs: number; toMs: number }
  | { ok: false; error: string };

interface Parts { y: number; mo: number; d: number; h: number; mi: number }

// "YYYY-MM-DDTHH:mm" → its numbers, or null when it names no real moment.
// Only the calendar date is round-tripped: a time inside the hour skipped in
// spring is a legitimate thing to type and resolves the way Date resolves it.
function parts(value: string): Parts | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (h > 23 || mi > 59) return null;
  const day = new Date(y, mo - 1, d, 12);
  if (day.getFullYear() !== y || day.getMonth() !== mo - 1 || day.getDate() !== d) return null;
  return { y, mo, d, h, mi };
}

// The report's range, typed in station time (the process runs in the station
// timezone, so the local Date constructor is the conversion). Start included,
// end excluded.
export function parseRange(from: string, to: string): ParsedRange {
  const a = parts(from);
  const b = parts(to);
  if (!a || !b) return { ok: false, error: 'The range needs a valid start and end.' };
  const fromMs = new Date(a.y, a.mo - 1, a.d, a.h, a.mi).getTime();
  const toMs = new Date(b.y, b.mo - 1, b.d, b.h, b.mi).getTime();
  if (toMs <= fromMs) return { ok: false, error: 'The end must be after the start.' };
  // Calendar days, not 24-hour steps: a day is 23 or 25 hours twice a year.
  const latestMs = new Date(a.y, a.mo - 1, a.d + BROADCAST_LOG_MAX_DAYS, a.h, a.mi).getTime();
  if (toMs > latestMs) return { ok: false, error: `A report covers at most ${BROADCAST_LOG_MAX_DAYS} days.` };
  return { ok: true, fromMs, toMs };
}
