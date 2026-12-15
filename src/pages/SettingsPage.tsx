import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Building2,
  Check,
  Database,
  KeyRound,
  Lock,
  Moon,
  Palette,
  Save,
  ServerCog,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { Avatar, ErrorState, LoadingBlock, Spinner } from "../components/ui";
import { formatDateTime, formatRelative, roleLabel } from "../lib/format";

const TIMEZONES = [
  "Africa/Lagos",
  "Africa/Accra",
  "Africa/Nairobi",
  "Africa/Johannesburg",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "UTC",
];

const COLORS = ["#E8623F", "#2F7D6B", "#5B6ABF", "#B07A3B", "#A3487A", "#3E7CB1", "#7C6A3F", "#16362E"];

export default function SettingsPage() {
  const { workspace, workspaceId, role, user, refreshMe } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canManage = role === "owner" || role === "admin";

  const settingsQuery = useQuery<any>({
    queryKey: ["settings", workspaceId],
    queryFn: () => api("/settings"),
    enabled: Boolean(workspaceId),
  });
  const statusQuery = useQuery<any>({
    queryKey: ["system-status", workspaceId],
    queryFn: () => api("/system/status"),
    enabled: Boolean(workspaceId),
  });

  const [wsForm, setWsForm] = useState({ name: "", timezone: "Africa/Lagos" });
  const [profileForm, setProfileForm] = useState({ name: "", avatar_color: "#E8623F" });
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [savingWs, setSavingWs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    if (settingsQuery.data) {
      setWsForm({ name: settingsQuery.data.workspace.name, timezone: settingsQuery.data.workspace.timezone });
      setProfileForm({ name: settingsQuery.data.user.name, avatar_color: settingsQuery.data.user.avatar_color });
    }
  }, [settingsQuery.data]);

  const saveWorkspace = async (e: FormEvent) => {
    e.preventDefault();
    setWsError(null);
    setSavingWs(true);
    try {
      await api("/settings/workspace", { method: "PATCH", body: wsForm });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["settings", workspaceId] }), refreshMe()]);
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      toast("Workspace settings saved.", "success");
    } catch (err) {
      setWsError(errorMessage(err));
    } finally {
      setSavingWs(false);
    }
  };

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    try {
      await api("/settings/profile", { method: "PATCH", body: profileForm });
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["settings", workspaceId] }), refreshMe()]);
      toast("Your profile has been updated.", "success");
    } catch (err) {
      setProfileError(errorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (pwForm.newPassword.length < 8) {
      setPwError("New password must be at least 8 characters long.");
      return;
    }
    if (pwForm.newPassword !== pwForm.confirm) {
      setPwError("The new passwords don't match.");
      return;
    }
    setSavingPassword(true);
    try {
      await api("/settings/password", { method: "POST", body: { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword } });
      setPwForm({ currentPassword: "", newPassword: "", confirm: "" });
      toast("Password changed. Other sessions were signed out.", "success");
    } catch (err) {
      setPwError(errorMessage(err));
    } finally {
      setSavingPassword(false);
    }
  };

  if (settingsQuery.isLoading) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Settings</span><h1 className="page-title">Loading settings…</h1></div></div>
        <div className="card"><LoadingBlock rows={6} label="Loading workspace settings" /></div>
      </div>
    );
  }
  if (settingsQuery.isError || !settingsQuery.data) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Settings</span><h1 className="page-title">Settings</h1></div></div>
        <ErrorState message={errorMessage(settingsQuery.error)} onRetry={() => settingsQuery.refetch()} />
      </div>
    );
  }

  const settings = settingsQuery.data;
  const system = settings.system;
  const status = statusQuery.data;
  const tzOptions = Array.from(new Set([wsForm.timezone, ...TIMEZONES].filter(Boolean)));

  return (
    <div className="page page-settings">
      <div className="page-head">
        <div>
          <span className="eyebrow">Settings</span>
          <h1 className="page-title">Make ReplyDesk fit your team</h1>
          <p className="page-sub">Workspace preferences, your profile, security and a transparent view of the Netlify primitives powering this deployment.</p>
        </div>
        <div className="page-actions">
          <span className="subtle-chip"><ShieldCheck size={14} /> Signed in as {roleLabel(role || "")}</span>
        </div>
      </div>

      <div className="settings-grid">
        <div className="settings-main">
          <section className="card settings-card">
            <div className="settings-card-head">
              <span className="settings-card-icon"><Building2 size={18} /></span>
              <div>
                <h2>Workspace</h2>
                <p>Shown across the inbox, reports and team invitations.</p>
              </div>
            </div>
            {!canManage && <div className="readonly-banner compact"><Lock size={14} /> Only Owners and Admins can edit workspace settings.</div>}
            <form onSubmit={saveWorkspace} className="form-stack">
              {wsError && <div className="form-error" role="alert">{wsError}</div>}
              <div className="form-row-2">
                <label className="field">
                  <span>Workspace name</span>
                  <input className="input" value={wsForm.name} onChange={(e) => setWsForm((f) => ({ ...f, name: e.target.value }))} disabled={!canManage || savingWs} maxLength={80} required />
                </label>
                <label className="field">
                  <span>Timezone</span>
                  <select className="select" value={wsForm.timezone} onChange={(e) => setWsForm((f) => ({ ...f, timezone: e.target.value }))} disabled={!canManage || savingWs}>
                    {tzOptions.map((tz) => <option key={tz} value={tz}>{tz}</option>)}
                  </select>
                  <small className="field-hint">Used for “when customers write” analytics and future digests.</small>
                </label>
              </div>
              <div className="settings-form-foot">
                <span className="muted-small">Workspace slug: <code>{settings.workspace.slug}</code> · Plan: {settings.workspace.plan === "growth" ? "Growth" : settings.workspace.plan}</span>
                <button type="submit" className="btn btn-primary" disabled={!canManage || savingWs}>{savingWs ? <Spinner size={15} /> : <Save size={15} />} {savingWs ? "Saving…" : "Save workspace"}</button>
              </div>
            </form>
          </section>

          <section className="card settings-card">
            <div className="settings-card-head">
              <span className="settings-card-icon settings-card-icon-indigo"><UserRound size={18} /></span>
              <div>
                <h2>Your profile</h2>
                <p>This is how you appear on replies, notes and audit events.</p>
              </div>
            </div>
            <form onSubmit={saveProfile} className="form-stack">
              {profileError && <div className="form-error" role="alert">{profileError}</div>}
              <div className="profile-edit-row">
                <Avatar name={profileForm.name || user?.name || "User"} color={profileForm.avatar_color} size={56} />
                <div className="profile-fields">
                  <label className="field">
                    <span>Full name</span>
                    <input className="input" value={profileForm.name} onChange={(e) => setProfileForm((f) => ({ ...f, name: e.target.value }))} maxLength={80} required />
                  </label>
                  <div className="field">
                    <span>Avatar color</span>
                    <div className="color-swatches" role="group" aria-label="Avatar color">
                      {COLORS.map((c) => (
                        <button key={c} type="button" className={`color-swatch ${profileForm.avatar_color.toLowerCase() === c.toLowerCase() ? "is-selected" : ""}`} style={{ background: c }} onClick={() => setProfileForm((f) => ({ ...f, avatar_color: c }))} aria-label={`Choose color ${c}`} aria-pressed={profileForm.avatar_color.toLowerCase() === c.toLowerCase()}>
                          {profileForm.avatar_color.toLowerCase() === c.toLowerCase() && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="settings-form-foot">
                <span className="muted-small">Email: <strong>{settings.user.email}</strong> (sign-in identity, not editable here)</span>
                <button type="submit" className="btn btn-primary" disabled={savingProfile}>{savingProfile ? <Spinner size={15} /> : <Save size={15} />} {savingProfile ? "Saving…" : "Save profile"}</button>
              </div>
            </form>
          </section>

          <section className="card settings-card">
            <div className="settings-card-head">
              <span className="settings-card-icon settings-card-icon-coral"><KeyRound size={18} /></span>
              <div>
                <h2>Password &amp; security</h2>
                <p>Changing your password signs out every other session for your account.</p>
              </div>
            </div>
            <form onSubmit={savePassword} className="form-stack">
              {pwError && <div className="form-error" role="alert">{pwError}</div>}
              <div className="form-row-3">
                <label className="field">
                  <span>Current password</span>
                  <input className="input" type="password" value={pwForm.currentPassword} onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))} autoComplete="current-password" required />
                </label>
                <label className="field">
                  <span>New password</span>
                  <input className="input" type="password" value={pwForm.newPassword} onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))} autoComplete="new-password" minLength={8} required />
                </label>
                <label className="field">
                  <span>Confirm new password</span>
                  <input className="input" type="password" value={pwForm.confirm} onChange={(e) => setPwForm((f) => ({ ...f, confirm: e.target.value }))} autoComplete="new-password" minLength={8} required />
                </label>
              </div>
              <div className="settings-form-foot">
                <span className="muted-small">Passwords are hashed with scrypt and a unique salt. Sessions use HttpOnly, SameSite=Lax cookies.</span>
                <button type="submit" className="btn btn-primary" disabled={savingPassword}>{savingPassword ? <Spinner size={15} /> : <KeyRound size={15} />} {savingPassword ? "Updating…" : "Update password"}</button>
              </div>
            </form>
          </section>
        </div>

        <aside className="settings-side">
          <section className="card settings-card">
            <div className="settings-card-head">
              <span className="settings-card-icon settings-card-icon-gold"><Palette size={18} /></span>
              <div>
                <h2>Appearance</h2>
                <p>Choose how ReplyDesk looks on this device.</p>
              </div>
            </div>
            <div className="theme-picker" role="group" aria-label="Theme">
              <button type="button" className={`theme-option ${theme === "light" ? "is-active" : ""}`} onClick={() => setTheme("light")} aria-pressed={theme === "light"}>
                <span className="theme-preview theme-preview-light"><span /><span /><span /></span>
                <span><Sun size={15} /> Light</span>
              </button>
              <button type="button" className={`theme-option ${theme === "dark" ? "is-active" : ""}`} onClick={() => setTheme("dark")} aria-pressed={theme === "dark"}>
                <span className="theme-preview theme-preview-dark"><span /><span /><span /></span>
                <span><Moon size={15} /> Dark</span>
              </button>
            </div>
          </section>

          <section className="card settings-card system-card">
            <div className="settings-card-head">
              <span className="settings-card-icon settings-card-icon-pine"><ServerCog size={18} /></span>
              <div>
                <h2>System &amp; Netlify infrastructure</h2>
                <p>Live status of the services this workspace depends on.</p>
              </div>
            </div>
            <div className="system-list">
              <div className="system-row">
                <span className="system-icon"><Bot size={16} /></span>
                <div>
                  <strong>Netlify AI Gateway</strong>
                  <span>{system.aiConfigured ? <>Configured · analysis <code>{system.aiModel}</code> · Pain Radar <code>{system.aiRadarModel || system.aiModel}</code></> : "Not active in this environment yet"}</span>
                </div>
                <span className={`system-badge ${system.aiConfigured ? "is-ok" : "is-warn"}`}>{system.aiConfigured ? "Ready" : "Unavailable"}</span>
              </div>
              <div className="system-row">
                <span className="system-icon"><ShieldCheck size={16} /></span>
                <div>
                  <strong>Connector credential vault</strong>
                  <span>{system.connectorsReady ? "Ready · WhatsApp and Gmail credentials are encrypted per workspace (AES-256-GCM)" : "Not configured on this deployment yet"}</span>
                </div>
                <span className={`system-badge ${system.connectorsReady ? "is-ok" : "is-warn"}`}>{system.connectorsReady ? "Ready" : "Unavailable"}</span>
              </div>
              <div className="system-row">
                <span className="system-icon"><Database size={16} /></span>
                <div>
                  <strong>Netlify Database</strong>
                  <span>Managed Postgres · migrations applied on deploy{status ? ` · ${status.counts?.conversations ?? 0} conversations stored` : ""}</span>
                </div>
                <span className="system-badge is-ok">Connected</span>
              </div>
              <div className="system-row">
                <span className="system-icon"><Sparkles size={16} /></span>
                <div>
                  <strong>AI analysis coverage</strong>
                  <span>{status ? `${status.counts?.ai_analyses ?? 0} conversations AI-analysed · ${status.counts?.ai_reports ?? 0} AI radar report${status.counts?.ai_reports === 1 ? "" : "s"}` : "Loading usage…"}</span>
                </div>
              </div>
              {status?.lastAiRun && (
                <div className="system-last-run">
                  <div className="system-last-run-head">
                    <span>Last AI Gateway call</span>
                    <span className={`system-badge ${status.lastAiRun.status === "success" ? "is-ok" : "is-err"}`}>{status.lastAiRun.status}</span>
                  </div>
                  <p>
                    <code>{status.lastAiRun.feature}</code> · {status.lastAiRun.model} · {formatRelative(status.lastAiRun.created_at)}
                    {status.lastAiRun.duration_ms != null ? ` · ${status.lastAiRun.duration_ms} ms` : ""}
                    {status.lastAiRun.status === "error" && status.lastAiRun.error_message ? ` · ${status.lastAiRun.error_message}` : ""}
                  </p>
                </div>
              )}
            </div>
            <div className="system-runtime">
              <Settings2 size={14} />
              <span>{system.runtime}</span>
            </div>
          </section>

          <section className="card settings-card">
            <div className="settings-card-head">
              <span className="settings-card-icon"><ShieldCheck size={18} /></span>
              <div>
                <h2>Workspace &amp; data</h2>
                <p>Isolation and demo-data details for this workspace.</p>
              </div>
            </div>
            <dl className="extracted-list settings-data-list">
              <div><dt>Workspace ID</dt><dd><code>{workspace?.id}</code></dd></div>
              <div><dt>Your role</dt><dd>{roleLabel(role || "")}</dd></div>
              <div><dt>Plan</dt><dd>{workspace?.plan === "growth" ? "Growth" : workspace?.plan}</dd></div>
              <div><dt>Data set</dt><dd>{system.demoWorkspace ? "Seeded demo workspace (36 labelled conversations)" : "Your own workspace data"}</dd></div>
              <div><dt>Secrets</dt><dd>Stored only in Netlify environment variables; never in the browser or database.</dd></div>
            </dl>
            {status?.lastAiRun && <p className="muted-small">Status checked {formatDateTime(new Date())}. AI calls are logged without customer message content.</p>}
          </section>
        </aside>
      </div>
    </div>
  );
}
