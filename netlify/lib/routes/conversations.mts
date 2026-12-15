import { ApiError, clampText, intParam, json, readJson, requireUuid, str } from "../http.mts";
import { query, queryOne, transaction } from "../db.mts";
import { audit, requireRole, requireWorkspace, type WorkspaceContext } from "../auth.mts";
import { classifyByRules } from "../baseline.mts";
import { analyzeAndSaveConversation, loadThread } from "../analysis.mts";
import { suggestReply, rewriteReply } from "../ai.mts";
import { deliverAgentMessage, type ChannelRow } from "../channels.mts";
import type { RouteInput } from "./types.mts";

const STATUSES = ["open", "pending", "resolved", "snoozed"] as const;
const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
const CHANNELS = ["email", "whatsapp", "website"] as const;

function fallbackInsight(customerText: string, subject: string) {
  const rule = classifyByRules(customerText, subject);
  return {
    id: null,
    category: rule.category,
    intent: rule.intent,
    sentiment: rule.sentiment,
    urgency: rule.urgency,
    summary: rule.summary,
    suggested_reply: rule.suggested_reply,
    pain_key: rule.pain_key,
    pain_label: rule.pain_label,
    extracted_info: rule.extracted_info,
    tags: rule.tags,
    analyzed_by: "baseline",
    model: null,
    updated_at: null,
    fallback: true,
  };
}

async function loadConversationDetail(ctx: WorkspaceContext, conversationId: string) {
  const conversation = await queryOne<any>(
    `SELECT c.id, c.subject, c.status, c.priority, c.unread_count, c.is_demo_data, c.first_response_minutes, c.csat,
            c.resolved_at, c.created_at, c.updated_at, c.last_message_at, c.assigned_agent_id,
            cu.id AS customer_id, cu.name AS customer_name, cu.email AS customer_email, cu.phone AS customer_phone,
            cu.company AS customer_company, cu.location AS customer_location, cu.tags AS customer_tags,
            cu.metadata AS customer_metadata, cu.created_at AS customer_since, cu.updated_at AS customer_updated_at,
            ch.id AS channel_id, ch.channel_type, ch.name AS channel_name, ch.connection_status AS channel_status,
            u.name AS assignee_name, u.avatar_color AS assignee_color
       FROM conversations c
       JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
       JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
       LEFT JOIN users u ON u.id = c.assigned_agent_id
      WHERE c.id = $1 AND c.workspace_id = $2`,
    [conversationId, ctx.workspace.id],
  );
  if (!conversation) throw new ApiError(404, "not_found", "Conversation not found.");

  const [messages, notes, insightRow, otherConversations, agents] = await Promise.all([
    query<any>(
      `SELECT m.id, m.sender_type, m.sender_user_id, m.content, m.message_type, m.delivery_mode, m.sent_at, m.metadata,
              u.name AS sender_name, u.avatar_color AS sender_color
         FROM messages m LEFT JOIN users u ON u.id = m.sender_user_id
        WHERE m.conversation_id = $1 AND m.workspace_id = $2
        ORDER BY m.sent_at ASC, m.id ASC`,
      [conversationId, ctx.workspace.id],
    ),
    query<any>(
      `SELECT n.id, n.content, n.created_at, n.user_id, u.name AS author_name, u.avatar_color AS author_color
         FROM internal_notes n LEFT JOIN users u ON u.id = n.user_id
        WHERE n.conversation_id = $1 AND n.workspace_id = $2
        ORDER BY n.created_at ASC`,
      [conversationId, ctx.workspace.id],
    ),
    queryOne<any>(`SELECT * FROM conversation_insights WHERE conversation_id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id]),
    query<any>(
      `SELECT c.id, c.subject, c.status, c.priority, c.created_at, c.last_message_at, ch.channel_type
         FROM conversations c JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
        WHERE c.customer_id = $1 AND c.workspace_id = $2 AND c.id <> $3
        ORDER BY c.last_message_at DESC LIMIT 6`,
      [conversation.customer_id, ctx.workspace.id, conversationId],
    ),
    query<any>(
      `SELECT u.id, u.name, u.email, u.avatar_color, wm.role
         FROM workspace_members wm JOIN users u ON u.id = wm.user_id
        WHERE wm.workspace_id = $1
        ORDER BY CASE wm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'agent' THEN 2 ELSE 3 END, u.name ASC`,
      [ctx.workspace.id],
    ),
  ]);

  const customerText = messages
    .filter((m) => m.sender_type === "customer")
    .map((m) => m.content)
    .join("\n");
  const insight = insightRow ?? fallbackInsight(customerText, conversation.subject);

  return {
    conversation: {
      ...conversation,
      customer_tags: conversation.customer_tags || [],
      customer_metadata: conversation.customer_metadata || {},
    },
    messages,
    notes,
    insight,
    otherConversations,
    agents,
  };
}

export async function handleConversationRoutes(input: RouteInput): Promise<Response | null> {
  const { req, url, method, path, seg } = input;

  // GET /conversations — filterable list + sidebar counts
  if (method === "GET" && path === "/conversations") {
    const ctx = await requireWorkspace(req);
    const params: unknown[] = [ctx.workspace.id];
    let where = `c.workspace_id = $1`;

    const status = (url.searchParams.get("status") || "all").toLowerCase();
    if (status === "unresolved") where += ` AND c.status IN ('open', 'pending')`;
    else if ((STATUSES as readonly string[]).includes(status)) {
      params.push(status);
      where += ` AND c.status = $${params.length}`;
    }
    const channel = (url.searchParams.get("channel") || "").toLowerCase();
    if ((CHANNELS as readonly string[]).includes(channel)) {
      params.push(channel);
      where += ` AND ch.channel_type = $${params.length}`;
    }
    const priority = (url.searchParams.get("priority") || "").toLowerCase();
    if ((PRIORITIES as readonly string[]).includes(priority)) {
      params.push(priority);
      where += ` AND c.priority = $${params.length}`;
    }
    const assignee = (url.searchParams.get("assignee") || "").toLowerCase();
    if (assignee === "me") {
      params.push(ctx.user.id);
      where += ` AND c.assigned_agent_id = $${params.length}`;
    } else if (assignee === "unassigned") {
      where += ` AND c.assigned_agent_id IS NULL`;
    } else if (assignee && assignee !== "all") {
      requireUuid(assignee, "assignee");
      params.push(assignee);
      where += ` AND c.assigned_agent_id = $${params.length}`;
    }
    const category = (url.searchParams.get("category") || "").trim();
    if (category) {
      params.push(category);
      where += ` AND i.category = $${params.length}`;
    }
    const unreadOnly = url.searchParams.get("unread") === "1" || url.searchParams.get("unread") === "true";
    if (unreadOnly) where += ` AND c.unread_count > 0`;
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    if (q) {
      params.push(`%${q}%`);
      where += ` AND (c.subject ILIKE $${params.length} OR cu.name ILIKE $${params.length} OR cu.email ILIKE $${params.length} OR cu.phone ILIKE $${params.length} OR EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id AND m.content ILIKE $${params.length}))`;
    }
    const limit = intParam(url.searchParams.get("limit"), 80, 1, 150);
    const offset = intParam(url.searchParams.get("offset"), 0, 0, 5000);
    params.push(limit, offset);
    const limitIdx = params.length - 1;
    const offsetIdx = params.length;

    const rows = await query<any>(
      `SELECT c.id, c.subject, c.status, c.priority, c.unread_count, c.last_message_at, c.created_at, c.updated_at,
              c.assigned_agent_id, c.is_demo_data,
              cu.id AS customer_id, cu.name AS customer_name, cu.email AS customer_email, cu.phone AS customer_phone,
              ch.id AS channel_id, ch.channel_type, ch.name AS channel_name, ch.connection_status AS channel_status,
              u.name AS assignee_name, u.avatar_color AS assignee_color,
              i.category, i.intent, i.sentiment, i.urgency, i.pain_label, i.analyzed_by,
              (SELECT LEFT(m.content, 260) FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) AS last_message,
              (SELECT m.sender_type FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) AS last_sender_type,
              (SELECT m.delivery_mode FROM messages m WHERE m.conversation_id = c.id AND m.workspace_id = c.workspace_id ORDER BY m.sent_at DESC, m.id DESC LIMIT 1) AS last_delivery_mode
         FROM conversations c
         JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
         JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
         LEFT JOIN users u ON u.id = c.assigned_agent_id
         LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = c.workspace_id
        WHERE ${where}
        ORDER BY c.last_message_at DESC
        LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params,
    );

    const [summary, byChannelRows, categoryRows] = await Promise.all([
      queryOne<any>(
        `SELECT COUNT(*)::int AS all_count,
                COUNT(*) FILTER (WHERE unread_count > 0)::int AS unread,
                COUNT(*) FILTER (WHERE assigned_agent_id = $2 AND status IN ('open', 'pending'))::int AS assigned_to_me,
                COUNT(*) FILTER (WHERE status IN ('open', 'pending'))::int AS unresolved,
                COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved
           FROM conversations WHERE workspace_id = $1`,
        [ctx.workspace.id, ctx.user.id],
      ),
      query<any>(
        `SELECT ch.channel_type, COUNT(*)::int AS count FROM conversations c JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id WHERE c.workspace_id = $1 GROUP BY ch.channel_type`,
        [ctx.workspace.id],
      ),
      query<any>(
        `SELECT i.category, COUNT(*)::int AS count FROM conversation_insights i WHERE i.workspace_id = $1 AND i.category IS NOT NULL GROUP BY i.category ORDER BY count DESC`,
        [ctx.workspace.id],
      ),
    ]);
    const byChannel: Record<string, number> = { email: 0, whatsapp: 0, website: 0 };
    for (const r of byChannelRows) byChannel[r.channel_type] = Number(r.count);

    return json({
      conversations: rows,
      counts: {
        all: Number(summary?.all_count || 0),
        unread: Number(summary?.unread || 0),
        assignedToMe: Number(summary?.assigned_to_me || 0),
        unresolved: Number(summary?.unresolved || 0),
        resolved: Number(summary?.resolved || 0),
        byChannel,
        categories: categoryRows.map((r) => ({ category: r.category, count: Number(r.count) })),
      },
    });
  }

  // POST /ai/rewrite
  if (method === "POST" && path === "/ai/rewrite") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const body = await readJson(req);
    const text = clampText(body.text, 4000, "Draft", 2);
    const tone = ["friendly", "formal", "concise", "empathetic"].includes(String(body.tone)) ? String(body.tone) : "friendly";
    let customerName: string | undefined;
    let channelType: string | undefined;
    if (body.conversationId) {
      const conversationId = requireUuid(body.conversationId, "conversation id");
      const row = await queryOne<any>(
        `SELECT cu.name AS customer_name, ch.channel_type FROM conversations c
           JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
           JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
          WHERE c.id = $1 AND c.workspace_id = $2`,
        [conversationId, ctx.workspace.id],
      );
      if (!row) throw new ApiError(404, "not_found", "Conversation not found.");
      customerName = row.customer_name;
      channelType = row.channel_type;
    }
    const result = await rewriteReply({ workspaceId: ctx.workspace.id, workspaceName: ctx.workspace.name, text, tone, customerName, channelType });
    return json({ text: result.text, tone, model: result.model });
  }

  if (seg[0] !== "conversations" || !seg[1]) return null;

  // GET /conversations/:id
  if (method === "GET" && seg.length === 2) {
    const ctx = await requireWorkspace(req);
    const conversationId = requireUuid(seg[1], "conversation id");
    return json(await loadConversationDetail(ctx, conversationId));
  }

  if (seg.length === 2 && method === "PATCH") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const body = await readJson(req);
    const existing = await queryOne<any>(`SELECT id, status, priority, assigned_agent_id FROM conversations WHERE id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id]);
    if (!existing) throw new ApiError(404, "not_found", "Conversation not found.");

    const sets: string[] = [];
    const params: unknown[] = [conversationId, ctx.workspace.id];
    let nextStatus: string | null = null;
    let nextAssignee: string | null | undefined = undefined;
    let nextPriority: string | null = null;

    if ("status" in body) {
      const status = String(body.status || "");
      if (!(STATUSES as readonly string[]).includes(status)) throw new ApiError(400, "invalid_status", "Invalid conversation status.");
      nextStatus = status;
      params.push(status);
      sets.push(`status = $${params.length}`);
    }
    if ("priority" in body) {
      const priority = String(body.priority || "");
      if (!(PRIORITIES as readonly string[]).includes(priority)) throw new ApiError(400, "invalid_priority", "Invalid priority.");
      nextPriority = priority;
      params.push(priority);
      sets.push(`priority = $${params.length}`);
    }
    if ("assigned_agent_id" in body) {
      if (body.assigned_agent_id === null || body.assigned_agent_id === "") {
        nextAssignee = null;
        sets.push(`assigned_agent_id = NULL`);
      } else {
        const agentId = requireUuid(body.assigned_agent_id, "assignee id");
        const member = await queryOne(
          `SELECT 1 FROM workspace_members wm JOIN users u ON u.id = wm.user_id WHERE wm.workspace_id = $1 AND wm.user_id = $2 AND wm.role IN ('owner', 'admin', 'agent')`,
          [ctx.workspace.id, agentId],
        );
        if (!member) throw new ApiError(400, "invalid_assignee", "You can only assign conversations to agents in this workspace.");
        nextAssignee = agentId;
        params.push(agentId);
        sets.push(`assigned_agent_id = $${params.length}`);
      }
    }
    if (sets.length === 0) throw new ApiError(400, "no_changes", "Nothing to update.");
    sets.push(`updated_at = NOW()`);

    let systemMessage: string | null = null;
    if (nextStatus && nextStatus !== existing.status) {
      if (nextStatus === "resolved") {
        sets.push(`resolved_at = NOW()`);
        systemMessage = "Conversation marked as resolved.";
      } else if (existing.status === "resolved") {
        sets.push(`resolved_at = NULL`);
        systemMessage = "Conversation reopened.";
      }
    }

    await transaction(async (client) => {
      await client.query(`UPDATE conversations SET ${sets.join(", ")} WHERE id = $1 AND workspace_id = $2`, params);
      if (systemMessage) {
        await client.query(
          `INSERT INTO messages (conversation_id, workspace_id, sender_type, sender_user_id, content, message_type, delivery_mode, sent_at, metadata)
           VALUES ($1, $2, 'system', $3, $4, 'system', 'simulated', NOW(), '{}'::jsonb)`,
          [conversationId, ctx.workspace.id, ctx.user.id, systemMessage],
        );
      }
    });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (nextStatus) {
      before.status = existing.status;
      after.status = nextStatus;
    }
    if (nextPriority) {
      before.priority = existing.priority;
      after.priority = nextPriority;
    }
    if (nextAssignee !== undefined) {
      before.assigned_agent_id = existing.assigned_agent_id;
      after.assigned_agent_id = nextAssignee;
    }
    await audit(ctx.workspace.id, ctx.user.id, "conversation.updated", "conversation", conversationId, { before, after });

    const updated = await queryOne<any>(`SELECT id, status, priority, assigned_agent_id, resolved_at, updated_at FROM conversations WHERE id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id]);
    return json({ conversation: updated });
  }

  // POST /conversations/:id/read
  if (method === "POST" && seg.length === 3 && seg[2] === "read") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const row = await queryOne<any>(`UPDATE conversations SET unread_count = 0 WHERE id = $1 AND workspace_id = $2 RETURNING id, unread_count`, [conversationId, ctx.workspace.id]);
    if (!row) throw new ApiError(404, "not_found", "Conversation not found.");
    return json({ ok: true, unread_count: 0 });
  }

  // POST /conversations/:id/messages — send agent reply through channel adapter
  if (method === "POST" && seg.length === 3 && seg[2] === "messages") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const body = await readJson(req);
    const content = clampText(body.content, 6000, "Reply", 1);

    const row = await queryOne<any>(
      `SELECT c.id, c.subject, c.status, c.workspace_id,
              cu.name AS customer_name, cu.email AS customer_email, cu.phone AS customer_phone,
              ch.id AS channel_id, ch.workspace_id AS channel_workspace_id, ch.channel_type, ch.name AS channel_name,
              ch.connection_status, ch.credentials_reference, ch.config, ch.webhook_key
         FROM conversations c
         JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
         JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
        WHERE c.id = $1 AND c.workspace_id = $2`,
      [conversationId, ctx.workspace.id],
    );
    if (!row) throw new ApiError(404, "not_found", "Conversation not found.");

    const channel: ChannelRow = {
      id: row.channel_id,
      workspace_id: row.channel_workspace_id,
      channel_type: row.channel_type,
      name: row.channel_name,
      connection_status: row.connection_status,
      credentials_reference: row.credentials_reference,
      config: row.config || {},
      webhook_key: row.webhook_key,
    };
    const delivery = await deliverAgentMessage({
      channel,
      customer: { name: row.customer_name, email: row.customer_email, phone: row.customer_phone },
      conversation: { id: row.id, subject: row.subject },
      content,
    });

    const result = await transaction(async (client) => {
      const inserted = await client.query(
        `INSERT INTO messages (conversation_id, workspace_id, sender_type, sender_user_id, content, message_type, delivery_mode, sent_at, metadata)
         VALUES ($1, $2, 'agent', $3, $4, 'text', $5, NOW(), $6::jsonb)
         RETURNING id, sender_type, sender_user_id, content, message_type, delivery_mode, sent_at, metadata`,
        [conversationId, ctx.workspace.id, ctx.user.id, content, delivery.delivery_mode, JSON.stringify({ ...(delivery.metadata || {}), provider_message_id: delivery.provider_message_id ?? null, note: delivery.note, channel: channel.channel_type })],
      );
      await client.query(
        `UPDATE conversations
            SET unread_count = 0,
                status = CASE WHEN status = 'resolved' THEN 'open' ELSE status END,
                resolved_at = CASE WHEN status = 'resolved' THEN NULL ELSE resolved_at END,
                last_message_at = NOW(), updated_at = NOW()
          WHERE id = $1 AND workspace_id = $2`,
        [conversationId, ctx.workspace.id],
      );
      return inserted.rows[0];
    });

    await audit(ctx.workspace.id, ctx.user.id, "conversation.reply_sent", "conversation", conversationId, { channel: channel.channel_type, delivery_mode: delivery.delivery_mode });
    return json(
      {
        message: { ...result, sender_name: ctx.user.name, sender_color: ctx.user.avatar_color },
        delivery: { mode: delivery.delivery_mode, note: delivery.note, simulated: delivery.delivery_mode === "simulated" },
      },
      201,
    );
  }

  // POST /conversations/:id/notes — internal note
  if (method === "POST" && seg.length === 3 && seg[2] === "notes") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const body = await readJson(req);
    const content = clampText(body.content, 2000, "Note", 1);
    const exists = await queryOne(`SELECT 1 FROM conversations WHERE id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id]);
    if (!exists) throw new ApiError(404, "not_found", "Conversation not found.");
    const note = await queryOne<any>(
      `INSERT INTO internal_notes (workspace_id, conversation_id, user_id, content) VALUES ($1, $2, $3, $4) RETURNING id, content, created_at, user_id`,
      [ctx.workspace.id, conversationId, ctx.user.id, content],
    );
    await audit(ctx.workspace.id, ctx.user.id, "conversation.note_added", "conversation", conversationId);
    return json({ note: { ...note, author_name: ctx.user.name, author_color: ctx.user.avatar_color } }, 201);
  }

  // POST /conversations/:id/analyze — AI classification, summary, suggested reply
  if (method === "POST" && seg.length === 3 && seg[2] === "analyze") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const result = await analyzeAndSaveConversation(ctx.workspace.id, ctx.workspace.name, conversationId);
    await audit(ctx.workspace.id, ctx.user.id, "conversation.analyzed", "conversation", conversationId, { model: result.model });
    return json({ insight: result.insight, model: result.model });
  }

  // POST /conversations/:id/suggest — regenerate/tone-adjust a suggested reply
  if (method === "POST" && seg.length === 3 && seg[2] === "suggest") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const conversationId = requireUuid(seg[1], "conversation id");
    const body = await readJson(req);
    const tone = ["friendly", "formal", "concise", "empathetic"].includes(String(body.tone)) ? String(body.tone) : "friendly";
    const instruction = str(body.instruction).trim().slice(0, 500);
    const { conversation, messages } = await loadThread(ctx.workspace.id, conversationId);
    const insight = await queryOne<any>(`SELECT summary, category, intent, sentiment FROM conversation_insights WHERE conversation_id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id]);
    const result = await suggestReply({
      workspaceId: ctx.workspace.id,
      workspaceName: ctx.workspace.name,
      customerName: conversation.customer_name,
      channelType: conversation.channel_type,
      subject: conversation.subject,
      messages,
      insight,
      tone,
      instruction,
    });
    if (insight) {
      await query(`UPDATE conversation_insights SET suggested_reply = $3 WHERE conversation_id = $1 AND workspace_id = $2`, [conversationId, ctx.workspace.id, result.reply]);
    }
    return json({ reply: result.reply, tone, model: result.model });
  }

  return null;
}
