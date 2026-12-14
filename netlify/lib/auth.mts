import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { ApiError, getCookie, isUuid, sessionCookie } from "./http.mts";
import { query, queryOne } from "./db.mts";

export const SESSION_COOKIE = "rd_session";
export const SESSION_DAYS = 30;
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export type Role = "owner" | "admin" | "agent" | "viewer";
export const ROLE_RANK: Record<Role, number> = { viewer: 1, agent: 2, admin: 3, owner: 4 };

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  avatar_color: string;
  created_at: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  plan: string;
  settings: Record<string, any>;
  role: Role;
}

export interface WorkspaceContext {
  user: AuthUser;
  workspace: WorkspaceSummary;
  role: Role;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [scheme, salt, hash] = stored.split("$");
    if (scheme !== "scrypt" || !salt || !hash) return false;
    const expected = Buffer.from(hash, "hex");
    const actual = scryptSync(password, salt, expected.length);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function validatePassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 8) {
    throw new ApiError(400, "weak_password", "Password must be at least 8 characters long.");
  }
  if (password.length > 200) throw new ApiError(400, "weak_password", "Password is too long.");
  return password;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string): Promise<{ token: string; cookie: (req: Request) => string }> {
  const token = randomBytes(32).toString("base64url");
  await query(
    `INSERT INTO sessions (user_id, token_hash, expires_at) VALUES ($1, $2, NOW() + ($3 * INTERVAL '1 second'))`,
    [userId, hashToken(token), SESSION_SECONDS],
  );
  return {
    token,
    cookie: (req: Request) => sessionCookie(req, token, SESSION_SECONDS),
  };
}

export async function destroySession(req: Request): Promise<void> {
  const token = getSessionToken(req);
  if (token) await query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
}

function getSessionToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  return getCookie(req, SESSION_COOKIE);
}

export async function getAuthUser(req: Request): Promise<AuthUser | null> {
  const token = getSessionToken(req);
  if (!token) return null;
  const row = await queryOne<AuthUser>(
    `SELECT u.id, u.name, u.email, u.avatar_color, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hashToken(token)],
  );
  return row;
}

export async function requireUser(req: Request): Promise<AuthUser> {
  const user = await getAuthUser(req);
  if (!user) throw new ApiError(401, "unauthenticated", "Please sign in to continue.");
  return user;
}

export async function listUserWorkspaces(userId: string): Promise<WorkspaceSummary[]> {
  const rows = await query<any>(
    `SELECT w.id, w.name, w.slug, w.timezone, w.plan, w.settings, wm.role
       FROM workspace_members wm
       JOIN workspaces w ON w.id = wm.workspace_id
      WHERE wm.user_id = $1
      ORDER BY CASE wm.role WHEN 'owner' THEN 0 ELSE 1 END, w.created_at ASC`,
    [userId],
  );
  return rows.map((r) => ({ ...r, settings: r.settings || {} })) as WorkspaceSummary[];
}

/**
 * Resolve the workspace for a request and verify membership on the server.
 * The client can suggest a workspace via `x-workspace-id`, but it is never trusted without a membership row.
 */
export async function requireWorkspace(req: Request, user?: AuthUser): Promise<WorkspaceContext> {
  const authed = user ?? (await requireUser(req));
  const url = new URL(req.url);
  const requested = req.headers.get("x-workspace-id") || url.searchParams.get("workspaceId");

  if (requested) {
    if (!isUuid(requested)) throw new ApiError(400, "invalid_workspace", "Invalid workspace id.");
    const row = await queryOne<any>(
      `SELECT w.id, w.name, w.slug, w.timezone, w.plan, w.settings, wm.role
         FROM workspace_members wm
         JOIN workspaces w ON w.id = wm.workspace_id
        WHERE wm.workspace_id = $1 AND wm.user_id = $2`,
      [requested, authed.id],
    );
    if (!row) throw new ApiError(403, "workspace_forbidden", "You do not have access to this workspace.");
    return { user: authed, workspace: { ...row, settings: row.settings || {} } as WorkspaceSummary, role: row.role };
  }

  const first = await queryOne<any>(
    `SELECT w.id, w.name, w.slug, w.timezone, w.plan, w.settings, wm.role
       FROM workspace_members wm
       JOIN workspaces w ON w.id = wm.workspace_id
      WHERE wm.user_id = $1
      ORDER BY CASE wm.role WHEN 'owner' THEN 0 ELSE 1 END, w.created_at ASC
      LIMIT 1`,
    [authed.id],
  );
  if (!first) throw new ApiError(403, "no_workspace", "You are not a member of any workspace yet.");
  return { user: authed, workspace: { ...first, settings: first.settings || {} } as WorkspaceSummary, role: first.role };
}

export function requireRole(ctx: { role: Role }, roles: Role[]): void {
  if (!roles.includes(ctx.role)) {
    throw new ApiError(403, "insufficient_role", "Your role does not allow this action.");
  }
}

export function canManageTeam(role: Role): boolean {
  return role === "owner" || role === "admin";
}

export function canWrite(role: Role): boolean {
  return role !== "viewer";
}

export function avatarColorFor(input: string): string {
  const palette = ["#E8623F", "#2F7D6B", "#5B6ABF", "#B07A3B", "#A3487A", "#3E7CB1", "#7C6A3F"];
  let hash = 0;
  for (let i = 0; i < input.length; i++) hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  return palette[hash % palette.length];
}

export async function audit(
  workspaceId: string,
  userId: string | null,
  action: string,
  entityType?: string,
  entityId?: string | null,
  metadata: Record<string, unknown> = {},
): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (workspace_id, user_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [workspaceId, userId, action, entityType ?? null, entityId ?? null, JSON.stringify(metadata)],
    );
  } catch (err) {
    console.error("[replydesk] audit log failed", err);
  }
}
