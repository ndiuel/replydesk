import { ApiError, assertEmail, clampText, json, normalizeEmail, readJson } from "../http.mts";
import { query, queryOne, transaction } from "../db.mts";
import type { RouteInput } from "./types.mts";

// A tiny in-memory burst limiter for public chat endpoints. It is intentionally best-effort:
// Netlify Functions may scale horizontally, so database-backed caps below are the durable guard.
const bursts = new Map<string, { count: number; resetAt: number }>();

function burstLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const entry = bursts.get(key);
  if (!entry || entry.resetAt < now) {
    bursts.set(key, { count: 1, resetAt: now + windowMs });
    if (bursts.size > 2000) {
      for (const [k, v] of bursts) if (v.resetAt < now) bursts.delete(k);
    }
    return;
  }
  entry.count++;
  if (entry.count > limit) throw new ApiError(429, "rate_limited", "Too many messages in a short time. Please wait a moment and try again.");
}

function clientKey(req: Request): string {
  return req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anonymous";
}

async function activeWebsiteChannel(key: string) {
  const channel = await queryOne<any>(
    `SELECT ch.id, ch.workspace_id, ch.name, ch.config, ch.webhook_key, ch.connection_status, w.name AS workspace_name
       FROM channels ch JOIN workspaces w ON w.id = ch.workspace_id
      WHERE ch.webhook_key = $1 AND ch.channel_type = 'website' AND ch.connection_status = 'connected'`,
    [key],
  );
  if (!channel) throw new ApiError(404, "chat_unavailable", "This chat link is not active.");
  return channel;
}

function publicMessage(row: any) {
  return { id: row.id, sender_type: row.sender_type, content: row.content, sent_at: row.sent_at };
}

export async function handlePublicRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path, seg, url } = input;

  // GET /public/widget/:workspaceId — embed config for the <script> widget (public, non-sensitive)
  if (method === "GET" && seg[0] === "public" && seg[1] === "widget" && seg[2] && seg.length === 3) {
    const channel = await queryOne<any>(
      `SELECT ch.name, ch.config, ch.webhook_key, w.name AS workspace_name
         FROM channels ch JOIN workspaces w ON w.id = ch.workspace_id
        WHERE ch.workspace_id = $1 AND ch.channel_type = 'website' AND ch.connection_status = 'connected'
        ORDER BY ch.created_at ASC LIMIT 1`,
      [seg[2]],
    );
    if (!channel) throw new ApiError(404, "chat_unavailable", "Live chat is not enabled for this workspace.");
    return json({ workspace_name: channel.workspace_name, channel_name: channel.name, greeting: channel.config?.greeting || "Hi! How can we help?", chat_url: `${url.origin}/chat/${channel.webhook_key}` });
  }

  if (seg[0] !== "public" || seg[1] !== "chat" || !seg[2]) return null;
  const key = seg[2];

  if (method === "GET" && seg.length === 3) {
    const channel = await activeWebsiteChannel(key);
    return json({
      workspace_name: channel.workspace_name,
      channel_name: channel.name,
      greeting: channel.config?.greeting || "Hi! How can we help you today?",
    });
  }

  // POST /public/chat/:key/session — start a new live chat conversation
  if (method === "POST" && seg.length === 4 && seg[3] === "session") {
    burstLimit(`session:${clientKey(req)}`, 8, 60_000);
    const channel = await activeWebsiteChannel(key);
    const body = await readJson(req);
    const name = clampText(body.name, 80, "Name", 2);
    const email = assertEmail(normalizeEmail(body.email));
    const message = clampText(body.message, 2000, "Message", 1);

    const recentCount = await queryOne<any>(
      `SELECT COUNT(*)::int AS count FROM conversations c JOIN customers cu ON cu.id = c.customer_id
        WHERE c.workspace_id = $1 AND c.channel_id = $2 AND lower(cu.email) = $3 AND c.created_at > NOW() - INTERVAL '10 minutes'`,
      [channel.workspace_id, channel.id, email],
    );
    if (Number(recentCount?.count || 0) >= 4) throw new ApiError(429, "rate_limited", "You've started several chats recently. Please continue in your existing chat or try again in a few minutes.");

    const result = await transaction(async (client) => {
      let customer = await client.query(`SELECT id, name FROM customers WHERE workspace_id = $1 AND lower(email) = $2 LIMIT 1`, [channel.workspace_id, email]);
      let customerId: string;
      let customerName: string;
      if (customer.rowCount) {
        customerId = customer.rows[0].id;
        customerName = customer.rows[0].name;
        await client.query(`UPDATE customers SET updated_at = NOW() WHERE id = $1`, [customerId]);
      } else {
        const inserted = await client.query(
          `INSERT INTO customers (workspace_id, name, email, tags, metadata, created_at, updated_at)
           VALUES ($1, $2, $3, ARRAY['Live chat'], $4::jsonb, NOW(), NOW()) RETURNING id, name`,
          [channel.workspace_id, name, email, JSON.stringify({ source: "website_chat" })],
        );
        customerId = inserted.rows[0].id;
        customerName = inserted.rows[0].name;
      }
      const subject = message.length > 70 ? `${message.slice(0, 67)}…` : message;
      const conv = await client.query(
        `INSERT INTO conversations (workspace_id, customer_id, channel_id, status, priority, subject, unread_count, is_demo_data, created_at, updated_at, last_message_at)
         VALUES ($1, $2, $3, 'open', 'medium', $4, 1, FALSE, NOW(), NOW(), NOW()) RETURNING id, public_token, status, created_at`,
        [channel.workspace_id, customerId, channel.id, subject],
      );
      const msg = await client.query(
        `INSERT INTO messages (conversation_id, workspace_id, sender_type, content, message_type, delivery_mode, sent_at, metadata)
         VALUES ($1, $2, 'customer', $3, 'text', 'inbound', NOW(), $4::jsonb) RETURNING id, sender_type, content, sent_at`,
        [conv.rows[0].id, channel.workspace_id, message, JSON.stringify({ source: "website_chat" })],
      );
      return { token: conv.rows[0].public_token, customerName, message: msg.rows[0] };
    });

    return json(
      {
        token: result.token,
        customer: { name: result.customerName },
        messages: [publicMessage(result.message)],
        workspace_name: channel.workspace_name,
        greeting: channel.config?.greeting || "",
      },
      201,
    );
  }

  // GET /public/chat/:key/thread/:token
  if (method === "GET" && seg.length === 5 && seg[3] === "thread") {
    const channel = await activeWebsiteChannel(key);
    const convo = await queryOne<any>(
      `SELECT c.id, c.public_token, c.status, c.subject, cu.name AS customer_name
         FROM conversations c
         JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
        WHERE c.public_token = $1 AND c.channel_id = $2 AND c.workspace_id = $3`,
      [seg[4], channel.id, channel.workspace_id],
    );
    if (!convo) throw new ApiError(404, "thread_not_found", "This chat session was not found.");
    const messages = await query<any>(
      `SELECT id, sender_type, content, sent_at FROM messages
        WHERE conversation_id = $1 AND workspace_id = $2 AND sender_type IN ('customer', 'agent')
        ORDER BY sent_at ASC, id ASC`,
      [convo.id, channel.workspace_id],
    );
    return json({
      token: convo.public_token,
      status: convo.status,
      closed: convo.status === "resolved",
      customer: { name: convo.customer_name },
      workspace_name: channel.workspace_name,
      channel_name: channel.name,
      greeting: channel.config?.greeting || "",
      messages: messages.map(publicMessage),
    });
  }

  // POST /public/chat/:key/thread/:token/messages
  if (method === "POST" && seg.length === 6 && seg[3] === "thread" && seg[5] === "messages") {
    burstLimit(`msg:${clientKey(req)}`, 20, 60_000);
    const channel = await activeWebsiteChannel(key);
    const content = clampText((await readJson(req)).content, 2000, "Message", 1);
    const convo = await queryOne<any>(
      `SELECT c.id, c.status, c.public_token FROM conversations c WHERE c.public_token = $1 AND c.channel_id = $2 AND c.workspace_id = $3`,
      [seg[4], channel.id, channel.workspace_id],
    );
    if (!convo) throw new ApiError(404, "thread_not_found", "This chat session was not found.");

    const recent = await queryOne<any>(
      `SELECT COUNT(*)::int AS count FROM messages WHERE conversation_id = $1 AND sender_type = 'customer' AND sent_at > NOW() - INTERVAL '1 minute'`,
      [convo.id],
    );
    if (Number(recent?.count || 0) >= 15) throw new ApiError(429, "rate_limited", "You're sending messages very quickly. Please wait a few seconds.");

    const msg = await queryOne<any>(
      `INSERT INTO messages (conversation_id, workspace_id, sender_type, content, message_type, delivery_mode, sent_at, metadata)
       VALUES ($1, $2, 'customer', $3, 'text', 'inbound', NOW(), $4::jsonb) RETURNING id, sender_type, content, sent_at`,
      [convo.id, channel.workspace_id, content, JSON.stringify({ source: "website_chat" })],
    );
    await query(
      `UPDATE conversations
          SET unread_count = unread_count + 1,
              status = CASE WHEN status = 'resolved' THEN 'open' ELSE status END,
              resolved_at = CASE WHEN status = 'resolved' THEN NULL ELSE resolved_at END,
              last_message_at = NOW(), updated_at = NOW(), is_demo_data = FALSE
        WHERE id = $1 AND workspace_id = $2`,
      [convo.id, channel.workspace_id],
    );
    return json({ message: publicMessage(msg) }, 201);
  }

  return null;
}
