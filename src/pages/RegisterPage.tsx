import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, UserPlus } from "lucide-react";
import { AuthLayout } from "./AuthLayout";
import { Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { errorMessage } from "../lib/api";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", workspaceName: "", email: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    setLoading(true);
    try {
      await register(form);
      navigate("/app/overview", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      kicker="Start fresh, in minutes"
      title="A calm desk for every customer conversation."
      points={[
        "Your workspace starts with a live website chat channel and a working widget link",
        "Invite admins, agents and viewers with role-based access",
        "Add WhatsApp and email credentials later in Netlify — nothing to install",
      ]}
    >
      <div className="auth-heading">
        <span className="eyebrow">Create your workspace</span>
        <h2>Start using ReplyDesk</h2>
        <p>Free to try. No credit card, no external integration setup required.</p>
      </div>

      {error && <div className="form-error" role="alert">{error}</div>}

      <form onSubmit={submit} className="form-stack">
        <div className="form-row-2">
          <label className="field">
            <span>Your name</span>
            <input className="input" required minLength={2} maxLength={80} value={form.name} onChange={update("name")} placeholder="Amara Okoye" autoComplete="name" />
          </label>
          <label className="field">
            <span>Workspace name</span>
            <input className="input" required minLength={2} maxLength={80} value={form.workspaceName} onChange={update("workspaceName")} placeholder="Hearth & Home" autoComplete="organization" />
          </label>
        </div>
        <label className="field">
          <span>Work email</span>
          <input className="input" type="email" required value={form.email} onChange={update("email")} placeholder="you@company.com" autoComplete="email" />
        </label>
        <label className="field">
          <span>Password</span>
          <input className="input" type="password" required minLength={8} value={form.password} onChange={update("password")} placeholder="At least 8 characters" autoComplete="new-password" />
          <small className="field-hint">Use 8 or more characters. Passwords are hashed with scrypt before storage.</small>
        </label>
        <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
          {loading ? <Spinner size={16} /> : <UserPlus size={16} />} {loading ? "Creating workspace…" : "Create workspace"} <ArrowRight size={15} />
        </button>
      </form>

      <div className="register-perks">
        <span><strong>Live chat included</strong> — share a public link or popup widget</span>
        <span><strong>Demo connectors</strong> — email and WhatsApp are labelled clearly until connected</span>
        <span><strong>AI ready</strong> — Netlify AI Gateway activates automatically on Netlify</span>
      </div>

      <p className="auth-switch">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
