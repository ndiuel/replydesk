import { ApiError, assertEmail, clampText, clearSessionCookie, json, normalizeEmail, readJson, slugify } from "../http.mts";
import { query, queryOne, transaction } from "../db.mts";
import { avatarColorFor, createSession, destroySession, getAuthUser, hashPassword, listUserWorkspaces, validatePassword, verifyPassword, type AuthUser } from "../auth.mts";
import { randomBytes, randomUUID } from "node:crypto";
import type { RouteInput } from "./types.mts";

async function sessionPayload(user: AuthUser) {
  const workspaces = await listUserWorkspaces(user.id);
  return { user: { id: user.id, name: user.name, email: user.email, avatar_color: user.avatar_color, created_at: user.created_at }, workspaces };
}

function publicUser(row: any): AuthUser {
  return { id: row.id, name: row.name, email: row.email, avatar_color: row.avatar_color, created_at: row.created_at };
}

async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base) || "workspace";
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = attempt === 0 ? root : `${root}-${randomBytes(2).toString("hex")}`;
    const exists = await queryOne(`SELECT 1 FROM workspaces WHERE slug = $1`, [candidate]);
    if (!exists) return candidate;
  }
  return `${root}-${randomBytes(4).toString("hex")}`;
}

async function createPersonalWorkspace(client: any, userId: string, workspaceName: string): Promise<string> {
  const slug = await uniqueSlug(workspaceName);
  const ws = await client.query(
    `INSERT INTO workspaces (name, slug, owner_id, plan, timezone, settings) VALUES ($1, $2, $3, 'growth', 'Africa/Lagos', '{}'::jsonb) RETURNING id`,
    [workspaceName.slice(0, 80), slug, userId],
  );
  const workspaceId = ws.rows[0].id as string;
  await client.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`, [workspaceId, userId]);

  const webhookKey = `web-${randomBytes(12).toString("hex")}`;
  await client.query(
    `INSERT INTO channels (workspace_id, channel_type, name, connection_status, config, webhook_key)
     VALUES
       ($1, 'website', 'Website live chat', 'connected', $2::jsonb, $3),
       ($1, 'email', 'Support email', 'demo', $4::jsonb, NULL),
       ($1, 'whatsapp', 'WhatsApp Business', 'demo', $5::jsonb, NULL)`,
    [
      workspaceId,
      JSON.stringify({ greeting: `Hi there! Welcome to ${workspaceName}. Send us a message and our team will reply here shortly.`, widget_color: "#1E5B4F" }),
      webhookKey,
      JSON.stringify({ inbox: "support@example.com", demo_connector: true }),
      JSON.stringify({ display_number: "", demo_connector: true, webhook_verify_token: randomBytes(18).toString("hex") }),
    ],
  );
  return workspaceId;
}

export async function handleAuthRoutes(input: RouteInput): Promise<Response | null> {
  const { req, method, path } = input;

  if (method === "POST" && path === "/auth/register") {
    const body = await readJson(req);
    const name = clampText(body.name, 80, "Name", 2);
    const email = assertEmail(normalizeEmail(body.email));
    const password = validatePassword(body.password);
    const workspaceName = clampText(body.workspaceName, 80, "Workspace name", 2);

    const existing = await queryOne(`SELECT id FROM users WHERE lower(email) = $1`, [email]);
    if (existing) throw new ApiError(409, "email_in_use", "An account with this email already exists. Sign in instead.");

    const userId = randomUUID();
    await transaction(async (client) => {
      await client.query(`INSERT INTO users (id, name, email, password_hash, avatar_color) VALUES ($1, $2, $3, $4, $5)`, [
        userId,
        name,
        email,
        hashPassword(password),
        avatarColorFor(email),
      ]);
      await createPersonalWorkspace(client, userId, workspaceName);
    });

    const user: AuthUser = { id: userId, name, email, avatar_color: avatarColorFor(email), created_at: new Date().toISOString() };
    const session = await createSession(userId);
    const payload = await sessionPayload(user);
    return json({ ...payload, workspaceId: payload.workspaces[0]?.id ?? null }, 201, { "set-cookie": session.cookie(req) });
  }

  if (method === "POST" && path === "/auth/login") {
    const body = await readJson(req);
    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) throw new ApiError(400, "invalid_input", "Email and password are required.");
    const row = await queryOne<any>(`SELECT * FROM users WHERE lower(email) = $1`, [email]);
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new ApiError(401, "invalid_credentials", "Incorrect email or password.");
    }
    const session = await createSession(row.id);
    const payload = await sessionPayload(publicUser(row));
    return json(payload, 200, { "set-cookie": session.cookie(req) });
  }

  if (method === "POST" && path === "/auth/demo") {
    const row = await queryOne<any>(`SELECT * FROM users WHERE lower(email) = 'demo@replydesk.app' LIMIT 1`);
    if (!row) throw new ApiError(404, "demo_unavailable", "The demo workspace has not been seeded on this deployment.");
    const session = await createSession(row.id);
    const payload = await sessionPayload(publicUser(row));
    return json({ ...payload, demo: true }, 200, { "set-cookie": session.cookie(req) });
  }

  if (method === "POST" && path === "/auth/logout") {
    await destroySession(req);
    return json({ ok: true }, 200, { "set-cookie": clearSessionCookie(req) });
  }

  if (method === "GET" && path === "/auth/me") {
    const user = await getAuthUser(req);
    if (!user) return json({ user: null, workspaces: [] });
    return json(await sessionPayload(user));
  }

  // Public invite lookup + acceptance live here because they create sessions.
  const inviteLookup = path.match(/^\/invites\/([A-Za-z0-9_-]{8,120})$/);
  if (method === "GET" && inviteLookup) {
    const invite = await queryOne<any>(
      `SELECT i.id, i.email, i.role, i.expires_at, i.accepted_at, w.name AS workspace_name
         FROM invitations i JOIN workspaces w ON w.id = i.workspace_id
        WHERE i.token = $1`,
      [inviteLookup[1]],
    );
    if (!invite) throw new ApiError(404, "invite_not_found", "This invitation link is invalid.");
    if (invite.accepted_at) throw new ApiError(410, "invite_used", "This invitation has already been accepted.");
    if (new Date(invite.expires_at).getTime() < Date.now()) throw new ApiError(410, "invite_expired", "This invitation has expired. Ask a workspace admin for a new one.");
    return json({ invite: { email: invite.email, role: invite.role, workspace_name: invite.workspace_name, expires_at: invite.expires_at } });
  }

  const inviteAccept = path.match(/^\/invites\/([A-Za-z0-9_-]{8,120})\/accept$/);
  if (method === "POST" && inviteAccept) {
    const body = await readJson(req);
    const password = validatePassword(body.password);
    const invite = await queryOne<any>(`SELECT * FROM invitations WHERE token = $1`, [inviteAccept[1]]);
    if (!invite) throw new ApiError(404, "invite_not_found", "This invitation link is invalid.");
    if (invite.accepted_at) throw new ApiError(410, "invite_used", "This invitation has already been accepted.");
    if (new Date(invite.expires_at).getTime() < Date.now()) throw new ApiError(410, "invite_expired", "This invitation has expired. Ask a workspace admin for a new one.");

    const email = String(invite.email).toLowerCase();
    let userRow = await queryOne<any>(`SELECT * FROM users WHERE lower(email) = $1`, [email]);
    let isNewUser = false;
    if (userRow) {
      if (!verifyPassword(password, userRow.password_hash)) throw new ApiError(401, "invalid_credentials", "This email already has a ReplyDesk account. Enter its existing password to join.");
    } else {
      const name = clampText(body.name, 80, "Name", 2);
      const created = await queryOne<any>(
        `INSERT INTO users (name, email, password_hash, avatar_color) VALUES ($1, $2, $3, $4) RETURNING *`,
        [name, email, hashPassword(password), avatarColorFor(email)],
      );
      userRow = created;
      isNewUser = true;
    }

    await transaction(async (client) => {
      const locked = await client.query(`SELECT accepted_at FROM invitations WHERE id = $1 FOR UPDATE`, [invite.id]);
      if (locked.rows[0]?.accepted_at) throw new ApiError(410, "invite_used", "This invitation has already been accepted.");
      const already = await client.query(`SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`, [invite.workspace_id, userRow.id]);
      if (!already.rowCount) {
        await client.query(`INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)`, [invite.workspace_id, userRow.id, invite.role]);
      }
      await client.query(`UPDATE invitations SET accepted_at = NOW() WHERE id = $1`, [invite.id]);
    });

    const session = await createSession(userRow.id);
    const payload = await sessionPayload(publicUser(userRow));
    return json({ ...payload, workspaceId: invite.workspace_id, joinedWorkspace: true, newUser: isNewUser }, 200, { "set-cookie": session.cookie(req) });
  }

  return null;
}
