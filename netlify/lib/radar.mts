import { query, queryOne, transaction } from "./db.mts";
import {
  RANGE_DAYS,
  RANGE_LABEL,
  buildBaselineRadar,
  clusterDef,
  computeTrend,
  countProducts,
  countUnresolvedHighPriority,
  maskName,
  parseRange,
  resonanceFor,
  sentimentOf,
  type BaselineRadar,
  type ConversationLite,
  type RangeKey,
} from "./baseline.mts";
import { generateRadar } from "./ai.mts";
import { ApiError } from "./http.mts";

export function rangeBounds(range: RangeKey, now = new Date()): { currentStart: Date | null; currentEnd: Date | null; previousStart: Date | null; previousEnd: Date | null } {
  const days = RANGE_DAYS[range];
  if (!days) return { currentStart: null, currentEnd: null, previousStart: null, previousEnd: null };
  const dayMs = 24 * 60 * 60 * 1000;
  const currentStart = new Date(now.getTime() - days * dayMs);
  const previousEnd = currentStart;
  const previousStart = new Date(currentStart.getTime() - days * dayMs);
  return { currentStart, currentEnd: null, previousStart, previousEnd };
}

/** Load conversations in [start, end) with customer message transcript and optional insight. */
export async function loadRadarConversations(workspaceId: string, start: Date | null, end: Date | null): Promise<ConversationLite[]> {
  const params: unknown[] = [workspaceId];
  let dateFilter = "";
  if (start) {
    params.push(start.toISOString());
    dateFilter += ` AND c.created_at >= $${params.length}::timestamptz`;
  }
  if (end) {
    params.push(end.toISOString());
    dateFilter += ` AND c.created_at < $${params.length}::timestamptz`;
  }
  const rows = await query<any>(
    `SELECT c.id, c.subject, c.status, c.priority, c.created_at, c.last_message_at, c.customer_id,
            cu.name AS customer_name, ch.channel_type, ch.name AS channel_name,
            COALESCE((SELECT string_agg(m.content, E'\n' ORDER BY m.sent_at)
                        FROM messages m
                       WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id AND m.sender_type = 'customer'), '') AS customer_text,
            i.pain_key, i.pain_label, i.category AS insight_category, i.sentiment AS insight_sentiment,
            i.urgency AS insight_urgency, i.analyzed_by AS insight_analyzed_by, i.intent AS insight_intent,
            i.summary AS insight_summary, i.extracted_info AS insight_extracted_info, i.tags AS insight_tags
       FROM conversations c
       JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
       JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
       LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = c.workspace_id
      WHERE c.workspace_id = $1 ${dateFilter}
      ORDER BY c.created_at DESC`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    subject: r.subject,
    status: r.status,
    priority: r.priority,
    created_at: r.created_at,
    last_message_at: r.last_message_at,
    channel_type: r.channel_type,
    channel_name: r.channel_name,
    customer_id: r.customer_id,
    customer_name: r.customer_name,
    customer_text: r.customer_text || "",
    insight: r.pain_key || r.insight_summary
      ? {
          pain_key: r.pain_key,
          pain_label: r.pain_label,
          category: r.insight_category,
          sentiment: r.insight_sentiment,
          urgency: r.insight_urgency,
          analyzed_by: r.insight_analyzed_by,
          intent: r.insight_intent,
          summary: r.insight_summary,
          extracted_info: r.insight_extracted_info,
          tags: r.insight_tags,
        }
      : null,
  }));
}

export function bucketConfig(range: RangeKey, now: Date, earliest: Date | null): Array<{ start: Date; end: Date; label: string }> {
  const dayMs = 86400000;
  const buckets: Array<{ start: Date; end: Date; label: string }> = [];
  if (range === "all") {
    let earliestDate = earliest ?? new Date(now.getTime() - 60 * dayMs);
    const monthsSpan = Math.min(6, Math.max(2, Math.ceil((now.getTime() - earliestDate.getTime()) / (30 * dayMs)) + 1));
    const startMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (monthsSpan - 1), 1));
    for (let i = 0; i < monthsSpan; i++) {
      const s = new Date(Date.UTC(startMonth.getUTCFullYear(), startMonth.getUTCMonth() + i, 1));
      const e = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1));
      buckets.push({ start: s, end: e, label: s.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }) });
    }
    return buckets;
  }
  const days = RANGE_DAYS[range] || 30;
  if (range === "90d") {
    const weeks = 13;
    for (let i = weeks - 1; i >= 0; i--) {
      const end = new Date(now.getTime() - i * 7 * dayMs);
      const start = new Date(end.getTime() - 7 * dayMs);
      buckets.push({ start, end, label: start.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) });
    }
    return buckets;
  }
  for (let i = days - 1; i >= 0; i--) {
    const end = new Date(now.getTime() - i * dayMs);
    const start = new Date(end.getTime() - dayMs);
    buckets.push({ start, end, label: start.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) });
  }
  return buckets;
}

export function buildTimeSeries(current: ConversationLite[], range: RangeKey, now = new Date()) {
  const earliest = current.length ? new Date(Math.min(...current.map((c) => new Date(c.created_at).getTime()))) : null;
  const buckets = bucketConfig(range, now, earliest);
  const series = buckets.map((b) => ({ label: b.label, start: b.start.toISOString(), end: b.end.toISOString(), conversations: 0, resolved: 0, negative: 0, positive: 0, neutral: 0, total: 0 }));
  for (const c of current) {
    const created = new Date(c.created_at).getTime();
    const idx = buckets.findIndex((b) => created >= b.start.getTime() && created < b.end.getTime());
    if (idx === -1) continue;
    const s = sentimentOf(c);
    series[idx].conversations++;
    series[idx].total++;
    if (s === "negative" || s === "mixed") series[idx].negative++;
    else if (s === "positive") series[idx].positive++;
    else series[idx].neutral++;
    if (c.status === "resolved") series[idx].resolved++;
  }
  return series;
}

function mapAiPainPoint(row: any, index: number) {
  const def = clusterDef(row.key, row.title);
  const prev = Number(row.previous_count || 0);
  const count = Number(row.occurrence_count || 0);
  const pct = prev > 0 ? Math.round(((count - prev) / prev) * 100) : null;
  return {
    key: row.key,
    title: row.title,
    description: row.description,
    category: row.category,
    occurrenceCount: count,
    previousCount: prev,
    trend: row.trend,
    growthPct: pct,
    severity: row.severity,
    evidence: Array.isArray(row.evidence) ? row.evidence : [],
    recommendedAction: row.recommended_action,
    owner: def.owner,
    impact: def.impact,
    effort: def.effort,
    rank: index + 1,
  };
}

export async function getRadar(
  workspaceId: string,
  workspaceName: string,
  rangeInput: unknown,
  options: { now?: Date } = {},
) {
  const rangeKey = parseRange(rangeInput);
  const now = options.now ?? new Date();
  const bounds = rangeBounds(rangeKey, now);
  const [current, previous] = await Promise.all([
    loadRadarConversations(workspaceId, bounds.currentStart, bounds.currentEnd),
    bounds.previousStart ? loadRadarConversations(workspaceId, bounds.previousStart, bounds.previousEnd) : Promise.resolve([] as ConversationLite[]),
  ]);

  const baseline = buildBaselineRadar(current, previous, rangeKey);
  const report = await queryOne<any>(`SELECT * FROM radar_reports WHERE workspace_id = $1 AND range_key = $2`, [workspaceId, rangeKey]);

  let mode: "baseline" | "ai" = "baseline";
  let painPoints: any[] = baseline.painPoints;
  let requestedItems: any[] = baseline.requestedItems;
  let emergingNeeds: any[] = baseline.emergingNeeds;
  let commonQuestions: any[] = baseline.commonQuestions;
  let recommendedActions: any[] = baseline.recommendedActions;
  let headline = baseline.headline;
  let summary = baseline.summary;
  let model: string | null = null;
  let generatedAt: string | null = null;
  let staleCount = 0;

  if (report && report.source === "ai") {
    const rows = await query<any>(`SELECT * FROM pain_points WHERE workspace_id = $1 AND range_key = $2 AND source = 'ai' ORDER BY occurrence_count DESC, title ASC`, [workspaceId, rangeKey]);
    if (rows.length > 0) {
      mode = "ai";
      painPoints = rows.map(mapAiPainPoint);
      requestedItems = Array.isArray(report.requested_items) ? report.requested_items : [];
      emergingNeeds = Array.isArray(report.emerging_needs) ? report.emerging_needs : [];
      commonQuestions = Array.isArray(report.common_questions) ? report.common_questions : [];
      recommendedActions = Array.isArray(report.recommended_actions) ? report.recommended_actions : [];
      headline = report.headline;
      summary = report.summary;
      model = report.model;
      generatedAt = new Date(report.created_at).toISOString();
      const generatedMs = new Date(report.created_at).getTime();
      staleCount = current.filter((c) => new Date(c.created_at).getTime() > generatedMs).length;
    }
  }

  const sentimentDistribution = { positive: 0, neutral: 0, negative: 0, mixed: 0 };
  const channelDistribution: Record<string, number> = { email: 0, whatsapp: 0, website: 0 };
  let aiAnalyzedCount = 0;
  for (const c of current) {
    sentimentDistribution[sentimentOf(c)]++;
    channelDistribution[c.channel_type] = (channelDistribution[c.channel_type] ?? 0) + 1;
    if (c.insight?.analyzed_by === "ai") aiAnalyzedCount++;
  }

  const series = buildTimeSeries(current, rangeKey, now);

  return {
    range: rangeKey,
    rangeLabel: RANGE_LABEL[rangeKey],
    mode,
    source: mode,
    model,
    generatedAt,
    staleCount,
    headline,
    summary,
    painPoints,
    requestedItems,
    emergingNeeds,
    commonQuestions,
    recommendedActions,
    clusters: baseline.clusters,
    analytics: {
      conversationCount: current.length,
      previousConversationCount: previous.length,
      aiAnalyzedCount,
      unresolvedHighPriority: countUnresolvedHighPriority(current),
      sentimentDistribution,
      channelDistribution,
      series,
      negativeShare: current.length ? Math.round(((sentimentDistribution.negative + sentimentDistribution.mixed * 0.5) / current.length) * 100) : 0,
      baselineRecommendedActions: baseline.recommendedActions,
    },
  };
}

/** Run AI Pain Radar over stored conversations, validate/ground the output, then persist it to Netlify Database. */
export async function refreshRadar(workspaceId: string, workspaceName: string, rangeInput: unknown, industry?: string) {
  const rangeKey = parseRange(rangeInput);
  const bounds = rangeBounds(rangeKey);
  const [current, previous] = await Promise.all([
    loadRadarConversations(workspaceId, bounds.currentStart, bounds.currentEnd),
    bounds.previousStart ? loadRadarConversations(workspaceId, bounds.previousStart, bounds.previousEnd) : Promise.resolve([] as ConversationLite[]),
  ]);
  if (current.length === 0) throw new ApiError(400, "no_conversations", "There are no conversations in this period to analyse.");

  const { radar, model } = await generateRadar({ workspaceId, workspaceName, rangeKey, industry, current, previous });
  const byId = new Map(current.map((c) => [c.id, c]));
  const canonicalOf = (c: ConversationLite): string => resonanceFor(c).key as string;

  // Membership is grounded in each conversation's AI-assigned canonical issue key.
  const groups = new Map<string, ConversationLite[]>();
  for (const conv of current) {
    const key = canonicalOf(conv);
    const list = groups.get(key);
    if (list) list.push(conv);
    else groups.set(key, [conv]);
  }
  const nonGeneral = Array.from(groups.entries()).filter(([key]) => key !== "general_enquiry");
  // If a period only contains general enquiries, still produce one honest group rather than failing.
  const clusterEntries = nonGeneral.length > 0 ? nonGeneral : Array.from(groups.entries());

  const prevCounts = new Map<string, number>();
  if (rangeKey !== "all") {
    for (const conv of previous) {
      const key = canonicalOf(conv);
      prevCounts.set(key, (prevCounts.get(key) || 0) + 1);
    }
  }
  const previousTotal = rangeKey === "all" ? 0 : previous.length;

  const rawByCanonical = new Map<string, (typeof radar.pain_points)[number]>();
  for (const raw of radar.pain_points) {
    if (!rawByCanonical.has(raw.canonical_key)) rawByCanonical.set(raw.canonical_key, raw);
  }

  function evidenceFor(conv: ConversationLite, rawQuote?: string) {
    const customerText = conv.customer_text || conv.subject;
    let quote = (rawQuote || "").trim();
    const lowerText = customerText.toLowerCase();
    if (!quote || !lowerText.includes(quote.toLowerCase().replace(/…$/, "").slice(0, 40))) {
      const lines = customerText.split("\n").map((l) => l.trim()).filter(Boolean);
      quote = lines[lines.length - 1] || conv.subject;
    }
    if (quote.length > 170) quote = `${quote.slice(0, 167)}…`;
    return {
      conversationId: conv.id,
      customer: maskName(conv.customer_name),
      quote,
      date: new Date(conv.created_at).toISOString(),
      channel: conv.channel_type,
      subject: conv.subject,
    };
  }

  const usedKeys = new Set<string>();
  const prepared = [];
  for (const [canonical, convos] of clusterEntries) {
    const raw = rawByCanonical.get(canonical);
    const def = clusterDef(canonical);
    let key = canonical.replace(/[^a-z0-9_]/g, "_").slice(0, 40) || "issue";
    while (usedKeys.has(key)) key = `${key.slice(0, 35)}_${usedKeys.size + 1}`;
    usedKeys.add(key);

    const memberIds = new Set(convos.map((c) => c.id));
    const evidence = [];
    if (raw) {
      for (const ev of raw.evidence) {
        if (!memberIds.has(ev.conversation_id)) continue;
        if (evidence.some((e) => e.conversationId === ev.conversation_id)) continue;
        evidence.push(evidenceFor(byId.get(ev.conversation_id)!, ev.quote));
        if (evidence.length >= 4) break;
      }
    }
    if (evidence.length === 0) {
      for (const conv of convos.slice(0, 3)) evidence.push(evidenceFor(conv));
    }

    const occurrence = convos.length;
    const prevCount = rangeKey === "all" ? 0 : Math.max(0, Math.min(previousTotal, prevCounts.get(canonical) || 0));
    const { trend } = computeTrend(occurrence, prevCount, rangeKey);

    prepared.push({
      key,
      title: (raw?.title || def.title).trim().slice(0, 90),
      description: (raw?.description || def.description).trim().slice(0, 400),
      category: raw?.category || def.category,
      severity: raw?.severity || def.severity,
      occurrence_count: occurrence,
      previous_count: prevCount,
      trend,
      evidence,
      recommended_action: (raw?.recommended_action || def.action).trim().slice(0, 400),
      source: "ai" as const,
      rank: 0,
    });
  }

  if (prepared.length === 0) {
    throw new ApiError(502, "ai_invalid_response", "The AI report could not be matched to the analysed conversations. Please try again.");
  }
  prepared.sort((a, b) => b.occurrence_count - a.occurrence_count || a.title.localeCompare(b.title));
  prepared.forEach((p, i) => (p.rank = i + 1));

  // Ground requested-item counts by scanning the stored customer messages again.
  const STOP_WORDS = new Set(["the", "and", "with", "for", "of", "a", "an", "in", "to", "on", "by", "or", "new", "more", "our"]);
  const GENERIC_PRODUCT_WORDS = new Set(["sofa", "sofas", "wardrobe", "wardrobes", "table", "tables", "chair", "chairs", "bed", "beds", "lamp", "lamps", "rug", "rugs", "cabinet", "cabinets", "desk", "desks", "armchair", "armchairs", "mattress", "mattresses", "vase", "console", "sideboard", "set", "sets", "3-seater", "2-seater", "three-seater", "sectional", "furniture", "piece", "pieces", "home"]);
  function mentionsToken(haystack: string, token: string): boolean {
    if (token.includes("-")) return haystack.includes(token);
    const base = token.replace(/s$/, "");
    return new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(s|es)?\\b`, "i").test(haystack);
  }
  function groundCount(name: string): number {
    const tokens = name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    if (tokens.length === 0) return 0;
    const distinctive = tokens.filter((t) => !GENERIC_PRODUCT_WORDS.has(t));
    const required = distinctive.length > 0 ? distinctive : tokens;
    return current.filter((c) => {
      const hay = `${c.customer_text} ${c.subject}`.toLowerCase();
      return required.every((t) => mentionsToken(hay, t));
    }).length;
  }
  const seenItems = new Set<string>();
  let requestedItems = radar.requested_items
    .map((it) => {
      const count = groundCount(it.name);
      return { name: it.name.trim().slice(0, 80), count, note: `${count} of ${current.length} conversations` };
    })
    .filter((it) => {
      const k = it.name.toLowerCase();
      if (it.count === 0 || seenItems.has(k)) return false;
      seenItems.add(k);
      return true;
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  if (requestedItems.length === 0) {
    requestedItems = countProducts(current)
      .slice(0, 8)
      .map((p) => ({ name: p.name, count: p.count, note: `${p.count} of ${current.length} conversations` }));
  }

  const commonQuestions = radar.common_questions
    .map((q) => ({ ...q, count: Math.max(1, Math.min(current.length, q.count)) }))
    .slice(0, 8);
  const recommendedActions = radar.recommended_actions.slice(0, 6);
  const emergingNeeds = radar.emerging_needs.slice(0, 5);

  // Ground the narrative in validated counts instead of trusting model-written numbers.
  const top = prepared[0];
  const second = prepared[1];
  const summaryParts = [
    `${top.occurrence_count} of ${current.length} conversation${current.length === 1 ? "" : "s"} in ${RANGE_LABEL[rangeKey].toLowerCase()} ${top.occurrence_count === 1 ? "points" : "point"} to ${top.title.toLowerCase()}${second ? `, followed by ${second.title.toLowerCase()} (${second.occurrence_count})` : ""}.`,
  ];
  const fastest = prepared
    .filter((p) => p.previous_count > 0 && p.occurrence_count > p.previous_count)
    .sort((a, b) => (b.occurrence_count - b.previous_count) / b.previous_count - (a.occurrence_count - a.previous_count) / a.previous_count)[0];
  if (fastest) {
    summaryParts.push(`The fastest-rising issue is ${fastest.title.toLowerCase()} (${fastest.previous_count} → ${fastest.occurrence_count} vs the previous period).`);
  } else if (rangeKey !== "all" && previous.length > 0) {
    summaryParts.push(`No issue is rising sharply against the previous period (${previous.length} conversations).`);
  }
  const summary = summaryParts.join(" ");
  const headline = radar.headline.trim() || `${top.title} is the top customer friction point`;

  await transaction(async (client) => {
    await client.query(`DELETE FROM pain_points WHERE workspace_id = $1 AND range_key = $2`, [workspaceId, rangeKey]);
    for (const p of prepared) {
      await client.query(
        `INSERT INTO pain_points (workspace_id, range_key, key, title, description, category, occurrence_count, previous_count, trend, severity, evidence, recommended_action, source, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, 'ai', NOW())`,
        [workspaceId, rangeKey, p.key, p.title, p.description, p.category, p.occurrence_count, p.previous_count, p.trend, p.severity, JSON.stringify(p.evidence), p.recommended_action],
      );
    }
    await client.query(
      `INSERT INTO radar_reports (workspace_id, range_key, source, model, headline, summary, recommended_actions, requested_items, emerging_needs, common_questions, conversation_count, created_at)
       VALUES ($1, $2, 'ai', $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10, NOW())
       ON CONFLICT (workspace_id, range_key) DO UPDATE SET
         source = 'ai', model = EXCLUDED.model, headline = EXCLUDED.headline, summary = EXCLUDED.summary,
         recommended_actions = EXCLUDED.recommended_actions, requested_items = EXCLUDED.requested_items,
         emerging_needs = EXCLUDED.emerging_needs, common_questions = EXCLUDED.common_questions,
         conversation_count = EXCLUDED.conversation_count, created_at = NOW()`,
      [workspaceId, rangeKey, model, headline, summary, JSON.stringify(recommendedActions), JSON.stringify(requestedItems), JSON.stringify(emergingNeeds), JSON.stringify(commonQuestions), current.length],
    );
  });

  return getRadar(workspaceId, workspaceName, rangeKey);
}


