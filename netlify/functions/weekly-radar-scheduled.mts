import type { Config } from "@netlify/functions";
import { query } from "../lib/db.mts";
import { buildBaselineRadar, countUnresolvedHighPriority, RANGE_LABEL, type ConversationLite } from "../lib/baseline.mts";
import { loadRadarConversations, rangeBounds } from "../lib/radar.mts";

/**
 * Netlify Scheduled Function — runs every Monday at 05:00 UTC on the published deploy.
 * 1. Cleans up expired sessions and lapsed invitations.
 * 2. Captures a weekly baseline Pain Radar digest snapshot in audit_logs for every workspace,
 *    so there is a durable week-by-week record even before/without AI analysis.
 * It never sends customer messages and never spends AI credits.
 */
export default async (): Promise<void> => {
  const started = Date.now();

  const cleanedSessions = await query<{ user_id: string }>(`DELETE FROM sessions WHERE expires_at < NOW() RETURNING user_id`);
  const expiredInvites = await query<{ id: string }>(`DELETE FROM invitations WHERE accepted_at IS NULL AND expires_at < NOW() - INTERVAL '7 days' RETURNING id`);

  const workspaces = await query<{ id: string; name: string }>(`SELECT id, name FROM workspaces ORDER BY created_at ASC`);
  const bounds = rangeBounds("30d");
  let digests = 0;

  for (const ws of workspaces) {
    try {
      const [current, previous] = await Promise.all([
        loadRadarConversations(ws.id, bounds.currentStart, bounds.currentEnd),
        bounds.previousStart ? loadRadarConversations(ws.id, bounds.previousStart, bounds.previousEnd) : Promise.resolve([] as ConversationLite[]),
      ]);
      if (current.length === 0) continue;
      const radar = buildBaselineRadar(current, previous, "30d");
      const digest = {
        week: new Date().toISOString().slice(0, 10),
        period: RANGE_LABEL["30d"],
        conversations: current.length,
        unresolvedHighPriority: countUnresolvedHighPriority(current),
        topIssues: radar.painPoints.slice(0, 3).map((p) => ({ key: p.key, title: p.title, count: p.occurrenceCount, trend: p.trend })),
        requestedItems: radar.requestedItems.slice(0, 3),
      };
      await query(
        `INSERT INTO audit_logs (workspace_id, user_id, action, entity_type, entity_id, metadata, created_at)
         VALUES ($1, NULL, 'radar.weekly_digest', 'workspace', $2, $3::jsonb, NOW())`,
        [ws.id, ws.id, JSON.stringify(digest)],
      );
      digests++;
    } catch (err) {
      console.error("[replydesk] weekly digest failed for workspace", ws.id, err);
    }
  }

  console.log(`[replydesk] weekly scheduled task finished in ${Date.now() - started}ms`, {
    sessionsCleaned: cleanedSessions.length,
    invitationsCleaned: expiredInvites.length,
    digests,
  });
};

export const config: Config = {
  schedule: "0 5 * * 1",
};
