import { ApiError, readJson } from "./http.mts";
import { query, queryOne } from "./db.mts";
import { requireRole, requireUser, requireWorkspace } from "./auth.mts";
import { analyzeAndSaveConversation } from "./analysis.mts";
import { refreshRadar } from "./radar.mts";
import { parseRange, type RangeKey } from "./baseline.mts";

const CONCURRENCY = 3;

async function updateJob(jobId: string, fields: { status?: string; total?: number; processed?: number; failed?: number; stage?: string; message?: string; error?: string | null; finished?: boolean }) {
  const sets: string[] = ["updated_at = NOW()"];
  const params: unknown[] = [jobId];
  const add = (col: string, val: unknown) => {
    params.push(val);
    sets.push(`${col} = $${params.length}`);
  };
  if (fields.status !== undefined) add("status", fields.status);
  if (fields.total !== undefined) add("total", fields.total);
  if (fields.processed !== undefined) add("processed", fields.processed);
  if (fields.failed !== undefined) add("failed", fields.failed);
  if (fields.stage !== undefined) add("stage", fields.stage);
  if (fields.message !== undefined) add("message", fields.message);
  if (fields.error !== undefined) add("error", fields.error);
  if (fields.finished) sets.push("finished_at = NOW()");
  await query(`UPDATE scan_jobs SET ${sets.join(", ")} WHERE id = $1`, params);
}

/**
 * Background job: analyse conversations that need AI, then refresh Pain Radar for the requested ranges.
 * Runs inside a Netlify Background Function (up to 15 minutes) so the browser is not blocked.
 */
export async function runScanJob(req: Request): Promise<void> {
  let jobId: string | null = null;
  try {
    const user = await requireUser(req);
    const ctx = await requireWorkspace(req, user);
    requireRole(ctx, ["owner", "admin", "agent"]);
    const body = await readJson(req);
    const requestedRanges: RangeKey[] = Array.isArray(body.ranges) ? (body.ranges.map((r: unknown) => parseRange(r)) as RangeKey[]) : ["30d", "7d"];
    const ranges = Array.from(new Set(requestedRanges)).slice(0, 4);

    const job = await queryOne<any>(
      `INSERT INTO scan_jobs (workspace_id, requested_by, status, stage, message, total) VALUES ($1, $2, 'queued', 'queued', 'Preparing AI scan…', 0) RETURNING id`,
      [ctx.workspace.id, ctx.user.id],
    );
    jobId = job.id;

    const pending = await query<any>(
      `SELECT c.id FROM conversations c
         LEFT JOIN conversation_insights i ON i.conversation_id = c.id AND i.workspace_id = c.workspace_id
        WHERE c.workspace_id = $1
          AND (i.id IS NULL OR i.analyzed_by <> 'ai' OR i.updated_at < c.updated_at)
        ORDER BY c.created_at DESC
        LIMIT 60`,
      [ctx.workspace.id],
    );

    const hasConversations = Boolean(await queryOne(`SELECT 1 FROM conversations WHERE workspace_id = $1 LIMIT 1`, [ctx.workspace.id]));
    const activeRanges = hasConversations ? ranges : [];
    const total = pending.length + activeRanges.length;
    let processed = 0;
    let failed = 0;
    let lastError: string | null = null;

    if (total === 0) {
      await updateJob(jobId, { status: "completed", stage: "done", total: 0, processed: 0, failed: 0, message: "No conversations to analyse yet. New conversations will appear here as they arrive.", finished: true });
      return;
    }

    await updateJob(jobId, { status: "running", total, stage: "analyzing", message: pending.length ? `Analysing ${pending.length} conversation${pending.length === 1 ? "" : "s"} with AI…` : "Refreshing Pain Radar…" });

    for (let i = 0; i < pending.length; i += CONCURRENCY) {
      const batch = pending.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(batch.map((row) => analyzeAndSaveConversation(ctx.workspace.id, ctx.workspace.name, row.id)));
      for (const r of results) {
        if (r.status === "fulfilled") processed++;
        else {
          failed++;
          lastError = r.reason instanceof Error ? r.reason.message : String(r.reason);
        }
      }
      await updateJob(jobId, {
        processed,
        failed,
        stage: "analyzing",
        message: `Analysed ${Math.min(processed, pending.length)} of ${pending.length} conversation${pending.length === 1 ? "" : "s"}${failed ? ` · ${failed} failed` : ""}`,
      });
    }

    if (pending.length > 0 && processed === 0 && failed > 0) {
      await updateJob(jobId, {
        status: "failed",
        failed,
        stage: "analyzing",
        message: "AI analysis failed for every conversation.",
        error: lastError || "AI Gateway request failed",
        finished: true,
      });
      return;
    }

    await updateJob(jobId, { processed, failed, stage: "clustering", message: "Grouping complaints and drafting recommendations…" });

    let rangesDone = 0;
    for (const range of activeRanges) {
      try {
        await refreshRadar(ctx.workspace.id, ctx.workspace.name, range, ctx.workspace.settings?.industry);
        processed++;
        rangesDone++;
      } catch (err) {
        failed++;
        lastError = err instanceof Error ? err.message : String(err);
      }
      await updateJob(jobId, {
        processed,
        failed,
        stage: "clustering",
        message: rangesDone < activeRanges.length ? `Built ${rangesDone} of ${activeRanges.length} Pain Radar report${activeRanges.length === 1 ? "" : "s"}…` : "Finalising the report…",
      });
    }

    const allRangesFailed = activeRanges.length > 0 && rangesDone === 0 && pending.length === 0;
    const summary = `${pending.length} conversation${pending.length === 1 ? "" : "s"} checked · ${rangesDone} Pain Radar report${rangesDone === 1 ? "" : "s"} refreshed${failed ? ` · ${failed} step${failed === 1 ? "" : "s"} failed` : ""}.`;
    await updateJob(jobId, {
      status: processed === 0 && failed > 0 ? "failed" : "completed",
      processed,
      failed,
      stage: "done",
      message: summary,
      error: failed > 0 ? lastError : null,
      finished: true,
    });
  } catch (err) {
    console.error("[replydesk] scan job failed", err);
    const message = err instanceof ApiError ? err.message : "The background scan could not finish. Please try again.";
    if (jobId) {
      try {
        await updateJob(jobId, { status: "failed", stage: "failed", message: "The background scan could not finish.", error: message, finished: true });
      } catch (inner) {
        console.error("[replydesk] failed to mark scan job failed", inner);
      }
    }
  }
}
