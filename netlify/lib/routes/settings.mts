import { ApiError, clampText, json, readJson } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { audit, createSession, hashPassword, requireRole, requireUser, requireWorkspace, validatePassword, verifyPassword } from "../auth.mts";
import { isAiConfigured, aiModel } from "../ai.mts";
import { emailMissingEnv, whatsappMissingEnv } from "../channels.mts";
import { isConnectorVaultConfigured } from "../crypto.mts";
import type { RouteInput } from "./types.mts";

function validTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export async function handleSettingsRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path } = input;

  if (method === "GET" && path === "/settings") {
    const ctx = await requireWorkspace(req);
    return json({
      workspace: {
        id: ctx.workspace.id,
        name: ctx.workspace.name,
        slug: ctx.workspace.slug,
        timezone: ctx.workspace.timezone,
        plan: ctx.workspace.plan,
        settings: ctx.workspace.settings,
      },
      user: ctx.user,
      role: ctx.role,
      system: {
        aiConfigured: isAiConfigured(),
        aiModel: aiModel(),
        aiRadarModel: aiModel("pain_radar"),
        whatsappConfigured: whatsappMissingEnv().length === 0,
        emailConfigured: emailMissingEnv().length === 0,
        connectorsReady: isConnectorVaultConfigured(),
        demoWorkspace: Boolean(ctx.workspace.settings?.demo_workspace),
        runtime: "Netlify Functions · Netlify Database · Netlify AI Gateway",
      },
    });
  }

  if (method === "PATCH" && path === "/settings/workspace") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const body = await readJson(req);
    const name = clampText(body.name, 80, "Workspace name", 2);
    const timezone = typeof body.timezone === "string" && body.timezone.trim() ? body.timezone.trim() : ctx.workspace.timezone;
    if (!validTimezone(timezone)) throw new ApiError(400, "invalid_timezone", "Choose a valid IANA timezone, such as Africa/Lagos.");
    const updated = await queryOne<any>(`UPDATE workspaces SET name = $2, timezone = $3 WHERE id = $1 RETURNING id, name, slug, timezone, plan, settings`, [ctx.workspace.id, name, timezone]);
    await audit(ctx.workspace.id, ctx.user.id, "workspace.updated", "workspace", ctx.workspace.id, { name, timezone });
    return json({ workspace: { ...updated, settings: updated.settings || {} } });
  }

  if (method === "PATCH" && path === "/settings/profile") {
    const ctx = await requireWorkspace(req);
    const body = await readJson(req);
    const name = clampText(body.name, 80, "Name", 2);
    let color = ctx.user.avatar_color;
    if (typeof body.avatar_color === "string" && /^#[0-9a-fA-F]{6}$/.test(body.avatar_color)) color = body.avatar_color;
    const updated = await queryOne<any>(`UPDATE users SET name = $2, avatar_color = $3 WHERE id = $1 RETURNING id, name, email, avatar_color, created_at`, [ctx.user.id, name, color]);
    return json({ user: updated });
  }

  if (method === "POST" && path === "/settings/password") {
    const ctx = await requireWorkspace(req);
    const body = await readJson(req);
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = validatePassword(body.newPassword);
    const row = await queryOne<any>(`SELECT password_hash FROM users WHERE id = $1`, [ctx.user.id]);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) throw new ApiError(401, "invalid_credentials", "Your current password is incorrect.");
    await query(`UPDATE users SET password_hash = $2 WHERE id = $1`, [ctx.user.id, hashPassword(newPassword)]);
    await query(`DELETE FROM sessions WHERE user_id = $1`, [ctx.user.id]);
    const session = await createSession(ctx.user.id);
    await audit(ctx.workspace.id, ctx.user.id, "user.password_changed", "user", ctx.user.id);
    return json({ ok: true }, 200, { "set-cookie": session.cookie(req) });
  }

  // Lightweight authenticated diagnostics used by the Settings > System card. No secrets are returned.
  if (method === "GET" && path === "/system/status") {
    const ctx = await requireWorkspace(req);
    const lastAiRun = await queryOne<any>(
      `SELECT feature, model, status, duration_ms, input_tokens, output_tokens, error_message, created_at FROM ai_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [ctx.workspace.id],
    );
    const counts = await queryOne<any>(
      `SELECT (SELECT COUNT(*)::int FROM conversations WHERE workspace_id = $1) AS conversations,
              (SELECT COUNT(*)::int FROM conversation_insights WHERE workspace_id = $1 AND analyzed_by = 'ai') AS ai_analyses,
              (SELECT COUNT(*)::int FROM radar_reports WHERE workspace_id = $1 AND source = 'ai') AS ai_reports`,
      [ctx.workspace.id],
    );
    return json({
      aiConfigured: isAiConfigured(),
      aiModel: aiModel(),
      aiRadarModel: aiModel("pain_radar"),
      connectorsReady: isConnectorVaultConfigured(),
      databaseConnected: true,
      counts,
      lastAiRun: lastAiRun ?? null,
    });
  }

  return null;
}
