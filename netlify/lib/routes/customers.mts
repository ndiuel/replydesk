import { ApiError, clampText, json, readJson, requireUuid } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { audit, requireRole, requireWorkspace } from "../auth.mts";
import type { RouteInput } from "./types.mts";

export async function handleCustomerRoutes(input: RouteInput): Promise<Response | null> {
  const { req, url, method, path, seg } = input;

  if (method === "GET" && path === "/customers") {
    const ctx = await requireWorkspace(req);
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    const tag = (url.searchParams.get("tag") || "").trim().slice(0, 40);
    const params: unknown[] = [ctx.workspace.id];
    let where = `cu.workspace_id = $1`;
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, "\\$&")}%`);
      where += ` AND (cu.name ILIKE $${params.length} ESCAPE '\\' OR cu.email ILIKE $${params.length} ESCAPE '\\' OR cu.phone ILIKE $${params.length} ESCAPE '\\' OR cu.company ILIKE $${params.length} ESCAPE '\\')`;
    }
    if (tag) {
      params.push(tag);
      where += ` AND $${params.length} = ANY(cu.tags)`;
    }
    const rows = await query<any>(
      `SELECT cu.id, cu.name, cu.email, cu.phone, cu.company, cu.location, cu.tags, cu.metadata, cu.created_at, cu.updated_at,
              COUNT(c.id)::int AS conversation_count,
              COUNT(c.id) FILTER (WHERE c.status IN ('open', 'pending'))::int AS open_count,
              MAX(c.last_message_at) AS last_interaction,
              ARRAY_AGG(DISTINCT ch.channel_type) FILTER (WHERE ch.channel_type IS NOT NULL) AS channels,
              AVG(c.csat)::float AS avg_csat,
              AVG(CASE WHEN i.sentiment = 'negative' THEN 1.0 WHEN i.sentiment = 'positive' THEN 0.0 ELSE 0.4 END)::float AS friction_score
         FROM customers cu
         LEFT JOIN conversations c ON c.customer_id = cu.id AND c.workspace_id = cu.workspace_id
         LEFT JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = cu.workspace_id
         LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = cu.workspace_id
        WHERE ${where}
        GROUP BY cu.id
        ORDER BY MAX(c.last_message_at) DESC NULLS LAST, cu.name ASC`,
      params,
    );
    const tags = await query<{ tag: string }>(`SELECT DISTINCT unnest(tags) AS tag FROM customers WHERE workspace_id = $1 ORDER BY tag ASC`, [ctx.workspace.id]);
    return json({
      customers: rows.map((r) => ({ ...r, channels: r.channels || [], tags: r.tags || [], metadata: r.metadata || {} })),
      tags: tags.map((t) => t.tag),
    });
  }

  if (method === "GET" && seg[0] === "customers" && seg[1] && seg.length === 2) {
    const ctx = await requireWorkspace(req);
    const customerId = requireUuid(seg[1], "customer id");
    const customer = await queryOne<any>(
      `SELECT cu.id, cu.name, cu.email, cu.phone, cu.company, cu.location, cu.tags, cu.metadata, cu.created_at, cu.updated_at,
              COUNT(c.id)::int AS conversation_count,
              COUNT(c.id) FILTER (WHERE c.status IN ('open', 'pending'))::int AS open_count,
              MAX(c.last_message_at) AS last_interaction,
              ARRAY_AGG(DISTINCT ch.channel_type) FILTER (WHERE ch.channel_type IS NOT NULL) AS channels,
              AVG(c.csat)::float AS avg_csat
         FROM customers cu
         LEFT JOIN conversations c ON c.customer_id = cu.id AND c.workspace_id = cu.workspace_id
         LEFT JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = cu.workspace_id
        WHERE cu.id = $1 AND cu.workspace_id = $2
        GROUP BY cu.id`,
      [customerId, ctx.workspace.id],
    );
    if (!customer) throw new ApiError(404, "not_found", "Customer not found.");
    const conversations = await query<any>(
      `SELECT c.id, c.subject, c.status, c.priority, c.created_at, c.last_message_at, ch.channel_type,
              i.category, i.sentiment, i.intent, i.summary, i.pain_label
         FROM conversations c
         JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
         LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = c.workspace_id
        WHERE c.customer_id = $1 AND c.workspace_id = $2
        ORDER BY c.last_message_at DESC`,
      [customerId, ctx.workspace.id],
    );
    const extracted = conversations
      .filter((c) => c.summary)
      .slice(0, 6)
      .map((c) => ({ conversation_id: c.id, summary: c.summary, category: c.category, sentiment: c.sentiment, date: c.created_at }));
    return json({
      customer: { ...customer, channels: customer.channels || [], tags: customer.tags || [], metadata: customer.metadata || {} },
      conversations,
      extracted,
    });
  }

  if (method === "PATCH" && seg[0] === "customers" && seg[1] && seg.length === 2) {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const customerId = requireUuid(seg[1], "customer id");
    const body = await readJson(req);
    if (!Array.isArray(body.tags)) throw new ApiError(400, "invalid_tags", "Tags must be a list of short labels.");
    const tags = Array.from(
      new Set(
        body.tags
          .map((t: unknown) => String(t).trim().slice(0, 24))
          .filter((t: string) => t.length > 0),
      ),
    ).slice(0, 12) as string[];
    const updated = await queryOne<any>(
      `UPDATE customers SET tags = $3::text[], updated_at = NOW() WHERE id = $1 AND workspace_id = $2 RETURNING id, name, tags, updated_at`,
      [customerId, ctx.workspace.id, tags],
    );
    if (!updated) throw new ApiError(404, "not_found", "Customer not found.");
    await audit(ctx.workspace.id, ctx.user.id, "customer.tags_updated", "customer", customerId, { tags });
    return json({ customer: { ...updated, tags: updated.tags || [] } });
  }

  return null;
}
