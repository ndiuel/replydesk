import { query, queryOne } from "./db.mts";

/**
 * Normalize an inbound customer message from any channel adapter into a conversation + message.
 * Finds the customer's most recent open/pending conversation on the channel, or creates a new one.
 */
export async function upsertConversationForInbound(input: {
  workspaceId: string;
  channelId: string;
  customerId: string;
  subject: string;
  content: string;
  providerMessageId?: string | null;
  sentAt?: Date | null;
  extra?: Record<string, unknown>;
}): Promise<{ conversationId: string; created: boolean }> {
  const sentAt = input.sentAt ? input.sentAt.toISOString() : null;
  const existing = await queryOne<any>(
    `SELECT id, subject FROM conversations
      WHERE workspace_id = $1 AND customer_id = $2 AND channel_id = $3 AND status IN ('open', 'pending')
      ORDER BY last_message_at DESC LIMIT 1`,
    [input.workspaceId, input.customerId, input.channelId],
  );
  let conversationId: string;
  let created = false;
  if (existing) {
    conversationId = existing.id;
    await query(
      `UPDATE conversations
          SET unread_count = unread_count + 1,
              last_message_at = GREATEST(last_message_at, COALESCE($3::timestamptz, NOW())),
              updated_at = NOW(), is_demo_data = FALSE
        WHERE id = $1 AND workspace_id = $2`,
      [conversationId, input.workspaceId, sentAt],
    );
  } else {
    created = true;
    const row = await queryOne<any>(
      `INSERT INTO conversations (workspace_id, customer_id, channel_id, status, priority, subject, unread_count, is_demo_data, created_at, updated_at, last_message_at)
       VALUES ($1, $2, $3, 'open', 'medium', $4, 1, FALSE, COALESCE($5::timestamptz, NOW()), NOW(), COALESCE($5::timestamptz, NOW())) RETURNING id`,
      [input.workspaceId, input.customerId, input.channelId, input.subject, sentAt],
    );
    conversationId = row.id;
  }
  await query(
    `INSERT INTO messages (conversation_id, workspace_id, sender_type, content, message_type, delivery_mode, sent_at, metadata)
     VALUES ($1, $2, 'customer', $3, 'text', 'inbound', COALESCE($4::timestamptz, NOW()), $5::jsonb)`,
    [
      conversationId,
      input.workspaceId,
      input.content.slice(0, 6000),
      sentAt,
      JSON.stringify({ provider_message_id: input.providerMessageId ?? null, ...(input.extra ?? {}) }),
    ],
  );
  return { conversationId, created };
}
