import { ApiError, readJson, requireUuid } from "./http.mts";
import { queryOne } from "./db.mts";
import { requireRole, requireUser, requireWorkspace } from "./auth.mts";
import { syncGmailChannel } from "./gmail.mts";

/** Background job: import/sync a connected Gmail mailbox for one workspace channel. */
export async function runEmailSyncJob(req: Request): Promise<void> {
  try {
    const user = await requireUser(req);
    const ctx = await requireWorkspace(req, user);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const body = await readJson(req);
    const channelId = requireUuid(body.channelId, "channel id");
    const channel = await queryOne<any>(`SELECT id, config FROM channels WHERE id = $1 AND workspace_id = $2 AND channel_type = 'email'`, [channelId, ctx.workspace.id]);
    if (!channel) throw new ApiError(404, "not_found", "Email channel not found.");
    if (channel.config?.provider !== "gmail") throw new ApiError(409, "gmail_not_connected", "This channel is not connected to Gmail.");
    const result = await syncGmailChannel(ctx.workspace.id, channelId, { limit: 30 });
    console.log(`[replydesk] Gmail sync finished for channel ${channelId}: scanned ${result.scanned}, imported ${result.processed}, skipped ${result.skipped}`);
  } catch (err) {
    console.error("[replydesk] email sync job failed:", err instanceof ApiError ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err));
  }
}
