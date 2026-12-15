import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { ApiError } from "./http.mts";
import { query, queryOne } from "./db.mts";
import { loadChannelCredentials } from "./channel-credentials.mts";
import { upsertConversationForInbound } from "./inbound.mts";

export interface GmailCredentials {
  email: string;
  app_password: string;
}

const GMAIL_IMAP = { host: "imap.gmail.com", port: 993, secure: true };
const GMAIL_SMTP = { host: "smtp.gmail.com", port: 465, secure: true };

function gmailImapClient(email: string, appPassword: string): ImapFlow {
  return new ImapFlow({
    ...GMAIL_IMAP,
    auth: { user: email, pass: appPassword },
    logger: false,
    greetingTimeout: 12_000,
    socketTimeout: 25_000,
    tls: { rejectUnauthorized: true },
  } as any);
}

function stripHtml(html: string): string {
  return String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function gmailErrorMessage(err: unknown, stage: "verify" | "sync" | "send"): string {
  const e = err as any;
  const raw = `${e?.name || ""} ${e?.code || ""} ${e?.responseText || ""} ${e?.message || String(err)}`;
  if (e?.authenticationFailed || /auth|login|credentials|invalid user|invalid credentials|password|535|EAUTH/i.test(raw)) {
    if (stage === "send") return "Gmail rejected the saved app password while sending. Reconnect Gmail with a fresh App Password.";
    return "Gmail rejected this email or App Password. Check that 2-Step Verification is on and that you pasted a Google App Password (not your normal password).";
  }
  if (/timeout|ETIMEDOUT|ECONN|ENOTFOUND|EAI_AGAIN|socket/i.test(raw)) {
    return "Could not reach Gmail right now. Check the connection and try again in a moment.";
  }
  return "Gmail could not complete the request. Please try again or reconnect the mailbox.";
}

/** Verify a Gmail address + Google App Password by opening the INBOX over IMAP. */
export async function verifyGmailAppPassword(email: string, appPassword: string): Promise<void> {
  const client = gmailImapClient(email, appPassword);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    lock.release();
    await client.logout();
  } catch (err) {
    try {
      (client as any).close?.();
    } catch {
      /* ignore */
    }
    console.error("[replydesk] Gmail verify failed:", err instanceof Error ? err.message : String(err));
    throw new ApiError(400, "gmail_auth_failed", gmailErrorMessage(err, "verify"));
  }
}

/** Send an agent reply through Gmail SMTP so it lands in the same Gmail thread. */
export async function sendGmailReply(input: {
  workspaceId: string;
  channelId: string;
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string | null;
  references?: string | null;
}): Promise<{ messageId: string | null }> {
  const creds = await loadChannelCredentials<GmailCredentials>(input.workspaceId, input.channelId);
  if (!creds?.email || !creds?.app_password) throw new ApiError(409, "gmail_not_connected", "Connect Gmail before sending replies.");

  const transporter = nodemailer.createTransport({
    ...GMAIL_SMTP,
    auth: { user: creds.email, pass: creds.app_password },
    connectionTimeout: 15_000,
    greetingTimeout: 12_000,
    socketTimeout: 25_000,
  } as any);

  try {
    const info = await transporter.sendMail({
      from: creds.email,
      to: input.to,
      subject: input.subject,
      text: input.text,
      inReplyTo: input.inReplyTo || undefined,
      references: input.references || input.inReplyTo || undefined,
    });
    return { messageId: info.messageId || null };
  } catch (err) {
    console.error("[replydesk] Gmail send failed:", err instanceof Error ? err.message : String(err));
    throw new ApiError(502, "gmail_send_failed", gmailErrorMessage(err, "send"));
  }
}

/**
 * Pull the most recent messages from a connected Gmail inbox over IMAP and store new ones in Netlify Database.
 * Deduplication uses the RFC Message-ID stored in messages.metadata, so running it repeatedly is safe.
 * The initial connection imports the last `limit` inbox messages; the scheduled function then polls every few minutes.
 */
export async function syncGmailChannel(workspaceId: string, channelId: string, options: { limit?: number } = {}): Promise<{ processed: number; skipped: number; scanned: number }> {
  const channel = await queryOne<any>(`SELECT * FROM channels WHERE id = $1 AND workspace_id = $2 AND channel_type = 'email'`, [channelId, workspaceId]);
  if (!channel) throw new ApiError(404, "not_found", "Email channel not found in this workspace.");
  if (channel.connection_status !== "connected" || channel.config?.provider !== "gmail") {
    throw new ApiError(409, "gmail_not_connected", "Connect Gmail before syncing this channel.");
  }
  const creds = await loadChannelCredentials<GmailCredentials>(workspaceId, channelId);
  if (!creds?.email || !creds?.app_password) throw new ApiError(409, "gmail_not_connected", "Connect Gmail before syncing this channel.");

  const limit = Math.max(5, Math.min(60, options.limit ?? 30));
  const client = gmailImapClient(creds.email, creds.app_password);
  let processed = 0;
  let skipped = 0;
  let scanned = 0;

  async function writeSyncState(state: { last_sync_at?: string; last_sync_error?: string | null; gmail_email?: string; last_sync_counts?: Record<string, number> }) {
    await query(`UPDATE channels SET config = config || $3::jsonb WHERE id = $1 AND workspace_id = $2`, [channelId, workspaceId, JSON.stringify(state)]);
  }

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      const exists = Number((client as any).mailbox?.exists || 0);
      if (exists > 0) {
        const start = Math.max(1, exists - limit + 1);
        for await (const message of client.fetch(`${start}:*`, { source: true, uid: true, internalDate: true })) {
          scanned++;
          if (!message.source) {
            skipped++;
            continue;
          }
          let parsed;
          try {
            parsed = await simpleParser(message.source as Buffer);
          } catch {
            skipped++;
            continue;
          }
          const fromEntry = Array.isArray(parsed.from?.value) ? parsed.from.value[0] : null;
          const fromEmail = String(fromEntry?.address || "").trim().toLowerCase();
          if (!fromEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
            skipped++;
            continue;
          }
          // Never import mail sent by the connected mailbox itself (outbound replies included).
          if (fromEmail === creds.email.toLowerCase()) {
            skipped++;
            continue;
          }
          const autoSubmitted = parsed.headers?.get?.("auto-submitted");
          if (autoSubmitted && String(autoSubmitted).toLowerCase() !== "no") {
            skipped++;
            continue;
          }

          const rfcMessageId = String(parsed.messageId || `imap-${message.uid}@${creds.email}`).slice(0, 300);
          const duplicate = await queryOne(
            `SELECT 1 FROM messages WHERE workspace_id = $1 AND metadata->>'rfc_message_id' = $2 LIMIT 1`,
            [workspaceId, rfcMessageId],
          );
          if (duplicate) {
            skipped++;
            continue;
          }

          let text = String(parsed.text || "").trim();
          if (!text && parsed.html) text = stripHtml(String(parsed.html));
          text = text.slice(0, 6000) || "(empty email)";
          const subject = String(parsed.subject || "(no subject)").replace(/\s+/g, " ").trim().slice(0, 180) || "(no subject)";
          const fromName = String(fromEntry?.name || fromEmail.split("@")[0]).trim().slice(0, 120) || fromEmail;

          let customer = await queryOne<any>(`SELECT id FROM customers WHERE workspace_id = $1 AND lower(email) = $2 LIMIT 1`, [workspaceId, fromEmail]);
          if (!customer) {
            customer = await queryOne<any>(
              `INSERT INTO customers (workspace_id, name, email, tags, metadata, created_at, updated_at)
               VALUES ($1, $2, $3, ARRAY['Email'], $4::jsonb, NOW(), NOW()) RETURNING id`,
              [workspaceId, fromName, fromEmail, JSON.stringify({ source: "gmail", email: fromEmail })],
            );
          }

          const sentAt = parsed.date && !Number.isNaN(new Date(parsed.date).getTime()) ? new Date(parsed.date) : message.internalDate ? new Date(message.internalDate) : new Date();
          await upsertConversationForInbound({
            workspaceId,
            channelId,
            customerId: customer.id,
            subject,
            content: text,
            providerMessageId: rfcMessageId,
            sentAt,
            extra: { channel: "gmail", rfc_message_id: rfcMessageId, gmail_uid: message.uid, from: fromEmail },
          });
          processed++;
        }
      }
    } finally {
      lock.release();
    }
    await client.logout();
    await writeSyncState({ last_sync_at: new Date().toISOString(), last_sync_error: null, gmail_email: creds.email, last_sync_counts: { processed, skipped, scanned } });
    return { processed, skipped, scanned };
  } catch (err) {
    try {
      (client as any).close?.();
    } catch {
      /* ignore */
    }
    const friendly = gmailErrorMessage(err, "sync");
    console.error("[replydesk] Gmail sync failed:", err instanceof Error ? err.message : String(err));
    try {
      await writeSyncState({ last_sync_error: friendly, last_sync_at: channel.config?.last_sync_at || undefined });
    } catch {
      /* ignore state write errors */
    }
    throw new ApiError(502, "gmail_sync_failed", friendly);
  }
}

/** Scheduled helper: sync every connected Gmail channel, limited per run to stay inside the scheduled-function budget. */
export async function syncAllGmailChannels(maxChannels = 6): Promise<{ channels: number; processed: number; failed: number }> {
  const channels = await query<any>(
    `SELECT id, workspace_id FROM channels
      WHERE channel_type = 'email' AND connection_status = 'connected' AND config->>'provider' = 'gmail'
      ORDER BY COALESCE((config->>'last_sync_at')::timestamptz, 'epoch'::timestamptz) ASC
      LIMIT $1`,
    [maxChannels],
  );
  let processed = 0;
  let failed = 0;
  for (const ch of channels) {
    try {
      const res = await syncGmailChannel(ch.workspace_id, ch.id, { limit: 30 });
      processed += res.processed;
    } catch (err) {
      failed++;
      console.error("[replydesk] scheduled Gmail sync failed for channel", ch.id, err instanceof Error ? err.message : String(err));
    }
  }
  return { channels: channels.length, processed, failed };
}
