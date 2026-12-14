import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Clock3,
  Copy,
  Crown,
  KeyRound,
  Mail,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  UsersRound,
  X,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Avatar, EmptyState, ErrorState, LoadingBlock, Modal, Spinner } from "../components/ui";
import { formatDateTime, formatRelative, formatShortDate, roleLabel } from "../lib/format";

const ROLE_INFO: Record<string, { label: string; blurb: string; tone: string }> = {
  owner: { label: "Owner", blurb: "Full control, including billing, workspace settings and admin roles.", tone: "owner" },
  admin: { label: "Admin", blurb: "Manage the team, channels, settings and every conversation.", tone: "admin" },
  agent: { label: "Agent", blurb: "Reply, assign, add notes and run AI analysis and Pain Radar scans.", tone: "agent" },
  viewer: { label: "Viewer", blurb: "Read-only access to conversations, customers and analytics.", tone: "viewer" },
};

const PERMISSION_ROWS: Array<{ label: string; owner: boolean; admin: boolean; agent: boolean; viewer: boolean }> = [
  { label: "View inbox, customers & analytics", owner: true, admin: true, agent: true, viewer: true },
  { label: "Reply, assign, change status & add notes", owner: true, admin: true, agent: true, viewer: false },
  { label: "Run AI analysis & Pain Radar scans", owner: true, admin: true, agent: true, viewer: false },
  { label: "Invite & manage team members", owner: true, admin: true, agent: false, viewer: false },
  { label: "Connect channels & edit workspace settings", owner: true, admin: true, agent: false, viewer: false },
  { label: "Change admin roles or remove admins", owner: true, admin: false, agent: false, viewer: false },
];

export default function TeamPage() {
  const { workspace, workspaceId, role, user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("agent");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [createdInvite, setCreatedInvite] = useState<{ email: string; role: string; invite_url: string } | null>(null);
  const [removing, setRemoving] = useState<any | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);

  const teamQuery = useQuery<any>({
    queryKey: ["team", workspaceId],
    queryFn: () => api("/team"),
    enabled: Boolean(workspaceId),
  });

  const data = teamQuery.data;
  const members: any[] = data?.members ?? [];
  const invitations: any[] = data?.invitations ?? [];
  const canManage = Boolean(data?.canManage);
  const isOwner = role === "owner";

  useEffect(() => {
    if (!inviteOpen) {
      setInviteError(null);
    }
  }, [inviteOpen]);

  const copyLink = async (url: string, label = "Invite link copied to clipboard.") => {
    try {
      await navigator.clipboard.writeText(url);
      toast(label, "success");
    } catch {
      toast("Couldn't copy automatically. Select the link and copy it manually.", "error");
    }
  };

  const openInvite = () => {
    setInviteEmail("");
    setInviteRole("agent");
    setInviteError(null);
    setCreatedInvite(null);
    setInviteOpen(true);
  };

  const submitInvite = async (e: FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviting(true);
    try {
      const res = await api<any>("/team/invite", { method: "POST", body: { email: inviteEmail, role: inviteRole } });
      setCreatedInvite(res.invitation);
      queryClient.invalidateQueries({ queryKey: ["team", workspaceId] });
      toast(`Invitation created for ${res.invitation.email}.`, "success");
    } catch (err) {
      setInviteError(errorMessage(err));
    } finally {
      setInviting(false);
    }
  };

  const changeRole = async (member: any, nextRole: string) => {
    if (nextRole === member.role) return;
    setBusyId(member.membership_id);
    try {
      await api(`/team/members/${member.membership_id}`, { method: "PATCH", body: { role: nextRole } });
      queryClient.invalidateQueries({ queryKey: ["team", workspaceId] });
      toast(`${member.name} is now ${roleLabel(nextRole) === "Admin" ? "an" : "a"} ${roleLabel(nextRole)}.`, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    try {
      await api(`/team/members/${removing.membership_id}`, { method: "DELETE" });
      queryClient.invalidateQueries({ queryKey: ["team", workspaceId] });
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      queryClient.invalidateQueries({ queryKey: ["inbox-counts"] });
      toast(`${removing.name} was removed from the workspace. Their conversations are now unassigned.`, "success");
      setRemoving(null);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setRemoveBusy(false);
    }
  };

  const revokeInvite = async (invite: any) => {
    setBusyId(invite.id);
    try {
      await api(`/team/invitations/${invite.id}`, { method: "DELETE" });
      queryClient.invalidateQueries({ queryKey: ["team", workspaceId] });
      toast(`Invitation for ${invite.email} revoked.`, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  if (teamQuery.isLoading) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Team</span><h1 className="page-title">Loading your team…</h1></div></div>
        <div className="card"><LoadingBlock rows={6} label="Loading team members" /></div>
      </div>
    );
  }
  if (teamQuery.isError) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Team</span><h1 className="page-title">Team</h1></div></div>
        <ErrorState message={errorMessage(teamQuery.error)} onRetry={() => teamQuery.refetch()} />
      </div>
    );
  }

  const roleCounts = { owner: 0, admin: 0, agent: 0, viewer: 0 } as Record<string, number>;
  for (const m of members) roleCounts[m.role] = (roleCounts[m.role] || 0) + 1;

  return (
    <div className="page page-team">
      <div className="page-head">
        <div>
          <span className="eyebrow">Team &amp; access</span>
          <h1 className="page-title">The people behind the desk</h1>
          <p className="page-sub">Invite teammates, give everyone the right level of access, and keep every workspace isolated with role-based permissions enforced on the server.</p>
        </div>
        <div className="page-actions">
          {canManage ? (
            <button type="button" className="btn btn-primary" onClick={openInvite}><UserPlus size={16} /> Invite team member</button>
          ) : (
            <span className="subtle-chip"><Shield size={14} /> Only Owners and Admins can invite people</span>
          )}
        </div>
      </div>

      {workspace?.settings?.demo_workspace && (
        <div className="inline-alert inline-alert-info demo-team-banner">
          <KeyRound size={17} />
          <div>
            <strong>Try every role in the demo workspace</strong>
            <span>All demo accounts use the password <code>demo1234</code> · <code>demo@replydesk.app</code> (Owner) · <code>admin@replydesk.app</code> (Admin) · <code>agent@replydesk.app</code> (Agent) · <code>viewer@replydesk.app</code> (Viewer).</span>
          </div>
        </div>
      )}

      <div className="team-stats-row">
        <div className="team-stat card"><span>Members</span><strong>{members.length}</strong><small>{roleCounts.owner} owner · {roleCounts.admin} admin{roleCounts.admin === 1 ? "" : "s"} · {roleCounts.agent} agent{roleCounts.agent === 1 ? "" : "s"} · {roleCounts.viewer} viewer{roleCounts.viewer === 1 ? "" : "s"}</small></div>
        <div className="team-stat card"><span>Pending invitations</span><strong>{invitations.length}</strong><small>Links expire after 7 days</small></div>
        <div className="team-stat card"><span>Your access</span><strong>{roleLabel(role || "")}</strong><small>{role === "owner" ? "Full workspace control" : role === "admin" ? "Manage team and settings" : role === "agent" ? "Work conversations and AI" : "Read-only access"}</small></div>
      </div>

      <div className="team-grid">
        <section className="card team-members-card">
          <div className="card-head">
            <div>
              <h2>Workspace members</h2>
              <p>Roles take effect immediately. Conversations assigned to a removed member become unassigned.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="table team-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Workload</th>
                  <th>Joined</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const isSelf = m.user_id === user?.id;
                  const canEditRole = canManage && m.role !== "owner" && !isSelf && (isOwner || m.role !== "admin");
                  const canRemove = canManage && m.role !== "owner" && !isSelf && (isOwner || m.role !== "admin");
                  const roleOptions = isOwner ? ["admin", "agent", "viewer"] : ["agent", "viewer"];
                  return (
                    <tr key={m.membership_id}>
                      <td>
                        <div className="team-person">
                          <Avatar name={m.name} color={m.avatar_color} size={38} />
                          <div>
                            <strong>{m.name} {isSelf && <span className="you-tag">You</span>}</strong>
                            <span><Mail size={12} /> {m.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        {canEditRole ? (
                          <label className="select-wrap">
                            <span className="sr-only">Role for {m.name}</span>
                            <select value={m.role} onChange={(e) => changeRole(m, e.target.value)} disabled={busyId === m.membership_id}>
                              {roleOptions.map((r) => <option key={r} value={r}>{ROLE_INFO[r].label}</option>)}
                            </select>
                            {busyId === m.membership_id ? <Spinner size={13} /> : null}
                          </label>
                        ) : (
                          <span className={`role-pill role-${m.role}`}>{m.role === "owner" && <Crown size={12} />}{ROLE_INFO[m.role]?.label || roleLabel(m.role)}</span>
                        )}
                        <span className="role-blurb">{ROLE_INFO[m.role]?.blurb}</span>
                      </td>
                      <td>
                        <div className="workload-cell">
                          <strong>{m.open_assigned} open</strong>
                          <span>{m.total_assigned} total assigned</span>
                        </div>
                      </td>
                      <td>
                        <span className="joined-cell" title={formatDateTime(m.joined_at)}>{formatShortDate(m.joined_at)}</span>
                      </td>
                      <td className="team-actions-cell">
                        {canRemove && (
                          <button type="button" className="icon-btn icon-btn-danger" onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`} title="Remove from workspace">
                            <Trash2 size={16} />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!canManage && <div className="team-foot-note"><Shield size={14} /> You're viewing as {roleLabel(role || "")}. Ask an Owner or Admin to change roles or invite teammates.</div>}
        </section>

        <section className="card team-invites-card">
          <div className="card-head">
            <div>
              <h2>Pending invitations</h2>
              <p>Share the secure link directly with your teammate.</p>
            </div>
          </div>
          {invitations.length === 0 ? (
            <EmptyState compact icon={<Mail size={20} />} title="No pending invitations" description={canManage ? "Invite a teammate to collaborate in this workspace." : "Pending invitations will appear here for Owners and Admins."} action={canManage ? <button type="button" className="btn btn-secondary btn-sm" onClick={openInvite}><Plus size={14} /> Invite someone</button> : undefined} />
          ) : (
            <div className="invite-list">
              {invitations.map((inv) => (
                <div className="invite-item" key={inv.id}>
                  <div className="invite-main">
                    <span className="invite-icon"><Mail size={15} /></span>
                    <div>
                      <strong>{inv.email}</strong>
                      <span><span className={`role-pill role-${inv.role} role-pill-sm`}>{ROLE_INFO[inv.role]?.label || roleLabel(inv.role)}</span> · invited {formatRelative(inv.created_at)}{inv.invited_by_name ? ` by ${inv.invited_by_name}` : ""}</span>
                      <small><Clock3 size={11} /> Expires {formatShortDate(inv.expires_at)}</small>
                    </div>
                  </div>
                  {canManage && (
                    <div className="invite-actions">
                      {inv.invite_url && <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyLink(inv.invite_url)}><Copy size={13} /> Copy link</button>}
                      <button type="button" className="icon-btn icon-btn-danger" onClick={() => revokeInvite(inv)} disabled={busyId === inv.id} aria-label={`Revoke invitation for ${inv.email}`} title="Revoke invitation">
                        {busyId === inv.id ? <Spinner size={14} /> : <X size={15} />}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="invite-how">
            <strong>How invitations work</strong>
            <ol>
              <li>Create an invite with a role and copy the secure link.</li>
              <li>Your teammate opens it, sets a password (or enters their existing one) and joins this workspace.</li>
              <li>ReplyDesk does not send emails on your behalf — share the link however you like.</li>
            </ol>
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Roles &amp; permissions</h2>
            <p>Enforced in every Netlify Function, not just hidden in the interface.</p>
          </div>
          <span className="subtle-chip"><ShieldCheck size={14} /> Workspace isolation on every query</span>
        </div>
        <div className="table-wrap">
          <table className="table permission-table">
            <thead>
              <tr>
                <th>Capability</th>
                {["owner", "admin", "agent", "viewer"].map((r) => (
                  <th key={r} className="perm-col"><span className={`role-pill role-${r} role-pill-sm`}>{r === "owner" && <Crown size={11} />}{ROLE_INFO[r].label}</span></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSION_ROWS.map((row) => (
                <tr key={row.label}>
                  <td>{row.label}</td>
                  {(["owner", "admin", "agent", "viewer"] as const).map((r) => (
                    <td key={r} className="perm-col">
                      {row[r] ? <span className="perm-yes"><Check size={15} /></span> : <span className="perm-no"><X size={14} /></span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={createdInvite ? "Invitation ready to share" : "Invite a team member"}
        description={createdInvite ? "Send this secure link to your teammate. It expires in 7 days." : "They'll join this workspace with the role you choose."}
        footer={
          createdInvite ? (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => { setCreatedInvite(null); setInviteEmail(""); setInviteError(null); }}>Invite another</button>
              <button type="button" className="btn btn-primary" onClick={() => setInviteOpen(false)}>Done</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setInviteOpen(false)} disabled={inviting}>Cancel</button>
              <button type="submit" form="invite-form" className="btn btn-primary" disabled={inviting}>{inviting ? <Spinner size={15} /> : <UserPlus size={15} />} {inviting ? "Creating invite…" : "Create invite link"}</button>
            </>
          )
        }
      >
        {createdInvite ? (
          <div className="invite-created">
            <div className="invite-created-success"><span><Check size={18} /></span><div><strong>{createdInvite.email}</strong><small>Joining as {ROLE_INFO[createdInvite.role]?.label || roleLabel(createdInvite.role)}</small></div></div>
            <label className="field">
              <span>Secure invitation link</span>
              <div className="copy-row">
                <input className="input" readOnly value={createdInvite.invite_url} onFocus={(e) => e.currentTarget.select()} aria-label="Invitation link" />
                <button type="button" className="btn btn-primary" onClick={() => copyLink(createdInvite.invite_url)}><Copy size={15} /> Copy</button>
              </div>
            </label>
            <p className="muted-small">Keep this link private — anyone who opens it can join as {ROLE_INFO[createdInvite.role]?.label || roleLabel(createdInvite.role)}. You can revoke it any time from the Team page.</p>
          </div>
        ) : (
          <form id="invite-form" onSubmit={submitInvite} className="form-stack">
            {inviteError && <div className="form-error" role="alert">{inviteError}</div>}
            <label className="field">
              <span>Email address</span>
              <input className="input" type="email" required value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="teammate@company.com" autoComplete="off" />
            </label>
            <div className="field">
              <span>Role</span>
              <div className="role-options">
                {(isOwner ? ["admin", "agent", "viewer"] : ["agent", "viewer"]).map((r) => (
                  <label key={r} className={`role-option ${inviteRole === r ? "is-selected" : ""}`}>
                    <input type="radio" name="invite-role" value={r} checked={inviteRole === r} onChange={() => setInviteRole(r)} />
                    <span className="role-option-radio" aria-hidden />
                    <div>
                      <strong>{ROLE_INFO[r].label}</strong>
                      <small>{ROLE_INFO[r].blurb}</small>
                    </div>
                  </label>
                ))}
              </div>
            </div>
            <p className="muted-small">ReplyDesk creates the link; it doesn't send email. You'll copy and share it yourself.</p>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(removing)}
        onClose={() => { if (!removeBusy) setRemoving(null); }}
        title={removing ? `Remove ${removing.name}?` : "Remove member"}
        description="They will lose access to this workspace immediately. Their past replies and notes stay in the history."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setRemoving(null)} disabled={removeBusy}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={confirmRemove} disabled={removeBusy}>{removeBusy ? <Spinner size={15} /> : <Trash2 size={15} />} {removeBusy ? "Removing…" : "Remove from workspace"}</button>
          </>
        }
      >
        <div className="confirm-box">
          <div className="confirm-person"><Avatar name={removing?.name || "Member"} color={removing?.avatar_color} size={40} /><div><strong>{removing?.name}</strong><span>{removing?.email}</span></div></div>
          <p><strong>{removing?.open_assigned || 0} open conversation{removing?.open_assigned === 1 ? "" : "s"}</strong> assigned to this member will become unassigned. You can reassign them from the Inbox.</p>
        </div>
      </Modal>
    </div>
  );
}
