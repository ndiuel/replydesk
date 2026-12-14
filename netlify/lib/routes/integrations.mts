import { randomBytes } from "node:crypto";
import { ApiError, assertEmail, clampText, json, normalizeEmail, readJson, requireUuid } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { audit, requireRole, requireWorkspace } from "../auth.mts";
import { emailMissingEnv, whatsappMissingEnv } from "../channels.mts";
import type { RouteInput } from "./types.mts";

function channelPublicView(row: any, origin: string) {
  const base = {
    id: row.id,
    channel_type: row.channel_type,
    name: row.name,
    connection_status: row.connection_status,
    credentials_reference: row.credentials_reference,
    config: row.config || {},
    webhook_key: row.channel_type === "website" ? row.webhook_key : undefined,
    conversation_count: Number(row.conversation_count || 0),
    created_at: row.created_at,
  };
  if (row.channel_type === "website") {
    return { ...base, public_url: `${origin}/chat/${row.webhook_key}` };
  }
  if (row.channel_type === "whatsapp") {
    return { ...base, webhook_url: `${origin}/api/webhooks/whatsapp` };
  }
  return { ...base, webhook_url: `${origin}/api/webhooks/email` };
}

async function listChannels(workspaceId: string, origin: string) {
  const rows = await query<any>(
    `SELECT ch.*, (SELECT COUNT(*)::int FROM conversations c WHERE c.channel_id = ch.id AND c.workspace_id = ch.workspace_id) AS conversation_count
       FROM channels ch WHERE ch.workspace_id = $1
      ORDER BY CASE ch.channel_type WHEN 'website' THEN 0 WHEN 'whatsapp' THEN 1 ELSE 2 END, ch.created_at ASC`,
    [workspaceId],
  );
  return rows.map((r) => channelPublicView(r, origin));
}

export async function handleIntegrationRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path, seg, origin } = input;

  if (method === "GET" && path === "/integrations") {
    const ctx = await requireWorkspace(req);
    const channels = await listChannels(ctx.workspace.id, origin);
    const whatsappMissing = whatsappMissingEnv();
    const emailMissing = emailMissingEnv();
    return json({
      channels,
      whatsapp: {
        configured: whatsappMissing.length === 0,
        missing_env: whatsappMissing,
        webhook_url: `${origin}/api/webhooks/whatsapp`,
        api_version: process.env.WHATSAPP_API_VERSION || "v21.0",
      },
      email: {
        configured: emailMissing.length === 0,
        missing_env: emailMissing,
        webhook_url: `${origin}/api/webhooks/email`,
        inbound_address: process.env.EMAIL_INBOUND_ADDRESS || "",
      },
      roles: { canManage: ctx.role === "owner" || ctx.role === "admin" },
    });
  }

  if (method === "POST" && path === "/integrations/channels") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const body = await readJson(req);
    const channelType = String(body.channel_type || "website");
    if (channelType !== "website") {
      throw new ApiError(400, "unsupported_channel", "Only live website chat channels can be created in-app. WhatsApp and email channels use the seeded workspace connectors.");
    }
    const name = clampText(body.name, 80, "Channel name", 2);
    const greeting = clampText(body.greeting, 400, "Greeting", 2);
    const webhookKey = `web-${randomBytes(12).toString("hex")}`;
    const row = await queryOne<any>(
      `INSERT INTO channels (workspace_id, channel_type, name, connection_status, config, webhook_key)
       VALUES ($1, 'website', $2, 'connected', $3::jsonb, $4)
       RETURNING *, 0 AS conversation_count`,
      [ctx.workspace.id, name, JSON.stringify({ greeting, widget_color: "#1E5B4F" }), webhookKey],
    );
    await audit(ctx.workspace.id, ctx.user.id, "channel.created", "channel", row.id, { channel_type: "website", name });
    return json({ channel: channelPublicView(row, origin) }, 201);
  }

  // PATCH /integrations/channels/:id
  if (method === "PATCH" && seg[0] === "integrations" && seg[1] === "channels" && seg[2] && seg.length === 3) {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const channelId = requireUuid(seg[2], "channel id");
    const body = await readJson(req);
    const existing = await queryOne<any>(`SELECT * FROM channels WHERE id = $1 AND workspace_id = $2`, [channelId, ctx.workspace.id]);
    if (!existing) throw new ApiError(404, "not_found", "Channel not found in this workspace.");

    let name = existing.name;
    if (typeof body.name === "string") name = clampText(body.name, 80, "Channel name", 2);
    const config: Record<string, any> = { ...(existing.config || {}) };
    let status = existing.connection_status;

    if (existing.channel_type === "website") {
      if (typeof body.greeting === "string") config.greeting = clampText(body.greeting, 400, "Greeting", 2);
      status = "connected";
    } else if (existing.channel_type === "whatsapp") {
      if (body.action === "use_demo") {
        status = "demo";
        delete config.phone_number_id;
      } else if (body.action === "verify_connect" || body.phone_number_id) {
        const missing = whatsappMissingEnv();
        if (missing.length > 0) {
          throw new ApiError(400, "env_missing", `Add these Netlify environment variables before connecting WhatsApp: ${missing.join(", ")}.`);
        }
        const phoneNumberId = String(body.phone_number_id || "").trim();
        if (!phoneNumberId) throw new ApiError(400, "invalid_input", "Enter the WhatsApp Phone number ID from Meta Business Manager.");
        if (phoneNumberId !== process.env.WHATSAPP_PHONE_NUMBER_ID) {
          throw new ApiError(400, "phone_number_mismatch", "The Phone number ID must match the WHATSAPP_PHONE_NUMBER_ID configured in Netlify.");
        }
        config.phone_number_id = phoneNumberId;
        status = "connected";
      }
    } else if (existing.channel_type === "email") {
      if (body.action === "use_demo") {
        status = "demo";
        delete config.inbound_address;
      } else if (body.action === "verify_connect" || body.inbound_address) {
        const missing = emailMissingEnv();
        if (missing.length > 0) {
          throw new ApiError(400, "env_missing", `Add these Netlify environment variables before connecting email: ${missing.join(", ")}.`);
        }
        const address = assertEmail(normalizeEmail(body.inbound_address));
        if (process.env.EMAIL_INBOUND_ADDRESS && normalizeEmail(process.env.EMAIL_INBOUND_ADDRESS) !== address) {
          throw new ApiError(400, "inbound_address_mismatch", "The inbound address must match EMAIL_INBOUND_ADDRESS configured in Netlify.");
        }
        config.inbound_address = address;
        status = "connected";
      }
    }

    const row = await queryOne<any>(
      `UPDATE channels SET name = $3, connection_status = $4, config = $5::jsonb WHERE id = $1 AND workspace_id = $2
       RETURNING *, (SELECT COUNT(*)::int FROM conversations c WHERE c.channel_id = channels.id AND c.workspace_id = channels.workspace_id) AS conversation_count`,
      [channelId, ctx.workspace.id, name, status, JSON.stringify(config)],
    );
    await audit(ctx.workspace.id, ctx.user.id, "channel.updated", "channel", channelId, { channel_type: existing.channel_type, connection_status: status });
    return json({ channel: channelPublicView(row, origin) });
  }

  return null;
}
