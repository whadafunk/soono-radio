import { and, asc, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { BroadcastLogRow, MediaCategory } from '@soono/shared';
import { db } from '../../db/index.js';
import { campaigns, customers, media, playHistory } from '../../db/schema.js';
import { toLogRow } from './rows.js';

// Reports → Broadcast Log (docs/reports-broadcast-log-design.md). The one
// place that decides which plays are in the report — the page and the CSV
// both read through it, so they cannot disagree.

export interface BroadcastLogFilter {
  fromMs: number; // included
  toMs: number; // excluded
  types: MediaCategory[]; // empty = every type, deleted clips included
  customerId?: number;
  campaignId?: number;
  hideAborted: boolean;
}

function where(f: BroadcastLogFilter): SQL | undefined {
  return and(
    gte(playHistory.started_at, new Date(f.fromMs)),
    lt(playHistory.started_at, new Date(f.toMs)),
    // A row is written when a clip is queued; only `confirmed` says it went
    // to air. Interrupted plays did air, so they stay unless hidden.
    eq(playHistory.confirmed, true),
    f.hideAborted ? eq(playHistory.aborted, false) : undefined,
    f.types.length > 0 ? inArray(media.category, f.types) : undefined,
    f.customerId != null ? eq(campaigns.customer_id, f.customerId) : undefined,
    f.campaignId != null ? eq(playHistory.campaign_id, f.campaignId) : undefined,
  );
}

export async function queryBroadcastLogRows(
  f: BroadcastLogFilter,
  paging: { limit: number; offset: number },
): Promise<BroadcastLogRow[]> {
  const rows = await db
    .select({
      id: playHistory.id,
      started_at: playHistory.started_at,
      media_id: playHistory.media_id,
      category: media.category,
      title: media.title,
      original_filename: media.original_filename,
      artist: media.artist,
      duration_seconds: media.duration_seconds,
      customer: customers.name,
      campaign: campaigns.name,
      source: playHistory.source,
      aborted: playHistory.aborted,
    })
    .from(playHistory)
    .leftJoin(media, eq(media.id, playHistory.media_id))
    .leftJoin(campaigns, eq(campaigns.id, playHistory.campaign_id))
    .leftJoin(customers, eq(customers.id, campaigns.customer_id))
    .where(where(f))
    .orderBy(asc(playHistory.started_at), asc(playHistory.id))
    .limit(paging.limit)
    .offset(paging.offset);
  return rows.map(toLogRow);
}

interface BroadcastLogSummary {
  total: number;
  byType: Partial<Record<MediaCategory, number>>;
  deleted: number; // plays whose clip no longer exists
}

export async function summariseBroadcastLog(f: BroadcastLogFilter): Promise<BroadcastLogSummary> {
  const groups = await db
    .select({ category: media.category, n: sql<number>`COUNT(*)` })
    .from(playHistory)
    .leftJoin(media, eq(media.id, playHistory.media_id))
    .leftJoin(campaigns, eq(campaigns.id, playHistory.campaign_id))
    .where(where(f))
    .groupBy(media.category);
  const summary: BroadcastLogSummary = { total: 0, byType: {}, deleted: 0 };
  for (const g of groups) {
    const n = Number(g.n);
    summary.total += n;
    if (g.category == null) summary.deleted += n;
    else summary.byType[g.category] = n;
  }
  return summary;
}
