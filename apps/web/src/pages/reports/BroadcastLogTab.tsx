import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, RefreshCw } from 'lucide-react';
import {
  BROADCAST_LOG_DEFAULT_PAGE_SIZE,
  BROADCAST_LOG_START_YMD,
  BROADCAST_LOG_TYPE_LABELS,
  BroadcastLogQuerySchema,
  MEDIA_CATEGORIES,
  localYmd,
  type BroadcastLogQueryInput,
  type MediaCategory,
} from '@soono/shared';
import { apiErrorMessage, broadcastLogCsvUrl, fetchBroadcastLog, fetchCampaigns, fetchCustomers } from '../../api';
import { BROADCAST_LOG_COLUMNS, BroadcastLogRow } from './BroadcastLogRow';
import { buttonClass, inputClass } from './recordingFormat';

// The page's main action, in the brand colour like the app's other primary buttons.
const generateClass = 'inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-600 hover:bg-brand-500 text-white rounded text-sm font-medium disabled:opacity-40';

const FIELD_LABELS: Record<string, string> = {
  from: 'From', to: 'To', types: 'Type', customer_id: 'Customer', campaign_id: 'Campaign', q: 'Search',
};

// The minute after now as a `datetime-local` value, so a play that has just
// started is inside the default range. Date and time come from the same
// moment: just before midnight that minute is already tomorrow.
function nextMinute(): string {
  const d = new Date(Date.now() + 60_000);
  return `${localYmd(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// Reports → Broadcast Log (docs/reports-broadcast-log-design.md): everything
// that went to air over a range, for the broadcasting authority. The range is
// typed in the browser's timezone, which is the station's. The screen is
// English; the exported CSV is Romanian.
//
// A report is generated on purpose: the filters are only sent when Generate
// is pressed (or Enter in a field), and the table and the CSV are always the
// report that was generated, never filters changed since.
export function BroadcastLogTab() {
  const [from, setFrom] = useState(() => `${localYmd()}T00:00`);
  const [to, setTo] = useState(nextMinute);
  const [types, setTypes] = useState<MediaCategory[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [campaignId, setCampaignId] = useState('');
  const [search, setSearch] = useState('');
  const [hideAborted, setHideAborted] = useState(false);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);

  const { data: customers = [] } = useQuery({ queryKey: ['customers'], queryFn: fetchCustomers });
  const { data: campaigns = [] } = useQuery({
    queryKey: ['campaigns', customerId],
    queryFn: () => fetchCampaigns(customerId === '' ? undefined : Number(customerId)),
  });

  // What the controls say now…
  const filters: BroadcastLogQueryInput = useMemo(() => ({
    from,
    to,
    types: types.join(','),
    customer_id: customerId,
    campaign_id: campaignId,
    q: search.trim(),
    hide_aborted: hideAborted ? 'true' : 'false',
  }), [from, to, types, customerId, campaignId, search, hideAborted]);
  // …and what the report on screen was generated with. Opening the tab
  // generates today's report.
  const [generated, setGenerated] = useState<BroadcastLogQueryInput>(filters);
  const changed = JSON.stringify(filters) !== JSON.stringify(generated);

  // What is wrong with the filters, in words, shown next to Generate.
  const problems = useMemo(() => {
    const parsed = BroadcastLogQuerySchema.safeParse(filters);
    if (!parsed.success) {
      const fields = [...new Set(parsed.error.errors.map((e) => FIELD_LABELS[String(e.path[0])] ?? String(e.path[0])))];
      return [`Check: ${fields.join(', ')}.`];
    }
    return to <= from ? ['The end must be after the start.'] : [];
  }, [filters, from, to]);
  const valid = problems.length === 0;

  const query: BroadcastLogQueryInput = { ...generated, page, page_size: BROADCAST_LOG_DEFAULT_PAGE_SIZE };
  const { data, isLoading, isFetching, isPlaceholderData, error, refetch } = useQuery({
    queryKey: ['broadcast-log', query],
    queryFn: () => fetchBroadcastLog(query),
    placeholderData: (previous) => previous,
    // Only Generate (and paging) asks the server.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
  });

  const generate = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    setPage(1);
    setOpenId(null);
    // The same filters again still means "generate again": a range that
    // reaches now has new plays.
    if (changed) setGenerated(filters);
    else void refetch();
  };

  const toggleType = (type: MediaCategory) =>
    setTypes((current) => (current.includes(type) ? current.filter((t) => t !== type) : [...current, type]));

  const requestError = error ? apiErrorMessage(error, 'The broadcast log could not be loaded.') : null;
  // The report on screen, when there is one to show.
  const report = requestError ? undefined : data;
  const pages = report ? Math.max(1, Math.ceil(report.total / report.page_size)) : 1;
  const counts = report
    ? [
        ...MEDIA_CATEGORIES.filter((c) => (report.by_type[c] ?? 0) > 0).map((c) => `${BROADCAST_LOG_TYPE_LABELS[c].en} ${report.by_type[c]}`),
        ...(report.deleted > 0 ? [`Deleted ${report.deleted}`] : []),
      ]
    : [];
  // Dimmed while what is shown is not the report the filters describe.
  const outdated = changed || isPlaceholderData;

  return (
    <div className="space-y-4">
      <form onSubmit={generate} className="space-y-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <label className="text-sm text-zinc-300">
            <span className="block mb-1">From</span>
            <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </label>
          <label className="text-sm text-zinc-300">
            <span className="block mb-1">To (not included)</span>
            <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} className={inputClass} />
          </label>
          <label className="text-sm text-zinc-300">
            <span className="block mb-1">Customer</span>
            <select
              value={customerId}
              onChange={(e) => { setCustomerId(e.target.value); setCampaignId(''); }}
              className={inputClass}
            >
              <option value="">All customers</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm text-zinc-300">
            <span className="block mb-1">Campaign</span>
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className={inputClass}>
              <option value="">All campaigns</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>{customerId === '' ? `${c.name} — ${c.customer_name}` : c.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-zinc-300">
            <span className="block mb-1">Search</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              maxLength={100}
              placeholder="Title, artist, customer, campaign"
              className={`${inputClass} w-64`}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-300">
          <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <legend className="sr-only">Type</legend>
            <span>Type</span>
            {MEDIA_CATEGORIES.map((type) => (
              <label key={type} className="inline-flex items-center gap-1.5">
                <input type="checkbox" checked={types.includes(type)} onChange={() => toggleType(type)} />
                {BROADCAST_LOG_TYPE_LABELS[type].en}
              </label>
            ))}
            <span className="text-zinc-400">{types.length === 0 ? '(none ticked = all types)' : ''}</span>
          </fieldset>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={hideAborted} onChange={(e) => setHideAborted(e.target.checked)} />
            Hide interrupted plays
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={!valid || isFetching} className={generateClass}>
            <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} /> Generate report
          </button>
          {report && !changed ? (
            <a href={broadcastLogCsvUrl(generated)} className={buttonClass}>
              <Download className="w-4 h-4" /> Export CSV
            </a>
          ) : (
            <button type="button" disabled className={buttonClass}>
              <Download className="w-4 h-4" /> Export CSV
            </button>
          )}
          {problems.map((p) => <span key={p} role="alert" className="text-sm text-red-400">{p}</span>)}
          {valid && changed && <span className="text-sm text-amber-400">Filters changed. Press Generate report to update.</span>}
          {!changed && requestError && <span role="alert" className="text-sm text-red-400">{requestError}</span>}
          {!changed && report && (
            <span className="text-sm text-zinc-400">The CSV is in Romanian and holds every play in the report, not only this page.</span>
          )}
        </div>
      </form>

      {generated.from.slice(0, 10) < BROADCAST_LOG_START_YMD && (
        <p className="text-sm text-amber-400">The broadcast log starts on 15 July 2026; nothing earlier is listed.</p>
      )}

      {isLoading && <p className="text-sm text-zinc-400">Loading…</p>}

      {report && (
        <p className={`text-sm text-zinc-300 ${outdated ? 'opacity-60' : ''}`}>
          {report.total} {report.total === 1 ? 'play' : 'plays'}
          {counts.length > 0 && <span className="text-zinc-400"> — {counts.join(' · ')}</span>}
          {report.total === 0 && <span className="text-zinc-400"> — nothing matches this report.</span>}
        </p>
      )}

      {report && report.total > 0 && (
        <>
          <div aria-busy={isPlaceholderData} className={`overflow-x-auto border border-zinc-800 rounded ${outdated ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-zinc-400">
                  {BROADCAST_LOG_COLUMNS.map((column) => <th key={column} className="px-3 py-2 font-medium">{column}</th>)}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((row) => (
                  <BroadcastLogRow
                    key={row.id}
                    row={row}
                    open={openId === row.id}
                    onToggle={() => setOpenId(openId === row.id ? null : row.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center gap-3 text-sm text-zinc-300">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className={buttonClass}>Previous</button>
            <span>Page {report.page} of {pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className={buttonClass}>Next</button>
          </div>
        </>
      )}
    </div>
  );
}
