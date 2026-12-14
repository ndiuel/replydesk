import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  BarChart3,
  Clock3,
  Gauge,
  MessageSquareText,
  Smile,
  Star,
  TrendingDown,
  UsersRound,
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, AreaChart, Area } from "recharts";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { Avatar, ChannelIcon, ChannelTag, EmptyState, ErrorState, LoadingBlock, StatDelta } from "../components/ui";
import { CHANNEL_COLORS, ChartEmpty, ChartLegend, ChartTooltip, chartAxisProps, chartGridProps } from "../components/charts";
import { channelLabel, formatMinutes, formatNumber, formatPercent, roleLabel, titleCase } from "../lib/format";

const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "all", label: "All time" },
];
const CHANNELS = ["email", "whatsapp", "website"] as const;

export default function AnalyticsPage() {
  const { workspace } = useAuth();
  const [range, setRange] = useState("30d");

  const analyticsQuery = useQuery<any>({
    queryKey: ["analytics", workspace?.id, range],
    queryFn: () => api(`/analytics?range=${range}`),
    enabled: Boolean(workspace),
  });

  const data = analyticsQuery.data;
  const kpis = data?.kpis;
  const deltas = data?.deltas;

  if (analyticsQuery.isLoading && !data) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <span className="eyebrow">Analytics</span>
            <h1 className="page-title">Measuring the whole desk…</h1>
            <p className="page-sub">Response times, resolution, sentiment and team performance.</p>
          </div>
        </div>
        <div className="card"><LoadingBlock rows={7} label="Loading analytics" /></div>
      </div>
    );
  }

  if (analyticsQuery.isError && !data) {
    return (
      <div className="page">
        <div className="page-head">
          <div>
            <span className="eyebrow">Analytics</span>
            <h1 className="page-title">Analytics</h1>
          </div>
        </div>
        <ErrorState message={errorMessage(analyticsQuery.error)} onRetry={() => analyticsQuery.refetch()} />
      </div>
    );
  }

  const total = kpis?.total ?? 0;
  const volumeByChannel = data?.volumeByChannel ?? [];
  const responseBuckets: any[] = data?.responseBuckets ?? [];
  const csatDistribution: any[] = data?.csatDistribution ?? [];
  const team: any[] = data?.team ?? [];
  const heatmap = data?.heatmap;
  const channelPerformance: any[] = data?.channelPerformance ?? [];
  const sentimentSeries: any[] = data?.sentimentSeries ?? [];
  const maxBucket = Math.max(1, ...responseBuckets.map((b) => b.count));
  const maxCsat = Math.max(1, ...csatDistribution.map((c) => c.count));
  const maxHeat = Math.max(1, ...((heatmap?.matrix || []).flat() as number[]));
  const channelPerfByKey = Object.fromEntries(channelPerformance.map((c) => [c.channel, c]));

  const kpiCards = [
    {
      label: "Conversations",
      value: formatNumber(total),
      icon: MessageSquareText,
      tone: "pine",
      delta: <StatDelta value={deltas?.totalPct} />,
      foot: `${data?.rangeLabel} · vs previous period`,
    },
    {
      label: "Resolution rate",
      value: `${kpis?.resolutionRate ?? 0}%`,
      icon: Gauge,
      tone: "indigo",
      delta: <StatDelta value={deltas?.resolutionPts} points />,
      foot: `${kpis?.resolved ?? 0} of ${total} resolved`,
    },
    {
      label: "Avg. first response",
      value: formatMinutes(kpis?.avgResponseMinutes),
      icon: Clock3,
      tone: "gold",
      delta: <StatDelta value={deltas?.responsePct} invert />,
      foot: "Lower is better · vs previous period",
    },
    {
      label: "Customer satisfaction",
      value: kpis?.csatAvg != null ? `${Number(kpis.csatAvg).toFixed(2)}` : "—",
      suffix: kpis?.csatAvg != null ? "/ 5" : "",
      icon: Smile,
      tone: "rose",
      delta: <span className="delta delta-flat">{kpis?.ratedCount ?? 0} rating{kpis?.ratedCount === 1 ? "" : "s"}</span>,
      foot: "From resolved conversations with a rating",
    },
    {
      label: "Negative sentiment",
      value: `${kpis?.negativeShare ?? 0}%`,
      icon: TrendingDown,
      tone: "coral",
      delta: <StatDelta value={deltas?.negativePts} points invert />,
      foot: "Share of negative or mixed conversations",
    },
  ];

  return (
    <div className="page page-analytics">
      <div className="page-head">
        <div>
          <span className="eyebrow">Analytics</span>
          <h1 className="page-title">The health of your customer desk</h1>
          <p className="page-sub">Every number is computed from stored conversations, messages, first-response timestamps and customer ratings in {workspace?.name}.</p>
        </div>
        <div className="page-actions">
          <div className="segmented" role="group" aria-label="Analytics time range">
            {RANGES.map((r) => (
              <button key={r.key} type="button" className={range === r.key ? "is-active" : ""} onClick={() => setRange(r.key)} aria-pressed={range === r.key}>
                {r.label}
              </button>
            ))}
          </div>
          <Link to="/app/pain-radar" className="btn btn-secondary"><BarChart3 size={15} /> Pain Radar</Link>
        </div>
      </div>

      {total === 0 ? (
        <div className="card">
          <EmptyState
            icon={<BarChart3 size={24} />}
            title={`No conversations in ${data?.rangeLabel?.toLowerCase()}`}
            description="Switch to a wider time range, or start a live chat to see response times, sentiment and resolution metrics fill in."
            action={<div className="radar-empty-actions"><button type="button" className="btn btn-primary" onClick={() => setRange("all")}>View all time</button><Link to="/app/integrations" className="btn btn-secondary">Open Integrations <ArrowRight size={14} /></Link></div>}
          />
        </div>
      ) : (
        <>
          <div className="stat-grid stat-grid-5">
            {kpiCards.map((kpi, i) => {
              const Icon = kpi.icon;
              return (
                <div className={`stat-card stat-tone-${kpi.tone} animate-in`} key={kpi.label} style={{ animationDelay: `${i * 40}ms` }}>
                  <div className="stat-top">
                    <span className="stat-label">{kpi.label}</span>
                    <span className="stat-icon"><Icon size={17} /></span>
                  </div>
                  <div className="stat-value">{kpi.value}{kpi.suffix && <span className="stat-suffix">{kpi.suffix}</span>}</div>
                  <div className="stat-bottom">{kpi.delta}</div>
                  <div className="stat-foot">{kpi.foot}</div>
                </div>
              );
            })}
          </div>

          <div className="analytics-grid analytics-grid-a">
            <section className="card chart-card">
              <div className="card-head">
                <div>
                  <h2>Volume by channel</h2>
                  <p>Stacked conversations per period, split by how customers reached you.</p>
                </div>
              </div>
              {volumeByChannel.every((d: any) => d.email + d.whatsapp + d.website === 0) ? (
                <ChartEmpty>No volume in this period.</ChartEmpty>
              ) : (
                <>
                  <div className="chart-legend-row">
                    <ChartLegend items={CHANNELS.map((ch) => ({ label: channelLabel(ch), color: CHANNEL_COLORS[ch] }))} />
                  </div>
                  <div className="chart-box chart-box-lg">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={volumeByChannel} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barCategoryGap="24%">
                        <CartesianGrid {...chartGridProps} />
                        <XAxis dataKey="label" {...chartAxisProps} interval="preserveStartEnd" minTickGap={26} />
                        <YAxis {...chartAxisProps} allowDecimals={false} width={42} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--surface-2)", opacity: 0.55 }} />
                        {CHANNELS.map((ch, idx) => (
                          <Bar key={ch} dataKey={ch} name={channelLabel(ch)} stackId="channels" fill={CHANNEL_COLORS[ch]} radius={idx === CHANNELS.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} maxBarSize={30} />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h2>First response time</h2>
                  <p>How quickly an agent sent the first reply after a conversation started.</p>
                </div>
              </div>
              <div className="bucket-list">
                {responseBuckets.map((b: any) => (
                  <div className="bucket-row" key={b.label}>
                    <div className="bucket-top">
                      <span>{b.label}</span>
                      <strong>{b.count}</strong>
                    </div>
                    <div className="bucket-bar"><span style={{ width: `${b.count === 0 ? 0 : Math.max(6, Math.round((b.count / maxBucket) * 100))}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="analytics-note">
                <Clock3 size={15} />
                <span>Average first response: <strong>{formatMinutes(kpis?.avgResponseMinutes)}</strong> across {total} conversation{total === 1 ? "" : "s"}.</span>
              </div>
            </section>
          </div>

          <div className="analytics-grid analytics-grid-b">
            <section className="card chart-card">
              <div className="card-head">
                <div>
                  <h2>Sentiment trend</h2>
                  <p>How the emotional tone of incoming conversations is moving over time.</p>
                </div>
              </div>
              {sentimentSeries.every((s: any) => s.positive + s.neutral + s.negative === 0) ? (
                <ChartEmpty>No sentiment data yet.</ChartEmpty>
              ) : (
                <>
                  <div className="chart-legend-row">
                    <ChartLegend items={[{ label: "Positive", color: "var(--chart-5)" }, { label: "Neutral", color: "var(--chart-4)" }, { label: "Negative / mixed", color: "var(--chart-2)" }]} />
                  </div>
                  <div className="chart-box chart-box-md">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={sentimentSeries} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="anPos" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.5} /><stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0.06} /></linearGradient>
                          <linearGradient id="anNeu" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-4)" stopOpacity={0.4} /><stop offset="100%" stopColor="var(--chart-4)" stopOpacity={0.05} /></linearGradient>
                          <linearGradient id="anNeg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.5} /><stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.06} /></linearGradient>
                        </defs>
                        <CartesianGrid {...chartGridProps} />
                        <XAxis dataKey="label" {...chartAxisProps} interval="preserveStartEnd" minTickGap={28} />
                        <YAxis {...chartAxisProps} allowDecimals={false} width={42} />
                        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 4" }} />
                        <Area type="monotone" dataKey="positive" name="Positive" stackId="s" stroke="var(--chart-5)" strokeWidth={2} fill="url(#anPos)" />
                        <Area type="monotone" dataKey="neutral" name="Neutral" stackId="s" stroke="var(--chart-4)" strokeWidth={2} fill="url(#anNeu)" />
                        <Area type="monotone" dataKey="negative" name="Negative" stackId="s" stroke="var(--chart-2)" strokeWidth={2} fill="url(#anNeg)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Customer satisfaction</h2>
                  <p>Ratings captured after conversations are resolved.</p>
                </div>
              </div>
              <div className="csat-summary">
                <div className="csat-big">
                  <strong>{kpis?.csatAvg != null ? Number(kpis.csatAvg).toFixed(2) : "—"}</strong>
                  <span>/ 5 average</span>
                </div>
                <div className="csat-stars" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={18} fill={kpis?.csatAvg != null && n <= Math.round(Number(kpis.csatAvg)) ? "var(--chart-3)" : "transparent"} color={kpis?.csatAvg != null && n <= Math.round(Number(kpis.csatAvg)) ? "var(--chart-3)" : "var(--border-strong)"} />
                  ))}
                  <span>{kpis?.ratedCount ?? 0} rating{kpis?.ratedCount === 1 ? "" : "s"}</span>
                </div>
              </div>
              <div className="csat-bars">
                {csatDistribution.map((c: any) => (
                  <div className="csat-row" key={c.score}>
                    <span className="csat-score-label">{c.score} <Star size={11} aria-hidden /></span>
                    <div className="csat-bar"><span style={{ width: `${c.count === 0 ? 0 : Math.max(5, Math.round((c.count / maxCsat) * 100))}%` }} /></div>
                    <strong>{c.count}</strong>
                  </div>
                ))}
              </div>
              {!kpis?.ratedCount && <p className="muted-small">Ratings appear here once resolved conversations include a CSAT score. The demo workspace includes realistic ratings on resolved threads.</p>}
            </section>
          </div>

          <div className="analytics-grid analytics-grid-b">
            <section className="card">
              <div className="card-head">
                <div>
                  <h2>Team performance</h2>
                  <p>Workload and outcomes for everyone assigned to conversations in this period.</p>
                </div>
                <span className="subtle-chip"><UsersRound size={13} /> {team.length} member{team.length === 1 ? "" : "s"}</span>
              </div>
              <div className="table-wrap">
                <table className="table team-perf-table">
                  <thead>
                    <tr>
                      <th>Team member</th>
                      <th className="num">Assigned</th>
                      <th className="num">Open</th>
                      <th className="num">Resolved</th>
                      <th className="num">Avg. response</th>
                      <th className="num">CSAT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.map((m: any) => (
                      <tr key={m.id}>
                        <td>
                          <div className="team-perf-person">
                            <Avatar name={m.name} color={m.avatar_color} size={32} />
                            <div>
                              <strong>{m.name}</strong>
                              <span>{roleLabel(m.role)}</span>
                            </div>
                          </div>
                        </td>
                        <td className="num"><strong>{m.assigned}</strong></td>
                        <td className="num">{m.open_assigned > 0 ? <span className="open-count-note">{m.open_assigned}</span> : 0}</td>
                        <td className="num">{m.resolved}</td>
                        <td className="num">{m.avg_response_minutes != null ? formatMinutes(m.avg_response_minutes) : "—"}</td>
                        <td className="num">{m.csat_avg != null ? `${Number(m.csat_avg).toFixed(1)}` : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card heatmap-card">
              <div className="card-head">
                <div>
                  <h2>When customers write</h2>
                  <p>Customer messages by weekday and 4-hour block ({heatmap?.timezone || "workspace time"}).</p>
                </div>
                <span className="subtle-chip"><Activity size={13} /> Busiest: {(() => { let best = { day: "", slot: "", count: 0 }; (heatmap?.matrix || []).forEach((row: number[], di: number) => row.forEach((count, si) => { if (count > best.count) best = { day: heatmap.dayLabels[di], slot: heatmap.slotLabels[si], count }; })); return best.count ? `${best.day} ${best.slot}` : "—"; })()}</span>
              </div>
              <div className="heatmap">
                <div className="heatmap-row heatmap-head">
                  <span className="heatmap-day" />
                  {(heatmap?.slotLabels || []).map((s: string) => <span className="heatmap-slot" key={s}>{s}</span>)}
                </div>
                {(heatmap?.dayLabels || []).map((day: string, di: number) => (
                  <div className="heatmap-row" key={day}>
                    <span className="heatmap-day">{day}</span>
                    {(heatmap?.slotLabels || []).map((slot: string, si: number) => {
                      const count = heatmap.matrix[di]?.[si] ?? 0;
                      const intensity = count / maxHeat;
                      return (
                        <span
                          key={slot}
                          className={`heatmap-cell ${count ? "has-value" : ""} ${intensity > 0.62 ? "is-hot" : ""}`}
                          style={count ? { background: `color-mix(in srgb, var(--chart-1) ${18 + intensity * 74}%, var(--surface))` } : undefined}
                          title={`${day} ${slot}: ${count} customer message${count === 1 ? "" : "s"}`}
                        >
                          {count || ""}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
              <div className="heatmap-legend"><span>Fewer</span><i /><i /><i /><i /><span>More customer messages</span></div>
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <div>
                <h2>Channel performance</h2>
                <p>Resolution, speed and satisfaction side by side.</p>
              </div>
            </div>
            <div className="channel-perf-grid">
              {CHANNELS.map((ch) => {
                const perf = channelPerfByKey[ch] || { channel: ch, total: 0, resolved: 0, resolutionRate: 0, avgResponseMinutes: null, csatAvg: null };
                return (
                  <div className="channel-perf-card" key={ch}>
                    <div className="channel-perf-head">
                      <ChannelTag channel={ch} />
                      <span>{perf.total} conversation{perf.total === 1 ? "" : "s"}</span>
                    </div>
                    <div className="channel-perf-metric">
                      <div><span>Resolution rate</span><strong>{perf.resolutionRate}%</strong></div>
                      <div className="channel-perf-bar"><span style={{ width: `${perf.resolutionRate}%`, background: CHANNEL_COLORS[ch] }} /></div>
                    </div>
                    <div className="channel-perf-stats">
                      <div><span>Avg. first response</span><strong>{formatMinutes(perf.avgResponseMinutes)}</strong></div>
                      <div><span>CSAT</span><strong>{perf.csatAvg != null ? `${Number(perf.csatAvg).toFixed(1)}/5` : "—"}</strong></div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
