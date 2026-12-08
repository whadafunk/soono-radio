import { Readable } from 'stream';
import type { FastifyInstance } from 'fastify';
import { BroadcastLogQuerySchema, type BroadcastLogQuery, type BroadcastLogResponse } from '@soono/shared';
import { csvHeader, csvLines } from '../services/broadcastLog/csv.js';
import {
  queryBroadcastLogRows,
  summariseBroadcastLog,
  type BroadcastLogFilter,
} from '../services/broadcastLog/query.js';
import { parseRange } from '../services/broadcastLog/range.js';

// Reports → Broadcast Log (docs/reports-broadcast-log-design.md): what went
// to air over a station-time range, as a page of rows and as a CSV file.

const CSV_CHUNK_ROWS = 5000;

type Parsed =
  | { ok: true; query: BroadcastLogQuery; filter: BroadcastLogFilter }
  | { ok: false; body: { error: string } | { errors: unknown } };

function parseQuery(raw: unknown): Parsed {
  const parsed = BroadcastLogQuerySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, body: { errors: parsed.error.errors } };
  const range = parseRange(parsed.data.from, parsed.data.to);
  if (!range.ok) return { ok: false, body: { error: range.error } };
  return {
    ok: true,
    query: parsed.data,
    filter: {
      fromMs: range.fromMs,
      toMs: range.toMs,
      types: parsed.data.types,
      customerId: parsed.data.customer_id,
      campaignId: parsed.data.campaign_id,
      search: parsed.data.q,
      hideAborted: parsed.data.hide_aborted,
    },
  };
}

// A year of plays is far too much to hold at once: read and write it in chunks.
async function* csvChunks(filter: BroadcastLogFilter): AsyncGenerator<string> {
  yield csvHeader();
  for (let offset = 0; ; offset += CSV_CHUNK_ROWS) {
    const rows = await queryBroadcastLogRows(filter, { limit: CSV_CHUNK_ROWS, offset });
    if (rows.length > 0) yield csvLines(rows);
    if (rows.length < CSV_CHUNK_ROWS) return;
  }
}

export async function broadcastLogRoutes(fastify: FastifyInstance) {
  fastify.get('/reports/broadcast-log', async (request, reply) => {
    const parsed = parseQuery(request.query);
    if (!parsed.ok) return reply.status(400).send(parsed.body);
    const { page, page_size } = parsed.query;
    const [rows, summary] = await Promise.all([
      queryBroadcastLogRows(parsed.filter, { limit: page_size, offset: (page - 1) * page_size }),
      summariseBroadcastLog(parsed.filter),
    ]);
    const body: BroadcastLogResponse = {
      rows,
      total: summary.total,
      by_type: summary.byType,
      deleted: summary.deleted,
      page,
      page_size,
    };
    return reply.send(body);
  });

  fastify.get('/reports/broadcast-log.csv', async (request, reply) => {
    const parsed = parseQuery(request.query);
    if (!parsed.ok) return reply.status(400).send(parsed.body);
    const stamp = (v: string) => v.replace(':', '-');
    const name = `jurnal-emisie_${stamp(parsed.query.from)}_${stamp(parsed.query.to)}.csv`;
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${name}"`);
    return reply.send(Readable.from(csvChunks(parsed.filter)));
  });
}
