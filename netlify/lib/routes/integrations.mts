import { randomBytes } from "node:crypto";
import { ApiError, assertEmail, clampText, json, normalizeEmail, readJson, requireUuid } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { audit, requireRole, requireWorkspace } from "../auth.mts";
import { connectorVaultReady, deleteChannelCredentials, saveChannelCredentials } from "../channel-credentials.mts";
import { verifyGmailAppPassword } from "../gmail.mts";
import type { RouteInput } from "./types.mts";

function sanitizedConfig(row: any): Record<string, any> {
  const config: Record<string, any> = { ...(row.config || {}) };
  // The webhook verification token is shared only with workspace admins through the dedicated field.
  delete config.webhook_verify_token;
  return config;
}

function channelPublicView(row: any, origin: string, canManage: boolean) {
  const base = {
    id: row.id,
    channel_type: row.channel_type,
    name: row.name,
    connection_status: row.connection_status,
    credentials_reference: row.credentials_reference,
    config: sanitizedConfig(row),
    webhook_key: row.channel_type === "website" ? row.webhook_key : undefined,
    conversation_count: Number(row.conversation_count || 0),
    created_at: row.created_at,
  };
  if (row.channel_type === "website") {
    return { ...base, public_url: `${origin}/chat/${row.webhook_key}` };
  }
  if (row.channel_type === "whatsapp") {
    return {
      ...base,
      webhook_url: `${origin}/api/webhooks/whatsapp`,
      // Shown to Owners/Admins so they can paste it into the Meta app's webhook configuration.
      verify_token: canManage ? row.config?.webhook_verify_token || undefined : undefined,
    };
  }
  return { ...base, webhook_url: `${origin}/api/webhooks/email` };
}

async function ensureWhatsAppVerifyToken(row: any): Promise<any> {
  if (row.channel_type !== "whatsapp") return row;
  if (row.config?.webhook_verify_token) return row;
  const token = randomBytes(18).toString("hex");
  await query(`UPDATE channels SET config = config || $3::jsonb WHERE id = $1 AND workspace_id = $2`, [row.id, row.workspace_id, JSON.stringify({ webhook_verify_token: token })]);
  row.config = { ...(row.config || {}), webhook_verify_token: token };
  return row;
}

async function listChannels(workspaceId: string, origin: string, canManage: boolean) {
  const rows = await query<any>(
    `SELECT ch.*, (SELECT COUNT(*)::int FROM conversations c WHERE c.channel_id = ch.id AND c.workspace_id = ch.workspace_id) AS conversation_count
       FROM channels ch WHERE ch.workspace_id = $1
      ORDER BY CASE ch.channel_type WHEN 'website' THEN 0 WHEN 'whatsapp' THEN 1 ELSE 2 END, ch.created_at ASC`,
    [workspaceId],
  );
  if (canManage) {
    for (const row of rows) await ensureWhatsAppVerifyToken(row);
  }
  return rows.map((r) => channelPublicView(r, origin, canManage));
}

async function reloadChannel(channelId: string, workspaceId: string, origin: string, canManage: boolean) {
  let row = await queryOne<any>(
    `SELECT ch.*, (SELECT COUNT(*)::int FROM conversations c WHERE c.channel_id = ch.id AND c.workspace_id = ch.workspace_id) AS conversation_count
       FROM channels ch WHERE ch.id = $1 AND ch.workspace_id = $2`,
    [channelId, workspaceId],
  );
  if (row && canManage) row = await ensureWhatsAppVerifyToken(row);
  return channelPublicView(row, origin, canManage);
}

const cleanString = (value: unknown, max = 4096) => String(value ?? "").trim().slice(0, max);

export async function handleIntegrationRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path, seg, origin } = input;

  if (method === "GET" && path === "/integrations") {
    const ctx = await requireWorkspace(req);
    const canManage = ctx.role === "owner" || ctx.role === "admin";
    const channels = await listChannels(ctx.workspace.id, origin, canManage);
    return json({
      channels,
      roles: { canManage },
      connectorVaultReady: connectorVaultReady(),
      whatsapp: {
        available: connectorVaultReady(),
        webhook_url: `${origin}/api/webhooks/whatsapp`,
      },
      gmail: {
        available: connectorVaultReady(),
        sync: "Gmail IMAP + SMTP with a Google App Password, stored encrypted per workspace",
      },
    });
  }

  if (method === "POST" && path === "/integrations/channels") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const body = await readJson(req);
    const channelType = String(body.channel_type || "website");
    if (channelType !== "website") {
      throw new ApiError(400, "unsupported_channel", "New website live chat channels can be created here. Connect WhatsApp or Gmail from their existing connector cards.");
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
    return json({ channel: channelPublicView(row, origin, true) }, 201);
  }

  // PATCH /integrations/channels/:id — settings and self-serve connections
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
        await deleteChannelCredentials(ctx.workspace.id, channelId);
        status = "demo";
        name = existing.name;
        delete config.phone_number_id;
        delete config.display_phone_number;
        delete config.verified_name;
        delete config.connected_at;
        config.demo_connector = true;
      } else if (body.action === "verify_connect" || body.phone_number_id) {
        if (!connectorVaultReady()) {
          throw new ApiError(503, "connector_vault_unavailable", "Secure connector storage is not enabled on this deployment yet.");
        }
        const phoneNumberId = cleanString(body.phone_number_id, 60);
        const accessToken = cleanString(body.access_token, 1024);
        const appSecret = cleanString(body.app_secret, 256);
        if (!/^[A-Za-z0-9_-]{5,60}$/.test(phoneNumberId)) throw new ApiError(400, "invalid_input", "Enter the WhatsApp Phone number ID from Meta (numbers and letters only).");
        if (accessToken.length < 20) throw new ApiError(400, "invalid_input", "Paste the full permanent access token from Meta.");
        if (appSecret.length < 8) throw new ApiError(400, "invalid_input", "Paste the App Secret from your Meta app.");

        // Prevent two workspaces from claiming the same WhatsApp number.
        const claimed = await queryOne(
          `SELECT id FROM channels WHERE channel_type = 'whatsapp' AND connection_status = 'connected' AND config->>'phone_number_id' = $1 AND id <> $2 LIMIT 1`,
          [phoneNumberId, channelId],
        );
        if (claimed) throw new ApiError(409, "number_already_connected", "This WhatsApp number is already connected to another workspace.");

        const version = process.env.WHATSAPP_API_VERSION || "v21.0";
        let metaRes: Response;
        try {
          metaRes = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
        } catch {
          throw new ApiError(502, "whatsapp_verification_failed", "Could not reach Meta to verify the number. Check the connection and try again.");
        }
        const meta: any = await metaRes.json().catch(() => ({}));
        if (!metaRes.ok) {
          console.error("[replydesk] WhatsApp verify failed", metaRes.status, meta?.error?.code, meta?.error?.message);
          throw new ApiError(400, "whatsapp_verification_failed", "Meta rejected these credentials. Check that the Phone number ID and permanent access token belong to the same WhatsApp app and the token has whatsapp_business_messaging permission.");
        }

        await saveChannelCredentials(ctx.workspace.id, channelId, "whatsapp", { access_token: accessToken, app_secret: appSecret });
        const display = cleanString(meta.display_phone_number, 40);
        const verifiedName = cleanString(meta.verified_name, 80);
        name = verifiedName && display ? `${verifiedName} · ${display}` : display || verifiedName || existing.name;
        config.phone_number_id = phoneNumberId;
        config.display_phone_number = display;
        config.verified_name = verifiedName;
        config.connected_at = new Date().toISOString();
        config.demo_connector = false;
        status = "connected";
      } else {
        // Rename only
      }
    } else if (existing.channel_type === "email") {
      if (body.action === "use_demo") {
        await deleteChannelCredentials(ctx.workspace.id, channelId);
        status = "demo";
        delete config.provider;
        delete config.gmail_email;
        delete config.inbound_address;
        delete config.last_sync_at;
        delete config.last_sync_error;
        delete config.connected_at;
        config.demo_connector = true;
      } else if (body.action === "connect_gmail" || body.email) {
        if (!connectorVaultReady()) {
          throw new ApiError(503, "connector_vault_unavailable", "Secure connector storage is not enabled on this deployment yet.");
        }
        const email = assertEmail(normalizeEmail(body.email));
        const appPassword = String(body.app_password || "").replace(/\s+/g, "");
        if (appPassword.length < 8) throw new ApiError(400, "invalid_input", "Enter the 16-character Google App Password (not your normal Gmail password).");
        await verifyGmailAppPassword(email, appPassword);
        await saveChannelCredentials(ctx.workspace.id, channelId, "gmail", { email, app_password: appPassword });
        name = email;
        config.provider = "gmail";
        config.gmail_email = email;
        config.inbound_address = email;
        config.connected_at = new Date().toISOString();
        config.last_sync_at = null;
        config.last_sync_error = null;
        config.demo_connector = false;
        status = "connected";
      }
    }

    await query(
      `UPDATE channels SET name = $3, connection_status = $4, config = $5::jsonb WHERE id = $1 AND workspace_id = $2`,
      [channelId, ctx.workspace.id, name, status, JSON.stringify(config)],
    );
    await audit(ctx.workspace.id, ctx.user.id, "channel.updated", "channel", channelId, { channel_type: existing.channel_type, connection_status: status });
    const view = await reloadChannel(channelId, ctx.workspace.id, origin, true);
    return json({ channel: view });
  }

  return null;
}
