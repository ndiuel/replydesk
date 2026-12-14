import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, Moon, Sun } from "lucide-react";
import { Logo } from "../components/Logo";
import { useTheme } from "../context/ThemeContext";

export function AuthLayout({
  children,
  kicker = "Customer communication, clarified",
  title,
  points = [
    "One shared inbox for email, WhatsApp and website chat",
    "AI drafts replies and extracts order details from the full thread",
    "Pain Radar turns recurring complaints into recommended actions",
  ],
}: {
  children: ReactNode;
  kicker?: string;
  title?: string;
  points?: string[];
}) {
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="auth-layout">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <Link to="/" aria-label="ReplyDesk home">
            <Logo light />
          </Link>
        </div>
        <div className="auth-brand-copy">
          <span className="eyebrow eyebrow-light">{kicker}</span>
          <h1>{title || "Never lose a conversation. Never miss a recurring problem."}</h1>
          <ul>
            {points.map((p) => (
              <li key={p}>
                <span className="auth-check"><Check size={13} /></span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="auth-brand-foot">
          <span className="auth-brand-quote">"Every customer message is a clue. ReplyDesk helps you read it."</span>
          <span className="auth-brand-meta">Built on Netlify · AI Gateway · Database</span>
        </div>
        <div className="auth-brand-orbit" aria-hidden="true">
          <span className="orbit-ring orbit-1" />
          <span className="orbit-ring orbit-2" />
          <span className="orbit-ring orbit-3" />
          <span className="orbit-dot" />
        </div>
      </aside>
      <section className="auth-main">
        <div className="auth-main-top">
          <Link to="/" className="auth-back">← Back to home</Link>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle color theme">
            {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </button>
        </div>
        <div className="auth-card">{children}</div>
        <div className="auth-main-foot">Protected by workspace-level access control. Your data stays inside your workspace.</div>
      </section>
    </div>
  );
}
