import { json } from "./util.mts";
import { requireRole, requireWorkspace } from "../auth.mts";
import { ApiError } from "../http.mts";
import { queryOne } from "../db.mts";
import { parseRange } from "../baseline.mts";
import { getRadar } from "../radar.mts";
import type { RouteInput } from "./types.mts";

export async function handleRadarRoutes(input: RouteInput): Promise<Response | null> {
  const { req, url, method, path } = input;

  if (method === "GET" && path === "/pain-radar") {
    const ctx = await requireWorkspace(req);
    const range = parseRange(url.searchParams.get("range") || "30d");
    const data = await getRadar(ctx.workspace.id, ctx.workspace.name, range);
    return json(data);
  }

  if (method === "POST" && path === "/pain-radar/refresh") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin", "agent"]);
    // AI Radar reports can take longer than a synchronous Function allows, so the recompute
    // always runs in the Netlify Background Function at POST /jobs/scan (range picker in the UI).
    throw new ApiError(
      409,
      "use_background_scan",
      "AI Radar refreshes run in a Netlify Background Function. Start an AI scan to rebuild this range.",
    );
  }

  if (method === "GET" && path === "/pain-radar/scan") {
    const ctx = await requireWorkspace(req);
    const job = await queryOne(
      `SELECT id, status, total, processed, failed, stage, message, error, created_at, updated_at, finished_at
         FROM scan_jobs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [ctx.workspace.id],
    );
    return json({ job: job ?? null });
  }

  return null;
}
