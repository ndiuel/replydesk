import { createHmac } from "node:crypto";
import { ApiError, safeEqual } from "./http.mts";
import { query, queryOne } from "./db.mts";
import { loadChannelCredentials } from "./channel-credentials.mts";
import { upsertConversationForInbound } from "./inbound.mts";
import { sendGmailReply } from "./gmail.mts";

export interface ChannelRow {
  id: string;
  workspace_id: string;
  channel_type: "whatsapp" | "email" | "website";
  name: string;
  connection_status: "demo" | "connected" | "disconnected";
  credentials_reference?: string | null;
  config: Record<string, any>;
  webhook_key?: string | null;
}

export interface DeliveryResult {
  delivery_mode: "live" | "simulated";
  provider_message_id?: string | null;
  note: string;
  metadata?: Record<string, unknown>;
}

/** Legacy environment-based connector helpers (kept for deployments that still use Netlify env credentials). */
export function whatsappMissingEnv(): string[] {
  const required = ["WHATSAPP_ACCESS_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"];
  return required.filter((k) => !process.env[k]);
}

export function emailMissingEnv(): string[] {
  const required = ["RESEND_API_KEY", "EMAIL_FROM", "EMAIL_WEBHOOK_SECRET"];
  return required.filter((k) => !process.env[k]);
}

function digitsOnly(phone: string): string {
  return (phone || "").replace(/\D/g, "");
}

/**
 * Deliver an agent reply through the channel adapter.
 * - website live chat: persisted as `live`; the public chat page polls and renders it.
 * - WhatsApp: connected channel credentials (encrypted per workspace) → Meta Graph API.
 * - Gmail / Google Workspace: connected mailbox credentials → Gmail SMTP, threaded in Gmail.
 * - legacy Resend: environment credentials (for self-hosted deployments that still configure them).
 * - demo connectors are honestly labelled `simulated` — no external message is sent.
 */
export async function deliverAgentMessage(input: {
  channel: ChannelRow;
  customer: { name: string; email?: string | null; phone?: string | null };
  conversation: { id: string; subject: string };
  content: string;
}): Promise<DeliveryResult> {
  const { channel, customer, conversation, content } = input;

  if (channel.connection_status !== "connected") {
    return { delivery_mode: "simulated", note: "Demo connector — no external message was sent." };
  }

  if (channel.channel_type === "website") {
    return { delivery_mode: "live", note: "Delivered to the live website chat thread." };
  }

  if (channel.channel_type === "whatsapp") {
    const creds = await loadChannelCredentials<{ access_token?: string; app_secret?: string }>(channel.workspace_id, channel.id);
    const token = creds?.access_token || process.env.WHATSAPP_ACCESS_TOKEN;
    const phoneNumberId = channel.config?.phone_number_id || process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId) {
      throw new ApiError(409, "whatsapp_not_connected", "WhatsApp needs to be reconnected before replies can be sent.");
    }
    if (!customer.phone) throw new ApiError(400, "missing_phone", "This customer has no phone number for WhatsApp delivery.");
    const version = process.env.WHATSAPP_API_VERSION || "v21.0";
    const res = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: digitsOnly(customer.phone),
        type: "text",
        text: { preview_url: false, body: content.slice(0, 4096) },
      }),
    });
    const payload: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("[replydesk] WhatsApp send failed", res.status, payload?.error?.code, payload?.error?.message);
      throw new ApiError(502, "whatsapp_send_failed", "WhatsApp rejected the message. Check the 24-hour messaging window and that the number is still connected.");
    }
    return {
      delivery_mode: "live",
      provider_message_id: payload?.messages?.[0]?.id ?? null,
      note: "Sent through WhatsApp Business Cloud API.",
      metadata: { provider: "whatsapp" },
    };
  }

  if (channel.channel_type === "email") {
    if (!customer.email) throw new ApiError(400, "missing_email", "This customer has no email address.");
    const subject = /^re:/i.test(conversation.subject) ? conversation.subject : `Re: ${conversation.subject}`;

    // Gmail / Google Workspace mailbox connected inside ReplyDesk (encrypted app password, IMAP + SMTP).
    if (channel.config?.provider === "gmail") {
      const lastInbound = await queryOne<any>(
        `SELECT metadata->>'rfc_message_id' AS rfc_message_id
           FROM messages
          WHERE conversation_id = $1 AND workspace_id = $2 AND sender_type = 'customer'
            AND metadata ? 'rfc_message_id'
          ORDER BY sent_at DESC, id DESC LIMIT 1`,
        [conversation.id, channel.workspace_id],
      );
      const sent = await sendGmailReply({
        workspaceId: channel.workspace_id,
        channelId: channel.id,
        to: customer.email,
        subject,
        text: content,
        inReplyTo: lastInbound?.rfc_message_id || null,
      });
      return {
        delivery_mode: "live",
        provider_message_id: sent.messageId,
        note: "Sent through Gmail SMTP and threaded in the connected Gmail mailbox.",
        metadata: { provider: "gmail", rfc_message_id: sent.messageId },
      };
    }

    // Legacy Resend adapter for deployments configured through environment variables.
    if (emailMissingEnv().length > 0) {
      throw new ApiError(409, "email_not_connected", "Email needs to be reconnected before replies can be sent.");
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [customer.email],
        subject,
        text: content,
      }),
    });
    const payload: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error("[replydesk] Email send failed", res.status, payload?.message || payload?.name);
      throw new ApiError(502, "email_send_failed", "The email provider rejected the message. Check the connected mailbox settings.");
    }
    return { delivery_mode: "live", provider_message_id: payload?.id ?? null, note: "Sent through the Resend email adapter.", metadata: { provider: "resend" } };
  }

  return { delivery_mode: "simulated", note: "No live adapter is available for this channel." };
}

// ---------------------------------------------------------------------------
// Inbound webhooks (terminate at Netlify Functions and persist to Netlify Database)
// ---------------------------------------------------------------------------

function normalizeSubject(subject: string): string {
  return (subject || "(no subject)").replace(/^(re|fw|fwd):\s*/i, "").trim().slice(0, 180) || "(no subject)";
}

/**
 * POST /api/webhooks/whatsapp — Meta WhatsApp Cloud API webhook.
 * Each connected workspace channel stores its own encrypted app secret and access token.
 * The signature is verified with the app secret belonging to the phone_number_id in the payload.
 */
export async function handleWhatsAppWebhook(req: Request, rawBody: string): Promise<Response> {
  let body: any;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const phoneIds = new Set<string>();
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const phoneId = change?.value?.metadata?.phone_number_id;
      if (phoneId) phoneIds.add(String(phoneId));
    }
  }
  if (phoneIds.size === 0) return Response.json({ received: true, processed: 0 });

  const channelByPhone = new Map<string, ChannelRow>();
  let appSecret: string | null = null;
  for (const phoneId of phoneIds) {
    const channel = await queryOne<ChannelRow>(
      `SELECT * FROM channels
        WHERE channel_type = 'whatsapp' AND connection_status = 'connected' AND config->>'phone_number_id' = $1
        LIMIT 1`,
      [phoneId],
    );
    if (!channel) continue;
    channelByPhone.set(phoneId, channel);
    if (!appSecret) {
      const creds = await loadChannelCredentials<{ app_secret?: string }>(channel.workspace_id, channel.id);
      appSecret = creds?.app_secret || process.env.WHATSAPP_APP_SECRET || null;
    }
  }
  // Unknown / disconnected numbers are acknowledged with 200 so Meta does not retry forever.
  if (channelByPhone.size === 0) return Response.json({ received: true, processed: 0 });
  if (!appSecret) return Response.json({ error: "WhatsApp webhook is not configured for this number." }, { status: 503 });

  const signature = req.headers.get("x-hub-signature-256") || "";
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  if (!safeEqual(signature, expected)) return Response.json({ error: "Invalid signature." }, { status: 401 });

  let processed = 0;
  for (const entry of body?.entry ?? []) {
    for (const change of entry?.changes ?? []) {
      const value = change?.value;
      const phoneNumberId = String(value?.metadata?.phone_number_id || "");
      const channel = channelByPhone.get(phoneNumberId);
      if (!channel) continue;
      const contactByWaId = new Map<string, string>();
      for (const contact of value?.contacts ?? []) contactByWaId.set(String(contact?.wa_id), contact?.profile?.name || "WhatsApp customer");
      for (const msg of value?.messages ?? []) {
        if (msg?.type !== "text" || !msg?.text?.body) continue;
        const from = String(msg.from || "");
        if (!from) continue;
        const name = contactByWaId.get(from) || "WhatsApp customer";
        let customer = await queryOne<any>(
          `SELECT id FROM customers WHERE workspace_id = $1 AND regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') = $2 LIMIT 1`,
          [channel.workspace_id, digitsOnly(from)],
        );
        if (!customer) {
          customer = await queryOne<any>(
            `INSERT INTO customers (workspace_id, name, phone, tags, metadata, created_at, updated_at)
             VALUES ($1, $2, $3, ARRAY['WhatsApp'], $4::jsonb, NOW(), NOW()) RETURNING id`,
            [channel.workspace_id, String(name).slice(0, 120), `+${digitsOnly(from)}`, JSON.stringify({ source: "whatsapp", wa_id: from })],
          );
        }
        const text = String(msg.text.body).slice(0, 4000);
        const sentAt = msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : null;
        await upsertConversationForInbound({
          workspaceId: channel.workspace_id,
          channelId: channel.id,
          customerId: customer.id,
          subject: text.length > 70 ? `${text.slice(0, 67)}…` : text,
          content: text,
          providerMessageId: msg.id ?? null,
          sentAt: sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt : null,
          extra: { channel: "whatsapp", wa_message_id: msg.id ?? null, from },
        });
        processed++;
      }
    }
  }
  return Response.json({ received: true, processed });
}

function extractEmailAddress(input: unknown): { email: string; name: string } {
  if (input && typeof input === "object") {
    const obj = input as any;
    return { email: String(obj.email || "").trim().toLowerCase(), name: String(obj.name || "").trim() };
  }
  const raw = String(input || "").trim();
  const match = raw.match(/<([^>]+)>/);
  const email = (match ? match[1] : raw).trim().toLowerCase();
  const name = match ? raw.replace(/<[^>]+>/, "").replace(/"/g, "").trim() : "";
  return { email, name };
}

/** POST /api/webhooks/email — signed JSON inbound email webhook (legacy Resend/forwarding adapter). */
export async function handleEmailWebhook(req: Request, rawBody: string): Promise<Response> {
  const secret = process.env.EMAIL_WEBHOOK_SECRET;
  if (!secret) return Response.json({ error: "Email webhook is not configured on this deployment." }, { status: 503 });
  const provided = req.headers.get("x-replydesk-secret") || "";
  if (!safeEqual(provided, secret)) return Response.json({ error: "Invalid webhook secret." }, { status: 401 });

  let body: any;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const sender = extractEmailAddress(body.from ?? body.sender);
  if (!sender.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sender.email)) return Response.json({ error: "Missing sender email." }, { status: 400 });
  const recipients = Array.isArray(body.to) ? body.to : [body.to];
  const recipientEmails = recipients.map((r: unknown) => extractEmailAddress(r).email).filter(Boolean);
  const fallbackAddress = (process.env.EMAIL_INBOUND_ADDRESS || "").toLowerCase();

  let channel: ChannelRow | null = null;
  for (const addr of recipientEmails) {
    channel = await queryOne<ChannelRow>(
      `SELECT * FROM channels
        WHERE channel_type = 'email' AND connection_status = 'connected' AND config->>'provider' IS DISTINCT FROM 'gmail' AND lower(config->>'inbound_address') = $1
        LIMIT 1`,
      [addr],
    );
    if (channel) break;
  }
  if (!channel && fallbackAddress && recipientEmails.includes(fallbackAddress)) {
    channel = await queryOne<ChannelRow>(
      `SELECT * FROM channels WHERE channel_type = 'email' AND connection_status = 'connected' AND config->>'provider' IS DISTINCT FROM 'gmail' AND lower(config->>'inbound_address') = $1 LIMIT 1`,
      [fallbackAddress],
    );
  }
  if (!channel) return Response.json({ received: true, processed: 0, note: "No connected mailbox matched this recipient." });

  let text = typeof body.text === "string" && body.text.trim() ? body.text : "";
  if (!text && typeof body.html === "string") {
    text = body.html
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  text = text.slice(0, 6000);
  if (!text) return Response.json({ error: "Email body is empty." }, { status: 400 });

  let customer = await queryOne<any>(`SELECT id FROM customers WHERE workspace_id = $1 AND lower(email) = $2 LIMIT 1`, [channel.workspace_id, sender.email]);
  if (!customer) {
    customer = await queryOne<any>(
      `INSERT INTO customers (workspace_id, name, email, tags, metadata, created_at, updated_at)
       VALUES ($1, $2, $3, ARRAY['Email'], $4::jsonb, NOW(), NOW()) RETURNING id`,
      [channel.workspace_id, (sender.name || sender.email.split("@")[0]).slice(0, 120), sender.email, JSON.stringify({ source: "email" })],
    );
  }

  const subject = normalizeSubject(String(body.subject || "Email enquiry"));
  await upsertConversationForInbound({
    workspaceId: channel.workspace_id,
    channelId: channel.id,
    customerId: customer.id,
    subject,
    content: text,
    providerMessageId: body.message_id ? String(body.message_id) : null,
    extra: { channel: "email", from: sender.email },
  });
  return Response.json({ received: true, processed: 1 });
}
