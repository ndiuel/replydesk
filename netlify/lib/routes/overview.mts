import { json } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { requireWorkspace } from "../auth.mts";
import { RANGE_LABEL, buildBaselineRadar, parseRange, sentimentOf, type ConversationLite, type RangeKey } from "../baseline.mts";
import { bucketConfig, buildTimeSeries, getRadar, loadRadarConversations, rangeBounds } from "../radar.mts";
import type { RouteInput } from "./types.mts";

interface PeriodMetrics {
  total: number;
  open: number;
  pending: number;
  resolved: number;
  avg_response: number | null;
  avg_csat: number | null;
  rated: number;
  promoters: number;
}

async function periodMetrics(workspaceId: string, start: Date | null, end: Date | null): Promise<PeriodMetrics> {
  const params: unknown[] = [workspaceId];
  let filter = "";
  if (start) {
    params.push(start.toISOString());
    filter += ` AND created_at >= $${params.length}::timestamptz`;
  }
  if (end) {
    params.push(end.toISOString());
    filter += ` AND created_at < $${params.length}::timestamptz`;
  }
  const row = await queryOne<any>(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status IN ('open', 'pending'))::int AS open,
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
            COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
            AVG(first_response_minutes) FILTER (WHERE first_response_minutes IS NOT NULL)::float AS avg_response,
            AVG(csat) FILTER (WHERE csat IS NOT NULL)::float AS avg_csat,
            COUNT(*) FILTER (WHERE csat IS NOT NULL)::int AS rated,
            COUNT(*) FILTER (WHERE csat >= 4)::int AS promoters
       FROM conversations WHERE workspace_id = $1 ${filter}`,
    params,
  );
  return {
    total: Number(row?.total || 0),
    open: Number(row?.open || 0),
    pending: Number(row?.pending || 0),
    resolved: Number(row?.resolved || 0),
    avg_response: row?.avg_response != null ? Number(row.avg_response) : null,
    avg_csat: row?.avg_csat != null ? Number(row.avg_csat) : null,
    rated: Number(row?.rated || 0),
    promoters: Number(row?.promoters || 0),
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export async function handleOverviewRoutes(input: RouteInput): Promise<Response | null> {
  const { req, url, method, path } = input;

  if (method === "GET" && path === "/overview") {
    const ctx = await requireWorkspace(req);
    const range = parseRange(url.searchParams.get("range") || "30d");
    const bounds = rangeBounds(range);
    const [radar, current, previous] = await Promise.all([
      getRadar(ctx.workspace.id, ctx.workspace.name, range),
      periodMetrics(ctx.workspace.id, bounds.currentStart, bounds.currentEnd),
      bounds.previousStart ? periodMetrics(ctx.workspace.id, bounds.previousStart, bounds.previousEnd) : Promise.resolve<PeriodMetrics>({ total: 0, open: 0, pending: 0, resolved: 0, avg_response: null, avg_csat: null, rated: 0, promoters: 0 }),
    ]);

    const resolutionRate = pct(current.resolved, current.total);
    const prevResolutionRate = pct(previous.resolved, previous.total);
    const avgResponse = current.avg_response != null ? round1(current.avg_response) : null;
    const prevAvgResponse = previous.avg_response != null ? round1(previous.avg_response) : null;
    const csatAvg = current.avg_csat != null ? round2(current.avg_csat) : null;
    const prevCsatAvg = previous.avg_csat != null ? round2(previous.avg_csat) : null;

    const recent = await query<any>(
      `SELECT c.id, c.subject, c.status, c.priority, c.unread_count, c.last_message_at,
              cu.name AS customer_name, ch.channel_type, u.name AS assignee_name, u.avatar_color AS assignee_color,
              (SELECT m.content FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT m.sender_type FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) AS last_sender_type,
              i.sentiment AS insight_sentiment, i.category AS insight_category
         FROM conversations c
         JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
         JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
         LEFT JOIN users u ON u.id = c.assigned_agent_id
         LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = c.workspace_id
        WHERE c.workspace_id = $1
        ORDER BY c.last_message_at DESC
        LIMIT 6`,
      [ctx.workspace.id],
    );

    const channelCounts = radar.analytics.channelDistribution;
    const channels = (["email", "whatsapp", "website"] as const).map((channel) => ({
      channel,
      count: Number(channelCounts[channel] || 0),
      share: pct(Number(channelCounts[channel] || 0), radar.analytics.conversationCount),
    }));

    const totalVolume = radar.analytics.conversationCount;
    const topComplaints = radar.painPoints.slice(0, 5).map((p: any) => ({
      key: p.key,
      title: p.title,
      count: p.occurrenceCount,
      share: pct(p.occurrenceCount, Math.max(1, totalVolume)),
      trend: p.trend,
      growthPct: p.growthPct ?? (p.previousCount > 0 ? Math.round(((p.occurrenceCount - p.previousCount) / p.previousCount) * 100) : null),
      severity: p.severity,
    }));

    return json({
      range,
      rangeLabel: RANGE_LABEL[range],
      stats: {
        total: current.total,
        open: current.open,
        resolved: current.resolved,
        resolutionRate,
        avgResponseMinutes: avgResponse,
        csatAvg,
        csatScore: csatAvg != null ? Math.round((csatAvg / 5) * 100) : null,
        ratedCount: current.rated,
        promoterRate: current.rated > 0 ? pct(current.promoters, current.rated) : null,
        unresolvedHighPriority: radar.analytics.unresolvedHighPriority,
      },
      previous: {
        total: previous.total,
        resolutionRate: prevResolutionRate,
        avgResponseMinutes: prevAvgResponse,
        csatAvg: prevCsatAvg,
      },
      deltas: {
        totalPct: previous.total > 0 ? Math.round(((current.total - previous.total) / previous.total) * 100) : null,
        resolutionPts: previous.total > 0 ? round1(resolutionRate - prevResolutionRate) : null,
        responsePct: prevAvgResponse && avgResponse != null && prevAvgResponse > 0 ? Math.round(((avgResponse - prevAvgResponse) / prevAvgResponse) * 100) : null,
        csatPts: prevCsatAvg != null && csatAvg != null ? round2(csatAvg - prevCsatAvg) : null,
      },
      series: radar.analytics.series,
      channels,
      recentConversations: recent,
      topComplaints,
      radar: {
        mode: radar.mode,
        headline: radar.headline,
        summary: radar.summary,
        generatedAt: radar.generatedAt,
        model: radar.model,
        staleCount: radar.staleCount,
        conversationCount: totalVolume,
        aiAnalyzedCount: radar.analytics.aiAnalyzedCount,
        insights: radar.recommendedActions.slice(0, 3),
      },
    });
  }

  if (method === "GET" && path === "/analytics") {
    const ctx = await requireWorkspace(req);
    const range = parseRange(url.searchParams.get("range") || "30d");
    const bounds = rangeBounds(range);
    const now = new Date();
    const [current, previous, metrics, prevMetrics] = await Promise.all([
      loadRadarConversations(ctx.workspace.id, bounds.currentStart, bounds.currentEnd),
      bounds.previousStart ? loadRadarConversations(ctx.workspace.id, bounds.previousStart, bounds.previousEnd) : Promise.resolve([] as ConversationLite[]),
      periodMetrics(ctx.workspace.id, bounds.currentStart, bounds.currentEnd),
      bounds.previousStart ? periodMetrics(ctx.workspace.id, bounds.previousStart, bounds.previousEnd) : Promise.resolve<PeriodMetrics>({ total: 0, open: 0, pending: 0, resolved: 0, avg_response: null, avg_csat: null, rated: 0, promoters: 0 }),
    ]);

    const series = buildTimeSeries(current, range, now);
    const buckets = bucketConfig(range, now, current.length ? new Date(Math.min(...current.map((c) => new Date(c.created_at).getTime()))) : null);
    const volumeByChannel = buckets.map((b) => ({ label: b.label, email: 0, whatsapp: 0, website: 0 }));
    for (const c of current) {
      const t = new Date(c.created_at).getTime();
      const idx = buckets.findIndex((b) => t >= b.start.getTime() && t < b.end.getTime());
      if (idx !== -1) (volumeByChannel[idx] as any)[c.channel_type] = ((volumeByChannel[idx] as any)[c.channel_type] || 0) + 1;
    }

    const dateParams: unknown[] = [ctx.workspace.id];
    let dateFilter = "";
    if (bounds.currentStart) {
      dateParams.push(bounds.currentStart.toISOString());
      dateFilter += ` AND c.created_at >= $${dateParams.length}::timestamptz`;
    }

    const [statusRows, channelRows, csatRows, responseRows, heatRows, teamRows] = await Promise.all([
      query<any>(`SELECT status, COUNT(*)::int AS count FROM conversations c WHERE c.workspace_id = $1 ${dateFilter} GROUP BY status`, dateParams),
      query<any>(
        `SELECT ch.channel_type, COUNT(c.id)::int AS total,
                COUNT(c.id) FILTER (WHERE c.status = 'resolved')::int AS resolved,
                AVG(c.first_response_minutes) FILTER (WHERE c.first_response_minutes IS NOT NULL)::float AS avg_response,
                AVG(c.csat) FILTER (WHERE c.csat IS NOT NULL)::float AS avg_csat
           FROM conversations c JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
          WHERE c.workspace_id = $1 ${dateFilter}
          GROUP BY ch.channel_type ORDER BY total DESC`,
        dateParams,
      ),
      query<any>(`SELECT csat, COUNT(*)::int AS count FROM conversations c WHERE c.workspace_id = $1 AND c.csat IS NOT NULL ${dateFilter} GROUP BY csat ORDER BY csat`, dateParams),
      query<any>(`SELECT first_response_minutes FROM conversations c WHERE c.workspace_id = $1 AND c.first_response_minutes IS NOT NULL ${dateFilter}`, dateParams),
      query<any>(
        `SELECT EXTRACT(DOW FROM (m.sent_at AT TIME ZONE 'UTC' AT TIME ZONE $2))::int AS dow,
                FLOOR(EXTRACT(HOUR FROM (m.sent_at AT TIME ZONE 'UTC' AT TIME ZONE $2)) / 4)::int AS slot,
                COUNT(*)::int AS count
           FROM messages m
           JOIN conversations c ON c.id = m.conversation_id AND c.workspace_id = m.workspace_id
          WHERE m.workspace_id = $1 AND m.sender_type = 'customer' ${bounds.currentStart ? "AND m.sent_at >= $3::timestamptz" : ""}
          GROUP BY 1, 2`,
        bounds.currentStart ? [ctx.workspace.id, ctx.workspace.timezone, bounds.currentStart.toISOString()] : [ctx.workspace.id, ctx.workspace.timezone],
      ),
      query<any>(
        `SELECT u.id, u.name, u.email, u.avatar_color, wm.role,
                COUNT(c.id)::int AS assigned,
                COUNT(c.id) FILTER (WHERE c.status = 'resolved')::int AS resolved,
                COUNT(c.id) FILTER (WHERE c.status IN ('open', 'pending'))::int AS open_assigned,
                AVG(c.first_response_minutes) FILTER (WHERE c.first_response_minutes IS NOT NULL)::float AS avg_response,
                AVG(c.csat) FILTER (WHERE c.csat IS NOT NULL)::float AS avg_csat
           FROM workspace_members wm
           JOIN users u ON u.id = wm.user_id
           LEFT JOIN conversations c ON c.assigned_agent_id = u.id AND c.workspace_id = wm.workspace_id ${dateFilter.replace(/c\.created_at/g, "c.created_at")}
          WHERE wm.workspace_id = $1
          GROUP BY u.id, wm.role, wm.created_at
          ORDER BY assigned DESC, u.name ASC`,
        dateParams,
      ),
    ]);

    const responseBuckets = [
      { label: "Under 5 min", count: 0 },
      { label: "5–15 min", count: 0 },
      { label: "15–30 min", count: 0 },
      { label: "30–60 min", count: 0 },
      { label: "1–2 hrs", count: 0 },
      { label: "2+ hrs", count: 0 },
    ];
    for (const r of responseRows) {
      const m = Number(r.first_response_minutes);
      const idx = m < 5 ? 0 : m < 15 ? 1 : m < 30 ? 2 : m < 60 ? 3 : m < 120 ? 4 : 5;
      responseBuckets[idx].count++;
    }

    const statusMap: Record<string, number> = { open: 0, pending: 0, resolved: 0, snoozed: 0 };
    for (const r of statusRows) statusMap[r.status] = Number(r.count);

    const csatMap: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const r of csatRows) csatMap[String(r.csat)] = Number(r.count);

    const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 6 }, () => 0));
    for (const r of heatRows) {
      const dow = Number(r.dow);
      const day = (dow + 6) % 7;
      const slot = Math.max(0, Math.min(5, Number(r.slot)));
      heatmap[day][slot] = Number(r.count);
    }

    const radar = buildBaselineRadar(current, previous, range);
    const currentSentiments = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
    for (const c of current) currentSentiments[sentimentOf(c)]++;
    let prevNegative = 0;
    for (const c of previous) {
      const s = sentimentOf(c);
      if (s === "negative" || s === "mixed") prevNegative++;
    }
    const negativeShare = current.length ? Math.round(((currentSentiments.negative + currentSentiments.mixed) / current.length) * 100) : 0;
    const prevNegativeShare = previous.length ? Math.round((prevNegative / previous.length) * 100) : 0;
    const prevResolutionRate = pct(prevMetrics.resolved, prevMetrics.total);
    const resolutionRate = pct(metrics.resolved, metrics.total);
    const avgResponse = metrics.avg_response != null ? round1(metrics.avg_response) : null;
    const prevAvgResponse = prevMetrics.avg_response != null ? round1(prevMetrics.avg_response) : null;

    return json({
      range,
      rangeLabel: RANGE_LABEL[range],
      kpis: {
        total: metrics.total,
        resolved: metrics.resolved,
        resolutionRate,
        avgResponseMinutes: avgResponse,
        csatAvg: metrics.avg_csat != null ? round2(metrics.avg_csat) : null,
        negativeShare,
        ratedCount: metrics.rated,
      },
      deltas: {
        totalPct: prevMetrics.total > 0 ? Math.round(((metrics.total - prevMetrics.total) / prevMetrics.total) * 100) : null,
        resolutionPts: prevMetrics.total > 0 ? round1(resolutionRate - prevResolutionRate) : null,
        responsePct: prevAvgResponse && avgResponse != null && prevAvgResponse > 0 ? Math.round(((avgResponse - prevAvgResponse) / prevAvgResponse) * 100) : null,
        negativePts: previous.length > 0 ? negativeShare - prevNegativeShare : null,
      },
      volumeSeries: series,
      volumeByChannel,
      sentimentSeries: series.map((s) => ({ label: s.label, positive: s.positive, neutral: s.neutral, negative: s.negative })),
      sentimentDistribution: currentSentiments,
      categories: radar.clusters.slice(0, 8).map((c) => ({ ...c })),
      responseBuckets,
      statusDistribution: [
        { status: "open", label: "Open", count: statusMap.open },
        { status: "pending", label: "Pending", count: statusMap.pending },
        { status: "resolved", label: "Resolved", count: statusMap.resolved },
      ],
      csatDistribution: [5, 4, 3, 2, 1].map((score) => ({ score, label: `${score} star${score === 1 ? "" : "s"}`, count: csatMap[String(score)] })),
      channelPerformance: channelRows.map((r) => ({
        channel: r.channel_type,
        total: Number(r.total),
        resolved: Number(r.resolved),
        resolutionRate: pct(Number(r.resolved), Number(r.total)),
        avgResponseMinutes: r.avg_response != null ? round1(Number(r.avg_response)) : null,
        csatAvg: r.avg_csat != null ? round2(Number(r.avg_csat)) : null,
      })),
      team: teamRows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        avatar_color: r.avatar_color,
        role: r.role,
        assigned: Number(r.assigned),
        resolved: Number(r.resolved),
        open_assigned: Number(r.open_assigned),
        avg_response_minutes: r.avg_response != null ? round1(Number(r.avg_response)) : null,
        csat_avg: r.avg_csat != null ? round2(Number(r.avg_csat)) : null,
      })),
      heatmap: {
        dayLabels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
        slotLabels: ["00–03", "04–07", "08–11", "12–15", "16–19", "20–23"],
        matrix: heatmap,
        timezone: ctx.workspace.timezone,
      },
      meta: {
        timezone: ctx.workspace.timezone,
        mode: "replies and timestamps computed from stored conversations",
        generatedAt: new Date().toISOString(),
      },
    });
  }

  return null;
}
