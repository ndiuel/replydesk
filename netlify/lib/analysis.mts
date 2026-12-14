import { ApiError } from "./http.mts";
import { query, queryOne } from "./db.mts";
import { analyzeConversation, type ThreadMessage } from "./ai.mts";
import type { Urgency } from "./baseline.mts";

const PRIORITY_BY_URGENCY: Record<Urgency, "low" | "medium" | "high" | "urgent"> = {
  low: "low",
  medium: "medium",
  high: "high",
  urgent: "urgent",
};

export async function loadThread(workspaceId: string, conversationId: string): Promise<{ conversation: any; messages: ThreadMessage[] }> {
  const conversation = await queryOne<any>(
    `SELECT c.id, c.subject, c.channel_id, cu.name AS customer_name, ch.channel_type
       FROM conversations c
       JOIN customers cu ON cu.id = c.customer_id AND cu.workspace_id = c.workspace_id
       JOIN channels ch ON ch.id = c.channel_id AND ch.workspace_id = c.workspace_id
      WHERE c.id = $1 AND c.workspace_id = $2`,
    [conversationId, workspaceId],
  );
  if (!conversation) throw new ApiError(404, "not_found", "Conversation not found.");
  const messages = await query<ThreadMessage>(
    `SELECT sender_type, content, sent_at FROM messages WHERE conversation_id = $1 AND workspace_id = $2 ORDER BY sent_at ASC, id ASC`,
    [conversationId, workspaceId],
  );
  return { conversation, messages };
}

/** Run AI analysis for one conversation, validate the structured result and persist it. */
export async function analyzeAndSaveConversation(workspaceId: string, workspaceName: string, conversationId: string) {
  const { conversation, messages } = await loadThread(workspaceId, conversationId);
  if (messages.length === 0) throw new ApiError(400, "empty_conversation", "This conversation has no messages to analyse yet.");

  const { analysis, model } = await analyzeConversation({
    workspaceId,
    workspaceName,
    customerName: conversation.customer_name,
    channelType: conversation.channel_type,
    subject: conversation.subject,
    messages,
  });

  const row = await queryOne<any>(
    `INSERT INTO conversation_insights
       (workspace_id, conversation_id, category, intent, sentiment, urgency, summary, suggested_reply, pain_key, pain_label, extracted_info, tags, analyzed_by, model, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12::text[], 'ai', $13, NOW(), NOW())
     ON CONFLICT (conversation_id) DO UPDATE SET
       category = EXCLUDED.category, intent = EXCLUDED.intent, sentiment = EXCLUDED.sentiment, urgency = EXCLUDED.urgency,
       summary = EXCLUDED.summary, suggested_reply = EXCLUDED.suggested_reply, pain_key = EXCLUDED.pain_key,
       pain_label = EXCLUDED.pain_label, extracted_info = EXCLUDED.extracted_info, tags = EXCLUDED.tags,
       analyzed_by = 'ai', model = EXCLUDED.model, updated_at = NOW()
     RETURNING *`,
    [
      workspaceId,
      conversationId,
      analysis.category,
      analysis.intent,
      analysis.sentiment,
      analysis.urgency,
      analysis.summary,
      analysis.suggested_reply,
      analysis.pain_key,
      analysis.pain_label,
      JSON.stringify(analysis.extracted_info),
      analysis.tags,
      model,
    ],
  );

  await query(`UPDATE conversations SET priority = $3 WHERE id = $1 AND workspace_id = $2`, [conversationId, workspaceId, PRIORITY_BY_URGENCY[analysis.urgency]]);

  return { insight: row, model };
}
