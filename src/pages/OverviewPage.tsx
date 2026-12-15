import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CircleCheck,
  Clock3,
  Copy,
  Globe,
  Inbox,
  Mail,
  MessageCircle,
  MessageSquareText,
  Radar,
  Smile,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, PieChart, Pie, Cell } from "recharts";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { Avatar, ChannelTag, EmptyState, ErrorState, LoadingBlock, PriorityBadge, StatDelta, StatusPill, TrendBadge } from "../components/ui";
import { CHANNEL_COLORS, ChartEmpty, ChartLegend, ChartTooltip, chartAxisProps, chartGridProps } from "../components/charts";
import { channelLabel, formatDateTime, formatMinutes, formatNumber, formatRelative, formatShortDate, truncate } from "../lib/format";

const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "all", label: "All time" },
];

function greetingWord(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function OverviewPage() {
  const { user, workspace, workspaceId } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [range, setRange] = useState("30d");

  const overviewQuery = useQuery<any>({
    queryKey: ["overview", workspace?.id, range],
    queryFn: () => api(`/overview?range=${range}`),
    enabled: Boolean(workspace),
  });

  const isFreshWorkspace = overviewQuery.data?.stats?.total === 0;
  const onboardingQuery = useQuery<any>({
    queryKey: ["integrations", workspaceId],
    queryFn: () => api("/integrations"),
    enabled: Boolean(workspaceId) && isFreshWorkspace,
  });
  const onboardingChannels: any[] = onboardingQuery.data?.channels ?? [];
  const liveChatChannel = onboardingChannels.find((c) => c.channel_type === "website");
  const waChannel = onboardingChannels.find((c) => c.channel_type === "whatsapp");
  const emailChannel = onboardingChannels.find((c) => c.channel_type === "email");
  const copyChatLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast("Live chat link copied to clipboard.", "success");
    } catch {
      toast("Couldn't copy automatically — open Integrations to copy the link.", "error");
    }
  };

  const data = overviewQuery.data;
  const series = data?.series ?? [];
  const firstName = user?.name?.split(" ")[0] || "there";
  const today = useMemo(() => new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }), []);

  const peakDay = useMemo(() => {
    if (!series.length) return null;
    return series.reduce((best: any, item: any) => (item.conversations > best.conversations ? item : best), series[0]);
  }, [series]);

  if (overviewQuery.isLoading) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <span className="eyebrow">Overview</span>
            <h1 className="page-title">Getting your workspace ready…</h1>
            <p className="page-sub">Crunching conversations, response times and customer signals.</p>
          </div>
        </div>
        <div className="stat-grid stat-grid-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <div className="stat-card" key={i}><LoadingBlock rows={2} label="Loading metric" /></div>
          ))}
        </div>
        <div className="overview-grid-2">
          <div className="card"><LoadingBlock rows={5} label="Loading conversation volume" /></div>
          <div className="card"><LoadingBlock rows={5} label="Loading channel mix" /></div>
        </div>
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <span className="eyebrow">Overview</span>
            <h1 className="page-title">Overview</h1>
          </div>
        </div>
        <ErrorState message={errorMessage(overviewQuery.error)} onRetry={() => overviewQuery.refetch()} />
      </div>
    );
  }

  const stats = data?.stats ?? {};
  const deltas = data?.deltas ?? {};
  const channels = data?.channels ?? [];
  const channelTotal = channels.reduce((sum: number, c: any) => sum + c.count, 0);
  const radar = data?.radar ?? {};
  const topComplaints = data?.topComplaints ?? [];
  const recent = data?.recentConversations ?? [];

  const kpis = [
    {
      label: "Total conversations",
      value: formatNumber(stats.total ?? 0),
      icon: MessageSquareText,
      tone: "pine",
      delta: <StatDelta value={deltas.totalPct} />,
      foot: data?.previous?.total ? `${data.previous.total} in previous period` : "First period with data",
      hint: "vs previous period",
    },
    {
      label: "Open conversations",
      value: formatNumber(stats.open ?? 0),
      icon: Inbox,
      tone: "coral",
      delta: stats.unresolvedHighPriority ? <span className="delta delta-warn">{stats.unresolvedHighPriority} need attention</span> : <span className="delta delta-up">All under control</span>,
      foot: `${stats.resolved ?? 0} resolved in this period`,
      hint: "awaiting the team",
    },
    {
      label: "Avg. first response",
      value: formatMinutes(stats.avgResponseMinutes),
      icon: Clock3,
      tone: "gold",
      delta: <StatDelta value={deltas.responsePct} invert />,
      foot: data?.previous?.avgResponseMinutes != null ? `Previous: ${formatMinutes(data.previous.avgResponseMinutes)}` : "Tracked from first agent reply",
      hint: "faster is better",
    },
    {
      label: "Resolution rate",
      value: `${stats.resolutionRate ?? 0}%`,
      icon: CircleCheck,
      tone: "indigo",
      delta: <StatDelta value={deltas.resolutionPts} points />,
      foot: `${stats.resolved ?? 0} of ${stats.total ?? 0} conversations`,
      hint: "vs previous period",
    },
    {
      label: "Customer satisfaction",
      value: stats.csatAvg != null ? `${Number(stats.csatAvg).toFixed(1)}` : "—",
      suffix: stats.csatAvg != null ? "/ 5" : "",
      icon: Smile,
      tone: "rose",
      delta: stats.csatAvg != null ? <StatDelta value={deltas.csatPts} points /> : <span className="delta delta-flat">No ratings yet</span>,
      foot: stats.ratedCount ? `${stats.ratedCount} ratings · ${stats.promoterRate ?? 0}% promoters` : "Ratings appear after resolved chats",
      hint: "from resolved conversations",
    },
  ];

  return (
    <div className="page page-overview">
      <div className="page-head">
        <div>
          <span className="eyebrow">Overview · {today}</span>
          <h1 className="page-title">{greetingWord()}, {firstName}.</h1>
          <p className="page-sub">Here's what {workspace?.name}'s customers are telling you — and where the next fix is hiding.</p>
        </div>
        <div className="page-actions">
          <div className="segmented" role="group" aria-label="Time range">
            {RANGES.map((r) => (
              <button key={r.key} type="button" className={range === r.key ? "is-active" : ""} onClick={() => setRange(r.key)} aria-pressed={range === r.key}>
                {r.label}
              </button>
            ))}
          </div>
          <Link to="/app/pain-radar" className="btn btn-secondary">
            <Radar size={15} /> Open Pain Radar
          </Link>
        </div>
      </div>

      {(stats.total ?? 0) === 0 && (
        <div className="onboarding-card onboarding-setup">
          <div className="onboarding-setup-head">
            <div className="onboarding-icon"><Sparkles size={22} /></div>
            <div className="onboarding-text">
              <h2>Your workspace is ready. Let's bring in your first conversations.</h2>
              <p>Live chat works immediately. Connect WhatsApp and Gmail in a few clicks — no technical setup — and every message lands in this Inbox with AI and Pain Radar switched on.</p>
            </div>
          </div>
          <div className="onboarding-steps">
            <div className="onboarding-step is-done">
              <span className="onboarding-step-icon"><Check size={16} /></span>
              <div className="onboarding-step-body">
                <strong>Website live chat is live</strong>
                <p>Share your chat link or add the popup widget to your site.</p>
                <div className="onboarding-step-actions">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => liveChatChannel?.public_url && copyChatLink(liveChatChannel.public_url)} disabled={!liveChatChannel?.public_url}>
                    <Copy size={13} /> Copy chat link
                  </button>
                  {liveChatChannel?.public_url && <a className="btn btn-ghost btn-sm" href={liveChatChannel.public_url} target="_blank" rel="noreferrer"><Globe size={13} /> Open chat</a>}
                </div>
              </div>
            </div>
            <div className={`onboarding-step ${waChannel?.connection_status === "connected" ? "is-done" : ""}`}>
              <span className="onboarding-step-icon">{waChannel?.connection_status === "connected" ? <Check size={16} /> : <MessageCircle size={16} />}</span>
              <div className="onboarding-step-body">
                <strong>{waChannel?.connection_status === "connected" ? "WhatsApp is connected" : "Connect WhatsApp Business"}</strong>
                <p>{waChannel?.connection_status === "connected" ? `${waChannel.name} is sending and receiving live messages.` : "Guided setup inside ReplyDesk. Have your Meta Business account ready — we verify it with Meta for you."}</p>
                {waChannel?.connection_status !== "connected" && (
                  <Link to="/app/integrations?connect=whatsapp" className="btn btn-primary btn-sm"><MessageCircle size={14} /> Connect WhatsApp</Link>
                )}
              </div>
            </div>
            <div className={`onboarding-step ${emailChannel?.connection_status === "connected" && emailChannel?.config?.provider === "gmail" ? "is-done" : ""}`}>
              <span className="onboarding-step-icon">{emailChannel?.connection_status === "connected" && emailChannel?.config?.provider === "gmail" ? <Check size={16} /> : <Mail size={16} />}</span>
              <div className="onboarding-step-body">
                <strong>{emailChannel?.connection_status === "connected" && emailChannel?.config?.provider === "gmail" ? "Gmail is connected" : "Connect Gmail or Google Workspace"}</strong>
                <p>{emailChannel?.connection_status === "connected" && emailChannel?.config?.provider === "gmail" ? `${emailChannel.config.gmail_email || emailChannel.name} is syncing inbox mail and sending replies.` : "Use a Google App Password — we guide you through it and import recent inbox messages automatically."}</p>
                {!(emailChannel?.connection_status === "connected" && emailChannel?.config?.provider === "gmail") && (
                  <Link to="/app/integrations?connect=gmail" className="btn btn-primary btn-sm"><Mail size={14} /> Connect Gmail</Link>
                )}
              </div>
            </div>
          </div>
          <div className="onboarding-setup-foot">
            <span><CircleCheck size={14} /> Tip: open your live chat link and send a test message to watch it appear in the Inbox.</span>
            <div className="onboarding-actions">
              <Link to="/app/inbox" className="btn btn-secondary btn-sm">Open Inbox</Link>
              <Link to="/app/integrations" className="btn btn-ghost btn-sm">All integrations</Link>
            </div>
          </div>
        </div>
      )}

      <div className="stat-grid stat-grid-5">
        {kpis.map((kpi, i) => {
          const Icon = kpi.icon;
          return (
            <div className={`stat-card stat-tone-${kpi.tone} animate-in`} key={kpi.label} style={{ animationDelay: `${i * 45}ms` }}>
              <div className="stat-top">
                <span className="stat-label">{kpi.label}</span>
                <span className="stat-icon"><Icon size={17} /></span>
              </div>
              <div className="stat-value">
                {kpi.value}
                {kpi.suffix && <span className="stat-suffix">{kpi.suffix}</span>}
              </div>
              <div className="stat-bottom">
                {kpi.delta}
                <span className="stat-hint">{kpi.hint}</span>
              </div>
              <div className="stat-foot">{kpi.foot}</div>
            </div>
          );
        })}
      </div>

      <div className="overview-grid-2">
        <section className="card chart-card">
          <div className="card-head">
            <div>
              <h2>Conversation volume</h2>
              <p>New conversations and resolved threads across {data?.rangeLabel?.toLowerCase()}.</p>
            </div>
            <div className="card-head-meta">
              {peakDay && peakDay.conversations > 0 && <span className="subtle-chip"><TrendingUp size={13} /> Peak: {peakDay.conversations} on {peakDay.label}</span>}
            </div>
          </div>
          {series.length === 0 || channelTotal === 0 && !series.some((s: any) => s.conversations > 0) ? (
            <ChartEmpty>No conversation activity in this period yet.</ChartEmpty>
          ) : (
            <>
              <div className="chart-legend-row">
                <ChartLegend items={[{ label: "Conversations", color: "var(--chart-1)" }, { label: "Resolved", color: "var(--chart-2)" }]} />
              </div>
              <div className="chart-box chart-box-lg">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gradConv" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                        <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0.02} />
                      </linearGradient>
                      <linearGradient id="gradRes" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.22} />
                        <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid {...chartGridProps} />
                    <XAxis dataKey="label" {...chartAxisProps} interval="preserveStartEnd" minTickGap={28} />
                    <YAxis {...chartAxisProps} allowDecimals={false} width={44} />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 4" }} />
                    <Area type="monotone" dataKey="conversations" name="Conversations" stroke="var(--chart-1)" strokeWidth={2.4} fill="url(#gradConv)" activeDot={{ r: 4.5 }} />
                    <Area type="monotone" dataKey="resolved" name="Resolved" stroke="var(--chart-2)" strokeWidth={2.2} fill="url(#gradRes)" activeDot={{ r: 4.5 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </section>

        <section className="card chart-card">
          <div className="card-head">
            <div>
              <h2>Channel mix</h2>
              <p>Where customers are starting conversations.</p>
            </div>
          </div>
          {channelTotal === 0 ? (
            <ChartEmpty>No channel data in this period yet.</ChartEmpty>
          ) : (
            <div className="donut-layout">
              <div className="donut-box">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={channels} dataKey="count" nameKey="channel" innerRadius={64} outerRadius={88} paddingAngle={3} cornerRadius={6} stroke="none">
                      {channels.map((c: any) => (
                        <Cell key={c.channel} fill={CHANNEL_COLORS[c.channel as keyof typeof CHANNEL_COLORS] || "var(--chart-1)"} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip valueFormatter={(v: any, name: any) => `${v} conversations · ${channelLabel(String(name))}`} />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="donut-center">
                  <strong>{channelTotal}</strong>
                  <span>conversations</span>
                </div>
              </div>
              <div className="donut-legend">
                {channels.map((c: any) => (
                  <div className="donut-legend-row" key={c.channel}>
                    <span className="chart-legend-dot" style={{ background: CHANNEL_COLORS[c.channel as keyof typeof CHANNEL_COLORS] }} />
                    <div className="donut-legend-text">
                      <strong>{channelLabel(c.channel)}</strong>
                      <span>{c.count} conversation{c.count === 1 ? "" : "s"}</span>
                    </div>
                    <span className="donut-legend-share">{c.share}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="overview-grid-2 overview-grid-radar">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Top customer complaints</h2>
              <p>Differently worded messages, grouped into the problems behind them.</p>
            </div>
            <Link to="/app/pain-radar" className="text-link">Open Pain Radar <ArrowRight size={14} /></Link>
          </div>
          {topComplaints.length === 0 ? (
            <EmptyState compact icon={<CircleCheck size={20} />} title="No recurring complaints yet" description="As conversations arrive, ReplyDesk groups similar issues here automatically." />
          ) : (
            <div className="complaint-list">
              {topComplaints.map((item: any, idx: number) => (
                <Link to={`/app/pain-radar?range=${range}&issue=${item.key}`} className="complaint-row" key={item.key}>
                  <span className="complaint-rank">{String(idx + 1).padStart(2, "0")}</span>
                  <div className="complaint-main">
                    <div className="complaint-title-row">
                      <strong>{item.title}</strong>
                      <TrendBadge trend={item.trend} pct={item.growthPct} />
                    </div>
                    <div className="complaint-bar"><span style={{ width: `${Math.max(6, item.share)}%` }} /></div>
                  </div>
                  <div className="complaint-count">
                    <strong>{item.count}</strong>
                    <span>{item.share}% of threads</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
          <div className="radar-source-line">
            {radar.mode === "ai" ? (
              <><span className="source-dot source-dot-ai" /> AI-grouped via Netlify AI Gateway {radar.model ? `· ${radar.model}` : ""} {radar.generatedAt ? `· ${formatRelative(radar.generatedAt)}` : ""}</>
            ) : (
              <><span className="source-dot" /> Baseline clustering from stored messages · run the AI scan in Pain Radar for AI-grouped issues</>
            )}
          </div>
        </section>

        <section className="card card-insights">
          <div className="card-head">
            <div>
              <span className="card-kicker"><Sparkles size={13} /> AI business insights</span>
              <h2>{radar.headline || "What to do next"}</h2>
            </div>
            <span className={`mode-pill ${radar.mode === "ai" ? "mode-pill-ai" : ""}`}>{radar.mode === "ai" ? <><Bot size={13} /> AI Radar</> : "Baseline"}</span>
          </div>
          <p className="insights-summary">{radar.summary}</p>
          {radar.staleCount > 0 && (
            <div className="insights-stale">
              {radar.staleCount} new conversation{radar.staleCount === 1 ? "" : "s"} since this report. <Link to="/app/pain-radar">Refresh Pain Radar →</Link>
            </div>
          )}
          <div className="insight-actions">
            {(radar.insights || []).map((action: any, i: number) => (
              <div className="insight-action" key={`${action.title}-${i}`}>
                <span className="insight-action-index">{i + 1}</span>
                <div>
                  <strong>{action.title}</strong>
                  <p>{action.rationale}</p>
                  <div className="insight-action-tags">
                    <span className="micro-tag">{action.owner}</span>
                    <span className="micro-tag micro-tag-impact">{action.impact} impact</span>
                    <span className="micro-tag">{action.effort} effort</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <Link to="/app/pain-radar" className="btn btn-primary btn-block insights-cta">
            See evidence &amp; all recommendations <ArrowRight size={15} />
          </Link>
        </section>
      </div>

      <section className="card recent-card">
        <div className="card-head">
          <div>
            <h2>Recent conversations</h2>
            <p>The latest threads across every channel.</p>
          </div>
          <Link to="/app/inbox" className="text-link">View all in Inbox <ArrowRight size={14} /></Link>
        </div>
        {recent.length === 0 ? (
          <EmptyState compact icon={<Inbox size={20} />} title="No conversations yet" description="Start a live chat from Integrations to see your first thread appear here." />
        ) : (
          <div className="recent-list">
            {recent.map((row: any) => (
              <button type="button" className="recent-row" key={row.id} onClick={() => navigate(`/app/inbox/${row.id}`)}>
                <Avatar name={row.customer_name} size={38} />
                <div className="recent-main">
                  <div className="recent-line-1">
                    <strong>{row.customer_name}</strong>
                    <ChannelTag channel={row.channel_type} size="sm" />
                    {row.unread_count > 0 && <span className="unread-dot" aria-label={`${row.unread_count} unread`}>{row.unread_count}</span>}
                  </div>
                  <span className="recent-subject">{row.subject}</span>
                  <p className="recent-preview">{row.last_sender_type === "agent" ? "You: " : ""}{truncate(row.last_message || "", 110)}</p>
                </div>
                <div className="recent-side">
                  <span className="recent-time" title={formatDateTime(row.last_message_at)}>{formatRelative(row.last_message_at)}</span>
                  <div className="recent-badges">
                    <StatusPill status={row.status} />
                    <PriorityBadge priority={row.priority} />
                  </div>
                  <span className="recent-assignee">{row.assignee_name ? `Assigned to ${row.assignee_name}` : "Unassigned"}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
