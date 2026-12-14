import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound, Sparkles } from "lucide-react";
import { AuthLayout } from "./AuthLayout";
import { Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { errorMessage } from "../lib/api";

export default function LoginPage() {
  const { login, loginDemo } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as any)?.from || "/app/overview";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const demo = async () => {
    setError(null);
    setDemoLoading(true);
    try {
      await loginDemo();
      navigate("/app/overview", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      toast(errorMessage(err), "error");
    } finally {
      setDemoLoading(false);
    }
  };

  const fillDemo = () => {
    setEmail("demo@replydesk.app");
    setPassword("demo1234");
    setError(null);
  };

  return (
    <AuthLayout>
      <div className="auth-heading">
        <span className="eyebrow">Welcome back</span>
        <h2>Sign in to ReplyDesk</h2>
        <p>Pick up every customer conversation where your team left it.</p>
      </div>

      <button type="button" className="demo-access-card" onClick={demo} disabled={demoLoading}>
        <span className="demo-access-icon"><Sparkles size={18} /></span>
        <span className="demo-access-text">
          <strong>{demoLoading ? "Opening demo workspace…" : "Explore the demo workspace"}</strong>
          <small>One click · Hearth &amp; Home Living · 36 conversations already loaded</small>
        </span>
        {demoLoading ? <Spinner size={16} /> : <ArrowRight size={17} />}
      </button>

      <div className="auth-divider"><span>or sign in with email</span></div>

      {error && <div className="form-error" role="alert">{error}</div>}

      <form onSubmit={submit} className="form-stack">
        <label className="field">
          <span>Work email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </label>
        <label className="field">
          <span>Password</span>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        </label>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
          {loading ? <Spinner size={16} /> : <KeyRound size={16} />} {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <div className="demo-creds">
        <div>
          <span>Demo credentials</span>
          <code>demo@replydesk.app</code>
          <code>demo1234</code>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={fillDemo}>Fill in</button>
      </div>

      <p className="auth-switch">
        New to ReplyDesk? <Link to="/register">Create a workspace</Link>
      </p>
    </AuthLayout>
  );
}
