import {
  BROADCAST_LOG_CSV_HEADERS,
  BROADCAST_LOG_SOURCE_LABELS,
  BROADCAST_LOG_TYPE_LABELS,
  type BroadcastLogRow,
} from '@soono/shared';
import { formatDuration } from './rows.js';

// The file handed to the authority: Romanian, `;`-separated and starting with
// a byte-order mark, which is what a Romanian-locale spreadsheet opens
// correctly. Times are station time (local getters — the process runs in the
// station timezone).

const pad = (n: number) => String(n).padStart(2, '0');

// A value starting with = + - or @ is read by a spreadsheet as a formula: a
// track titled "+1" would show as 1. A leading apostrophe keeps it as text.
function field(raw: string): string {
  const value = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function line(row: BroadcastLogRow): string {
  const at = new Date(row.started_at);
  const title = (row.title ?? '(conținut șters)') + (row.aborted ? ' (întrerupt)' : '');
  return [
    `${pad(at.getDate())}.${pad(at.getMonth() + 1)}.${at.getFullYear()}`,
    `${pad(at.getHours())}:${pad(at.getMinutes())}:${pad(at.getSeconds())}`,
    row.category ? BROADCAST_LOG_TYPE_LABELS[row.category].ro : '',
    title,
    row.artist ?? '',
    row.duration_seconds == null ? '' : formatDuration(row.duration_seconds),
    row.customer ?? '',
    row.campaign ?? '',
    BROADCAST_LOG_SOURCE_LABELS[row.source].ro,
  ].map(field).join(';') + '\r\n';
}

export function csvHeader(): string {
  return `\uFEFF${BROADCAST_LOG_CSV_HEADERS.join(';')}\r\n`;
}

// Separate from the header so a long report is written chunk by chunk.
export function csvLines(rows: BroadcastLogRow[]): string {
  return rows.map(line).join('');
}
