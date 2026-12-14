import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, UsersRound } from "lucide-react";
import { AuthLayout } from "./AuthLayout";
import { LogoMark } from "../components/Logo";
import { Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../lib/api";
import { roleLabel } from "../lib/format";

interface InviteInfo {
  invite: { email: string; role: string; workspace_name: string; expires_at: string };
}

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const inviteQuery = useQuery<InviteInfo>({
    queryKey: ["invite", token],
    queryFn: () => api<InviteInfo>(`/invites/${token}`, { workspaceId: null }),
    enabled: Boolean(token),
    retry: false,
  });

  useEffect(() => {
    document.title = "Join your team on ReplyDesk";
    return () => {
      document.title = "ReplyDesk — Every customer message is a clue";
    };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload = await api<any>(`/invites/${token}/accept`, { method: "POST", body: { name, password }, workspaceId: null });
      setSession({ user: payload.user, workspaces: payload.workspaces, workspaceId: payload.workspaceId });
      navigate("/app/overview", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (inviteQuery.isLoading) {
    return (
      <div className="full-loader">
        <LogoMark size={44} />
        <Spinner size={18} label="Checking your invitation…" />
      </div>
    );
  }

  if (inviteQuery.isError || !inviteQuery.data) {
    return (
      <AuthLayout kicker="Team invitation" title="Good teams share the load — and the context.">
        <div className="auth-heading">
          <span className="eyebrow">Invitation unavailable</span>
          <h2>This invite link can't be used</h2>
          <p>{errorMessage(inviteQuery.error) || "Ask a workspace admin to send a new invitation."}</p>
        </div>
        <Link to="/login" className="btn btn-primary btn-lg btn-block">Go to sign in <ArrowRight size={15} /></Link>
      </AuthLayout>
    );
  }

  const invite = inviteQuery.data.invite;

  return (
    <AuthLayout
      kicker="You're invited"
      title={`Join ${invite.workspace_name} on ReplyDesk.`}
      points={[
        `Role: ${roleLabel(invite.role)} — you'll see exactly the tools your role allows`,
        "Shared inbox, AI copilot and Customer Pain Radar in one workspace",
        "Nothing to install — sign in from any browser",
      ]}
    >
      <div className="auth-heading">
        <span className="eyebrow"><UsersRound size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} /> Team invitation</span>
        <h2>Join {invite.workspace_name}</h2>
        <p>
          You've been invited as <strong>{roleLabel(invite.role)}</strong> with <strong>{invite.email}</strong>. If this email already has a ReplyDesk account, enter that account's password. Otherwise, create your profile below.
        </p>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <form onSubmit={submit} className="form-stack">
        <label className="field">
          <span>Your name <small>(for new accounts)</small></span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Tobi Adebayo" autoComplete="name" />
        </label>
        <label className="field">
          <span>Password <small>(new: at least 8 characters · existing: your current password)</small></span>
          <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="••••••••" />
        </label>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
          {loading ? <Spinner size={16} /> : <ArrowRight size={16} />} {loading ? "Joining workspace…" : `Join ${invite.workspace_name}`}
        </button>
      </form>
      <p className="auth-switch">
        Wrong workspace? <Link to="/login">Sign in with another account</Link>
      </p>
    </AuthLayout>
  );
}
