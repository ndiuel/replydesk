import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CircleDollarSign,
  Database,
  Globe,
  Layers,
  Mail,
  MessageCircle,
  Moon,
  Radar,
  ShieldCheck,
  Sparkles,
  Sun,
  Timer,
  Workflow,
  Zap,
} from "lucide-react";
import { Logo } from "../components/Logo";
import { Avatar, ChannelIcon, Spinner } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { errorMessage } from "../lib/api";

export default function LandingPage() {
  const { user, loginDemo } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [demoLoading, setDemoLoading] = useState(false);

  const handleDemo = async () => {
    if (user) {
      navigate("/app/overview");
      return;
    }
    setDemoLoading(true);
    try {
      await loginDemo();
      navigate("/app/overview");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="landing">
      <div className="landing-backdrop" aria-hidden="true">
        <span className="orb orb-a" />
        <span className="orb orb-b" />
        <span className="grid-fade" />
      </div>

      <header className="landing-nav">
        <Link to="/" className="landing-brand" aria-label="ReplyDesk home">
          <Logo />
        </Link>
        <nav className="landing-links" aria-label="Landing navigation">
          <a href="#inbox">Inbox</a>
          <a href="#radar">Pain Radar</a>
          <a href="#netlify">Built on Netlify</a>
        </nav>
        <div className="landing-nav-actions">
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle color theme">
            {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          {user ? (
            <Link to="/app/overview" className="btn btn-primary">
              Open workspace <ArrowRight size={15} />
            </Link>
          ) : (
            <>
              <Link to="/login" className="btn btn-ghost landing-signin">
                Sign in
              </Link>
              <button type="button" className="btn btn-primary" onClick={handleDemo} disabled={demoLoading}>
                {demoLoading ? <Spinner size={15} /> : <Sparkles size={15} />} Try live demo
              </button>
            </>
          )}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="hero-eyebrow">
              <span className="live-dot" /> Netlify Unwrapped 2026 · Work Tools
            </span>
            <h1>
              Every customer message is a <em>clue.</em>
            </h1>
            <p className="hero-lede">
              ReplyDesk unifies email, WhatsApp and live chat into one calm inbox, drafts the next reply with AI, and turns hundreds of conversations into the one problem your business should fix next.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-accent btn-lg" onClick={handleDemo} disabled={demoLoading}>
                {demoLoading ? <Spinner size={17} /> : null}
                {user ? "Open your workspace" : "Explore the live demo"} <ArrowRight size={17} />
              </button>
              <Link to="/register" className="btn btn-secondary btn-lg">
                Create a workspace
              </Link>
            </div>
            <div className="hero-proof">
              <span><Check size={14} /> Demo workspace pre-loaded</span>
              <span><Check size={14} /> No external accounts needed</span>
              <span><Check size={14} /> Free for judges</span>
            </div>
          </div>

          <div className="hero-visual" aria-label="Preview of ReplyDesk inbox and Pain Radar">
            <div className="hero-ring hero-ring-1" aria-hidden="true" />
            <div className="hero-ring hero-ring-2" aria-hidden="true" />
            <div className="mock-card mock-radar">
              <div className="mock-radar-head">
                <span className="mock-kicker"><Radar size={13} /> Pain Radar</span>
                <span className="mock-badge-live">AI grouped</span>
              </div>
              <div className="mock-radar-title">What customers kept telling you</div>
              <div className="mock-bar-row">
                <div className="mock-bar-label"><span>Delivery delays</span><strong>5</strong></div>
                <div className="mock-bar"><span style={{ width: "88%" }} /></div>
              </div>
              <div className="mock-bar-row">
                <div className="mock-bar-label"><span>Slow refunds</span><strong>4</strong></div>
                <div className="mock-bar"><span style={{ width: "70%" }} /></div>
              </div>
              <div className="mock-bar-row">
                <div className="mock-bar-label"><span>Checkout failures</span><strong>3</strong></div>
                <div className="mock-bar"><span style={{ width: "52%" }} /></div>
              </div>
              <div className="mock-radar-foot">
                <span className="trend-badge trend-rising"><ArrowUpRight size={12} /> 400%</span>
                <span>Delivery delays vs previous period</span>
              </div>
            </div>

            <div className="mock-card mock-inbox">
              <div className="mock-inbox-head">
                <div>
                  <div className="mock-kicker">Unified inbox</div>
                  <strong>30 open threads, one desk</strong>
                </div>
                <div className="mock-channel-dots">
                  <span className="channel-tag channel-email channel-tag-sm"><Mail size={12} /></span>
                  <span className="channel-tag channel-whatsapp channel-tag-sm"><MessageCircle size={12} /></span>
                  <span className="channel-tag channel-website channel-tag-sm"><Globe size={12} /></span>
                </div>
              </div>
              <div className="mock-conv is-active">
                <Avatar name="Adaeze Okafor" color="#D9644A" size={34} />
                <div className="mock-conv-text">
                  <div><strong>Adaeze Okafor</strong><span>2m</span></div>
                  <p>It's been two weeks and I've had to message twice…</p>
                </div>
                <span className="priority-dot priority-high" />
              </div>
              <div className="mock-conv">
                <Avatar name="Chioma Nwosu" color="#5B6ABF" size={34} />
                <div className="mock-conv-text">
                  <div><strong>Chioma Nwosu</strong><span>18m</span></div>
                  <p>Checkout keeps saying payment failed. Is your site down?</p>
                </div>
                <span className="priority-dot priority-urgent" />
              </div>
              <div className="mock-conv">
                <Avatar name="Tunde Bakare" color="#2F7D6B" size={34} />
                <div className="mock-conv-text">
                  <div><strong>Tunde Bakare</strong><span>1h</span></div>
                  <p>My dining table was meant to arrive yesterday…</p>
                </div>
                <span className="priority-dot priority-medium" />
              </div>
              <div className="mock-conv">
                <Avatar name="Fatima Yusuf" color="#B07A3B" size={34} />
                <div className="mock-conv-text">
                  <div><strong>Fatima Yusuf</strong><span>2h</span></div>
                  <p>Do you allow payment on delivery or instalment?</p>
                </div>
                <span className="priority-dot priority-medium" />
              </div>
            </div>

            <div className="mock-card mock-ai">
              <div className="mock-ai-head">
                <span className="mock-ai-icon"><Bot size={15} /></span>
                <div>
                  <strong>Suggested reply</strong>
                  <small>Delivery · High priority · Negative</small>
                </div>
              </div>
              <p>"Hi Adaeze, I'm sorry about the wait for order HH-10482. I'm checking the delivery status with dispatch now and will confirm a firm window shortly…"</p>
              <div className="mock-ai-foot">
                <span className="mock-ai-pill">Editable draft</span>
                <span className="mock-ai-pill">Never auto-sent</span>
                <span className="mock-ai-send">Send <ArrowRight size={12} /></span>
              </div>
            </div>
          </div>
        </section>

        <section className="proof-strip" aria-label="How ReplyDesk works">
          <div className="proof-item">
            <span className="proof-number">3</span>
            <div><strong>channels, one thread</strong><span>Email, WhatsApp and website chat normalized into one conversation model.</span></div>
          </div>
          <div className="proof-item">
            <span className="proof-number">1</span>
            <div><strong>click to understand a thread</strong><span>Category, sentiment, urgency, summary, extracted order details and a reply draft.</span></div>
          </div>
          <div className="proof-item">
            <span className="proof-number">0</span>
            <div><strong>recurring problems lost</strong><span>Pain Radar clusters differently worded complaints into issues you can act on.</span></div>
          </div>
        </section>

        <section className="landing-section" id="inbox">
          <div className="section-intro">
            <span className="eyebrow">The everyday desk</span>
            <h2>An inbox your team will actually enjoy opening.</h2>
            <p>Three focused panels: filters and channels on the left, conversations in the middle, the full thread with an AI copilot and customer context on the right.</p>
          </div>
          <div className="feature-grid">
            <article className="feature-card feature-card-wide">
              <div className="feature-icon"><Layers size={19} /></div>
              <h3>One queue for every channel</h3>
              <p>Email, WhatsApp and website live chat arrive in a shared format. Filter by channel, status, unread, priority or assignee, or search across messages and customers.</p>
              <div className="feature-tags"><span>Assign</span><span>Statuses</span><span>Internal notes</span><span>Customer profiles</span></div>
            </article>
            <article className="feature-card">
              <div className="feature-icon feature-icon-coral"><Bot size={19} /></div>
              <h3>AI reply assistant</h3>
              <p>Analyse a thread, then generate, rewrite or re-tone the reply. Every draft stays editable and nothing is ever sent without an agent.</p>
            </article>
            <article className="feature-card">
              <div className="feature-icon feature-icon-gold"><ShieldCheck size={19} /></div>
              <h3>Ready for a real team</h3>
              <p>Owner, Admin, Agent and Viewer roles. Every query is scoped to the workspace on the server, with invitations and audit events.</p>
            </article>
          </div>
        </section>

        <section className="radar-showcase" id="radar">
          <div className="radar-showcase-copy">
            <span className="eyebrow eyebrow-light"><Radar size={13} /> Signature feature</span>
            <h2>Your customers are already telling you what to fix.</h2>
            <p>Most support tools count tickets. ReplyDesk reads them. Customer Pain Radar groups similar complaints — "my order hasn't arrived", "where is my delivery?", "this is taking too long" — into one issue with evidence, trend and a recommended action.</p>
            <ul className="radar-checks">
              <li><Check size={16} /> See complaint frequency, rising issues and sentiment shifts</li>
              <li><Check size={16} /> Open anonymized quotes behind every number</li>
              <li><Check size={16} /> Know the products customers ask for and the questions they repeat</li>
              <li><Check size={16} /> Leave with concrete fixes, owners and impact ratings</li>
            </ul>
            <button type="button" className="btn btn-light btn-lg" onClick={handleDemo} disabled={demoLoading}>
              See Pain Radar with real demo data <ArrowRight size={16} />
            </button>
          </div>
          <div className="radar-showcase-visual" aria-hidden="true">
            <div className="radar-pulse">
              <span className="radar-sweep" />
              <span className="radar-ring ring-1" />
              <span className="radar-ring ring-2" />
              <span className="radar-ring ring-3" />
              <span className="radar-blip blip-1" />
              <span className="radar-blip blip-2" />
              <span className="radar-blip blip-3" />
              <span className="radar-blip blip-4" />
              <span className="radar-center"><Radar size={24} /></span>
            </div>
            <div className="radar-float radar-float-1">
              <span className="radar-float-kicker">Top signal</span>
              <strong>Delivery delays & missed windows</strong>
              <span>5 conversations · rising</span>
            </div>
            <div className="radar-float radar-float-2">
              <span className="radar-float-kicker">Recommended action</span>
              <strong>Send proactive delay alerts</strong>
              <span>Operations · high impact · medium effort</span>
            </div>
          </div>
        </section>

        <section className="landing-section how-section">
          <div className="section-intro">
            <span className="eyebrow">From noise to next move</span>
            <h2>Three steps, no data team required.</h2>
          </div>
          <div className="how-grid">
            <div className="how-card">
              <span className="how-index">01</span>
              <h3>Conversations land in one place</h3>
              <p>Website chat works live out of the box. WhatsApp and email connectors switch to live delivery when provider credentials are added in Netlify.</p>
            </div>
            <div className="how-card">
              <span className="how-index">02</span>
              <h3>AI reads the full thread</h3>
              <p>Netlify AI Gateway classifies each conversation in context: category, intent, sentiment, urgency, order details and a grounded reply draft.</p>
            </div>
            <div className="how-card">
              <span className="how-index">03</span>
              <h3>Pain Radar finds the pattern</h3>
              <p>Related complaints are clustered into business issues, compared with the previous period and turned into prioritized recommendations with quotes as evidence.</p>
            </div>
          </div>
        </section>

        <section className="netlify-band" id="netlify">
          <div className="netlify-intro">
            <span className="eyebrow eyebrow-light"><Zap size={13} /> Netlify-native infrastructure</span>
            <h2>No other backend. No other database. No other AI provider.</h2>
            <p>ReplyDesk runs end to end on Netlify: the browser talks to Netlify Functions, which read and write Netlify Database and call models through Netlify AI Gateway.</p>
          </div>
          <div className="netlify-grid">
            <div className="netlify-card">
              <Bot size={19} />
              <strong>Netlify AI Gateway</strong>
              <span>Powers conversation analysis, reply drafting, rewriting and Pain Radar grouping — with injected runtime credentials and no API keys in the browser.</span>
            </div>
            <div className="netlify-card">
              <Database size={19} />
              <strong>Netlify Database</strong>
              <span>Managed Postgres with committed migrations, workspace-scoped queries, indexes and branch-aware connections for every deploy preview.</span>
            </div>
            <div className="netlify-card">
              <Workflow size={19} />
              <strong>Functions, Background & Scheduled</strong>
              <span>Sync API routes, a 15-minute background job for full AI scans, and a weekly scheduled task for cleanup and digest snapshots.</span>
            </div>
            <div className="netlify-card">
              <Timer size={19} />
              <strong>Deploy previews with database branches</strong>
              <span>Every preview gets its own branch of the production database, so schema and AI tests never touch live customer data.</span>
            </div>
          </div>
        </section>

        <section className="cta-band">
          <div>
            <span className="eyebrow">Ready when you are</span>
            <h2>Open the demo. Break something. Ask the AI why.</h2>
            <p>The Hearth &amp; Home Living workspace is pre-loaded with 36 conversations across email, WhatsApp and live chat, 16 customers and four team roles.</p>
          </div>
          <div className="cta-actions">
            <button type="button" className="btn btn-accent btn-lg" onClick={handleDemo} disabled={demoLoading}>
              {demoLoading ? <Spinner size={17} /> : <Sparkles size={17} />} Launch demo workspace
            </button>
            <Link to="/register" className="btn btn-secondary btn-lg">
              Start with a blank workspace
            </Link>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-brand">
          <Logo size={30} />
          <p>Never lose a customer conversation. Never miss a recurring customer problem.</p>
        </div>
        <div className="landing-footer-meta">
          <span><CircleDollarSign size={14} /> Built for Netlify Unwrapped 2026</span>
          <span>AI Gateway · Database · Functions · Background Functions · Scheduled Functions</span>
        </div>
      </footer>
    </div>
  );
}
