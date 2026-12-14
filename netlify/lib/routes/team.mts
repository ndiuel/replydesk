import { randomBytes } from "node:crypto";
import { ApiError, assertEmail, clampText, json, normalizeEmail, readJson, requireUuid } from "../http.mts";
import { query, queryOne } from "../db.mts";
import { audit, canManageTeam, requireRole, requireWorkspace, type Role } from "../auth.mts";
import type { RouteInput } from "./types.mts";

const INVITE_ROLES: Role[] = ["admin", "agent", "viewer"];

async function loadTeam(workspaceId: string, role: Role, origin: string) {
  const canManage = canManageTeam(role);
  const members = await query<any>(
    `SELECT wm.id AS membership_id, wm.role, wm.created_at AS joined_at,
            u.id AS user_id, u.name, u.email, u.avatar_color,
            (SELECT COUNT(*)::int FROM conversations c WHERE c.workspace_id = wm.workspace_id AND c.assigned_agent_id = u.id AND c.status IN ('open', 'pending')) AS open_assigned,
            (SELECT COUNT(*)::int FROM conversations c WHERE c.workspace_id = wm.workspace_id AND c.assigned_agent_id = u.id) AS total_assigned
       FROM workspace_members wm
       JOIN users u ON u.id = wm.user_id
      WHERE wm.workspace_id = $1
      ORDER BY CASE wm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 WHEN 'agent' THEN 2 ELSE 3 END, wm.created_at ASC`,
    [workspaceId],
  );
  const invitations = await query<any>(
    `SELECT i.id, i.email, i.role, i.expires_at, i.created_at, i.token, u.name AS invited_by_name
       FROM invitations i LEFT JOIN users u ON u.id = i.invited_by
      WHERE i.workspace_id = $1 AND i.accepted_at IS NULL
      ORDER BY i.created_at DESC`,
    [workspaceId],
  );
  return {
    members,
    // Invite tokens are only shared with roles that can manage invitations.
    invitations: invitations.map((i) => ({
      id: i.id,
      email: i.email,
      role: i.role,
      expires_at: i.expires_at,
      created_at: i.created_at,
      invited_by_name: i.invited_by_name,
      invite_url: canManage ? `${origin}/invite/${i.token}` : undefined,
    })),
    myRole: role,
    canManage,
  };
}

export async function handleTeamRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path, seg, origin } = input;

  if (method === "GET" && path === "/team") {
    const ctx = await requireWorkspace(req);
    return json(await loadTeam(ctx.workspace.id, ctx.role, origin));
  }

  if (method === "POST" && path === "/team/invite") {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const body = await readJson(req);
    const email = assertEmail(normalizeEmail(body.email));
    const role = String(body.role || "agent") as Role;
    if (!INVITE_ROLES.includes(role)) throw new ApiError(400, "invalid_role", "Role must be admin, agent or viewer.");

    const existingMember = await queryOne(
      `SELECT 1 FROM workspace_members wm JOIN users u ON u.id = wm.user_id WHERE wm.workspace_id = $1 AND lower(u.email) = $2`,
      [ctx.workspace.id, email],
    );
    if (existingMember) throw new ApiError(409, "already_member", "This person is already a member of the workspace.");

    const pending = await queryOne<any>(
      `SELECT id FROM invitations WHERE workspace_id = $1 AND lower(email) = $2 AND accepted_at IS NULL LIMIT 1`,
      [ctx.workspace.id, email],
    );
    const token = randomBytes(24).toString("base64url");
    let invite: any;
    if (pending) {
      invite = await queryOne<any>(
        `UPDATE invitations SET role = $2, token = $3, invited_by = $4, expires_at = NOW() + INTERVAL '7 days', created_at = NOW()
          WHERE id = $1 RETURNING id, email, role, expires_at`,
        [pending.id, role, token, ctx.user.id],
      );
    } else {
      invite = await queryOne<any>(
        `INSERT INTO invitations (workspace_id, email, role, token, invited_by) VALUES ($1, $2, $3, $4, $5) RETURNING id, email, role, expires_at`,
        [ctx.workspace.id, email, role, token, ctx.user.id],
      );
    }
    await audit(ctx.workspace.id, ctx.user.id, "team.invited", "invitation", invite.id, { email, role });
    return json({ invitation: { ...invite, invite_url: `${origin}/invite/${token}`, status: "pending" } }, 201);
  }

  // PATCH /team/members/:membershipId
  if (method === "PATCH" && seg[0] === "team" && seg[1] === "members" && seg[2] && seg.length === 3) {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const membershipId = requireUuid(seg[2], "membership id");
    const body = await readJson(req);
    const newRole = String(body.role || "") as Role;
    if (!["admin", "agent", "viewer"].includes(newRole)) throw new ApiError(400, "invalid_role", "Role must be admin, agent or viewer.");

    const target = await queryOne<any>(
      `SELECT wm.id, wm.user_id, wm.role, u.name, u.email FROM workspace_members wm JOIN users u ON u.id = wm.user_id WHERE wm.id = $1 AND wm.workspace_id = $2`,
      [membershipId, ctx.workspace.id],
    );
    if (!target) throw new ApiError(404, "not_found", "Team member not found in this workspace.");
    if (target.user_id === ctx.user.id) throw new ApiError(400, "cannot_change_self", "You cannot change your own role.");
    if (target.role === "owner") throw new ApiError(403, "owner_protected", "The workspace owner's role cannot be changed.");
    if (ctx.role === "admin" && (target.role === "admin" || newRole === "admin")) {
      throw new ApiError(403, "insufficient_role", "Only the owner can promote or demote admins.");
    }
    const updated = await queryOne<any>(`UPDATE workspace_members SET role = $2 WHERE id = $1 RETURNING id, user_id, role`, [membershipId, newRole]);
    await audit(ctx.workspace.id, ctx.user.id, "team.role_changed", "workspace_member", membershipId, { from: target.role, to: newRole, email: target.email });
    return json({ member: { membership_id: updated.id, user_id: updated.user_id, role: updated.role } });
  }

  // DELETE /team/members/:membershipId
  if (method === "DELETE" && seg[0] === "team" && seg[1] === "members" && seg[2] && seg.length === 3) {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const membershipId = requireUuid(seg[2], "membership id");
    const target = await queryOne<any>(
      `SELECT wm.id, wm.user_id, wm.role, u.email FROM workspace_members wm JOIN users u ON u.id = wm.user_id WHERE wm.id = $1 AND wm.workspace_id = $2`,
      [membershipId, ctx.workspace.id],
    );
    if (!target) throw new ApiError(404, "not_found", "Team member not found in this workspace.");
    if (target.user_id === ctx.user.id) throw new ApiError(400, "cannot_remove_self", "You cannot remove yourself from the workspace.");
    if (target.role === "owner") throw new ApiError(403, "owner_protected", "The workspace owner cannot be removed.");
    if (ctx.role === "admin" && target.role === "admin") throw new ApiError(403, "insufficient_role", "Only the owner can remove an admin.");
    await query(`UPDATE conversations SET assigned_agent_id = NULL WHERE workspace_id = $1 AND assigned_agent_id = $2`, [ctx.workspace.id, target.user_id]);
    await query(`DELETE FROM workspace_members WHERE id = $1 AND workspace_id = $2`, [membershipId, ctx.workspace.id]);
    await audit(ctx.workspace.id, ctx.user.id, "team.member_removed", "workspace_member", membershipId, { email: target.email });
    return json({ ok: true });
  }

  // DELETE /team/invitations/:inviteId
  if (method === "DELETE" && seg[0] === "team" && seg[1] === "invitations" && seg[2] && seg.length === 3) {
    const ctx = await requireWorkspace(req);
    requireRole(ctx, ["owner", "admin"]);
    const inviteId = requireUuid(seg[2], "invitation id");
    const invite = await queryOne<any>(`SELECT id, email FROM invitations WHERE id = $1 AND workspace_id = $2 AND accepted_at IS NULL`, [inviteId, ctx.workspace.id]);
    if (!invite) throw new ApiError(404, "not_found", "Invitation not found.");
    await query(`DELETE FROM invitations WHERE id = $1 AND workspace_id = $2`, [inviteId, ctx.workspace.id]);
    await audit(ctx.workspace.id, ctx.user.id, "team.invitation_revoked", "invitation", inviteId, { email: invite.email });
    return json({ ok: true });
  }

  return null;
}
