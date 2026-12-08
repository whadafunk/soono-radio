import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  BROADCAST_LOG_SOURCE_LABELS,
  BROADCAST_LOG_TYPE_LABELS,
  type BroadcastLogRow as LogRow,
} from '@soono/shared';
import { fetchLibraryItem, libraryAudioUrl } from '../../api';

export const BROADCAST_LOG_COLUMNS = ['Date', 'Time', 'Type', 'Title', 'Artist', 'Duration', 'Customer', 'Campaign', 'Source'] as const;

// Shown in the browser's timezone, which is the station's
// (docs/station-timezone-design.md).
const formatDate = (ms: number) =>
  new Date(ms).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
const formatClock = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

function formatLength(seconds: number): string {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

// One play. Clicking it opens the clip underneath: its details and a player,
// so what the report says aired can be listened to.
export function BroadcastLogRow({ row, open, onToggle }: { row: LogRow; open: boolean; onToggle: () => void }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <>
      <tr onClick={onToggle} className="border-t border-zinc-800 hover:bg-zinc-800/50 cursor-pointer text-zinc-300">
        <td className="px-3 py-2 whitespace-nowrap">
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? 'Hide clip details' : 'Show clip details'}
            onClick={(e) => { e.stopPropagation(); onToggle(); }}
            className="inline-flex items-center gap-1.5 text-zinc-400 hover:text-zinc-200"
          >
            <Chevron className="w-4 h-4" />
            <span className="text-zinc-300">{formatDate(row.started_at)}</span>
          </button>
        </td>
        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{formatClock(row.started_at)}</td>
        <td className="px-3 py-2 whitespace-nowrap">{row.category ? BROADCAST_LOG_TYPE_LABELS[row.category].en : ''}</td>
        <td className="px-3 py-2">
          {row.title ?? <span className="text-zinc-400">(deleted clip)</span>}
          {row.aborted && <span className="ml-2 text-xs text-zinc-400">interrupted</span>}
        </td>
        <td className="px-3 py-2">{row.artist ?? ''}</td>
        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{row.duration_seconds == null ? '' : formatLength(row.duration_seconds)}</td>
        <td className="px-3 py-2">{row.customer ?? ''}</td>
        <td className="px-3 py-2">{row.campaign ?? ''}</td>
        <td className="px-3 py-2 whitespace-nowrap">{BROADCAST_LOG_SOURCE_LABELS[row.source].en}</td>
      </tr>
      {open && (
        <tr className="bg-zinc-900/60">
          <td colSpan={BROADCAST_LOG_COLUMNS.length} className="px-3 py-3">
            {row.media_id == null
              ? <p className="text-sm text-zinc-400">This clip is no longer in the library.</p>
              : <ClipDetails mediaId={row.media_id} />}
          </td>
        </tr>
      )}
    </>
  );
}

function ClipDetails({ mediaId }: { mediaId: number }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['library-item', mediaId],
    queryFn: () => fetchLibraryItem(mediaId),
  });
  if (isLoading) return <p className="text-sm text-zinc-400">Loading clip…</p>;
  if (isError || !data) return <p className="text-sm text-amber-400">The clip's details could not be loaded.</p>;

  const details: Array<[string, string]> = [
    ['Title', data.title ?? ''],
    ['Artist', data.artist ?? ''],
    ['Album', data.album ?? ''],
    ['File', data.original_filename],
    ['Duration', formatLength(data.duration_seconds)],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {details.filter(([, value]) => value !== '').map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-zinc-400">{label}</dt>
            <dd className="text-zinc-300">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-2">
        <audio controls preload="none" src={libraryAudioUrl(mediaId)} className="h-9" />
        <Link to={`/library?media=${mediaId}`} className="block text-sm text-brand-400 hover:text-brand-300">
          Open in library
        </Link>
      </div>
    </div>
  );
}
