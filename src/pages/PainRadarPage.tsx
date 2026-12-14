import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  Clock3,
  Lightbulb,
  MessageSquareQuote,
  MessagesSquare,
  PackageSearch,
  Quote,
  Radar,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { api, errorMessage, triggerScan } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ChannelIcon, EmptyState, ErrorState, LoadingBlock, Spinner, TrendBadge } from "../components/ui";
import { ChartEmpty, ChartLegend, ChartTooltip, chartAxisProps, chartGridProps } from "../components/charts";
import { channelLabel, formatDateTime, formatRelative, formatShortDate, titleCase } from "../lib/format";

const RANGES = [
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "all", label: "All time" },
];

const STEPS = [
  { key: "analyzing", label: "Read threads" },
  { key: "clustering", label: "Group issues" },
  { key: "done", label: "Build report" },
];

function stepIndex(stage?: string): number {
  if (stage === "queued") return 0;
  if (stage === "analyzing" || stage === "running") return 0;
  if (stage === "clustering") return 1;
  if (stage === "done" || stage === "failed") return 2;
  return 0;
}

export default function PainRadarPage() {
  const { workspace, workspaceId, role } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canWrite = role !== "viewer";
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRange = searchParams.get("range");
  const range = rawRange === "7d" || rawRange === "30d" || rawRange === "90d" || rawRange === "all" ? rawRange : "30d";
  const issueParam = searchParams.get("issue") || "";

  const [scanning, setScanning] = useState(false);
  const [startingScan, setStartingScan] = useState(false);
  const [job, setJob] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const pollTokenRef = useRef(0);
  const mountedRef = useRef(true);

  const radarQuery = useQuery<any>({
    queryKey: ["pain-radar", workspaceId, range],
    queryFn: () => api(`/pain-radar?range=${range}`),
    enabled: Boolean(workspaceId),
    placeholderData: (prev: any) => prev,
  });

  const data = radarQuery.data;
  const painPoints: any[] = data?.painPoints ?? [];
  const selected = useMemo(() => painPoints.find((p) => p.key === issueParam) || painPoints[0] || null, [painPoints, issueParam]);
  const analytics = data?.analytics;

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    setSearchParams(next, { replace: true });
  };

  const setRange = (next: string) => {
    updateParams({ range: next, issue: null });
  };

  const selectIssue = (key: string) => {
    updateParams({ issue: key });
  };

  const invalidateAll = useCallback(() => {
    for (const key of [["pain-radar"], ["overview"], ["conversations"], ["inbox-counts"], ["analytics"], ["customers"]]) {
      queryClient.invalidateQueries({ queryKey: key });
    }
  }, [queryClient]);

  const pollJob = useCallback(
    async (startedAt: number) => {
      const token = ++pollTokenRef.current;
      const deadline = Date.now() + 6 * 60 * 1000;
      while (mountedRef.current && token === pollTokenRef.current && Date.now() < deadline) {
        await new Promise((r) => window.setTimeout(r, 1800));
        if (!mountedRef.current || token !== pollTokenRef.current) return;
        try {
          const res = await api<any>("/pain-radar/scan");
          if (!mountedRef.current || token !== pollTokenRef.current) return;
          const latest = res.job;
          if (!latest) continue;
          if (new Date(latest.created_at).getTime() < startedAt - 4000) continue; // job row not inserted yet
          setJob(latest);
          if (latest.status === "completed" || latest.status === "failed") {
            setScanning(false);
            invalidateAll();
            if (latest.status === "failed") {
              const message = latest.error || latest.message || "The AI scan failed. Check Netlify AI Gateway and try again.";
              setAiError(message);
              toast(message, "error");
            } else {
              toast(latest.message || "AI scan completed — Pain Radar is updated.", "success");
              if (latest.failed > 0) toast(`${latest.failed} step${latest.failed === 1 ? "" : "s"} failed during the scan. Showing the latest successful results.`, "info");
            }
            return;
          }
        } catch {
          // Transient polling failure: keep trying until deadline.
        }
      }
      if (mountedRef.current && token === pollTokenRef.current) {
        setScanning(false);
        toast("The AI scan is taking longer than expected. Check back in a moment.", "info");
      }
    },
    [invalidateAll, toast],
  );

  // Resume polling if a scan is already running when the page opens.
  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const res = await api<any>("/pain-radar/scan");
        if (cancelled || !res.job) return;
        setJob(res.job);
        if (res.job.status === "queued" || res.job.status === "running") {
          setScanning(true);
          void pollJob(new Date(res.job.created_at).getTime() - 1000);
        }
      } catch {
        /* no job yet */
      }
    })();
    return () => {
      cancelled = true;
      mountedRef.current = false;
      pollTokenRef.current++;
    };
  }, [workspaceId, pollJob]);

  const startScan = async (rangesOverride?: string[]) => {
    if (!canWrite || scanning || startingScan) return;
    setAiError(null);
    setStartingScan(true);
    setJob(null);
    const startedAt = Date.now();
    try {
      await triggerScan(rangesOverride ?? Array.from(new Set([range, "30d", "7d"])));
      setScanning(true);
      toast(
        rangesOverride
          ? `Refreshing Pain Radar for ${rangesOverride[0] === "30d" ? "the last 30 days" : rangesOverride[0] === "7d" ? "the last 7 days" : rangesOverride[0] === "90d" ? "the last 90 days" : "all time"} in the background…`
          : "AI deep scan started in the background. You can keep working — progress appears here.",
        "info",
      );
      void pollJob(startedAt);
    } catch (err) {
      const message = errorMessage(err);
      setAiError(message);
      toast(message, "error");
    } finally {
      setStartingScan(false);
      setRefreshing(false);
    }
  };

  const refreshRange = async () => {
    if (!canWrite || refreshing || scanning || startingScan) return;
    setRefreshing(true);
    await startScan([range]);
  };

  // ---------- loading / error ----------
  if (radarQuery.isLoading && !data) {
    return (
      <div className="page page-radar">
        <div className="page-head">
          <div>
            <span className="eyebrow">Customer Pain Radar</span>
            <h1 className="page-title">Reading between the lines…</h1>
            <p className="page-sub">Clustering stored conversations into the issues behind them.</p>
          </div>
        </div>
        <div className="radar-kpis">
          {Array.from({ length: 4 }).map((_, i) => (
            <div className="card radar-kpi" key={i}><LoadingBlock rows={1} label="Loading signal" /></div>
          ))}
        </div>
        <div className="card"><LoadingBlock rows={6} label="Loading Pain Radar" /></div>
      </div>
    );
  }

  if (radarQuery.isError && !data) {
    return (
      <div className="page page-radar">
        <div className="page-head">
          <div>
            <span className="eyebrow">Customer Pain Radar</span>
            <h1 className="page-title">Pain Radar</h1>
          </div>
        </div>
        <ErrorState message={errorMessage(radarQuery.error)} onRetry={() => radarQuery.refetch()} />
      </div>
    );
  }

  const isAi = data?.mode === "ai";
  const total = analytics?.conversationCount ?? 0;
  const sentiment = analytics?.sentimentDistribution ?? { positive: 0, neutral: 0, negative: 0, mixed: 0 };
  const negCount = (sentiment.negative || 0) + (sentiment.mixed || 0);
  const maxCount = Math.max(1, ...painPoints.map((p) => p.occurrenceCount));
  const sentimentSeries = (analytics?.series || []).map((s: any) => ({ label: s.label, Positive: s.positive, Neutral: s.neutral, Negative: s.negative }));
  const topIssue = painPoints[0];
  const selectedEvidence: any[] = selected?.evidence || [];
  const recommendedActions: any[] = data?.recommendedActions || [];
  const requestedItems: any[] = data?.requestedItems || [];
  const emergingNeeds: any[] = data?.emergingNeeds || [];
  const commonQuestions: any[] = data?.commonQuestions || [];
  const scanProgress = job && job.total > 0 ? Math.min(100, Math.round(((job.processed + job.failed) / job.total) * 100)) : scanning ? 4 : 0;
  const currentStep = stepIndex(job?.stage);
  const showScanBanner = scanning || (job && (job.status === "queued" || job.status === "running"));

  return (
    <div className="page page-radar">
      <div className="page-head">
        <div>
          <span className="eyebrow">Customer Pain Radar</span>
          <h1 className="page-title">What are your customers really telling you?</h1>
          <p className="page-sub">Recurring complaints, rising issues and the products people keep asking for — grouped from real conversations in {workspace?.name}.</p>
        </div>
        <div className="page-actions">
          <div className="segmented" role="group" aria-label="Pain Radar time range">
            {RANGES.map((r) => (
              <button key={r.key} type="button" className={range === r.key ? "is-active" : ""} onClick={() => setRange(r.key)} aria-pressed={range === r.key}>
                {r.label}
              </button>
            ))}
          </div>
          {canWrite && (
            <>
              <button type="button" className="btn btn-secondary" onClick={refreshRange} disabled={refreshing || startingScan || scanning || total === 0} title="Re-run AI grouping for the selected range in the background">
                {refreshing ? <Spinner size={15} /> : <RefreshCw size={15} />} {refreshing ? "Starting…" : "Refresh range"}
              </button>
              <button type="button" className="btn btn-accent" onClick={() => startScan()} disabled={scanning || startingScan || total === 0} title="Analyse every conversation with AI, then rebuild Pain Radar">
                {scanning || startingScan ? <Spinner size={15} /> : <Sparkles size={15} />} {scanning ? "AI scan running…" : startingScan ? "Starting…" : "Run AI scan"}
              </button>
            </>
          )}
        </div>
      </div>

      {!canWrite && (
        <div className="readonly-banner"><CircleAlert size={15} /> You have view-only access. AI scans and range refreshes require an Agent, Admin or Owner role.</div>
      )}

      {showScanBanner && (
        <div className="scan-banner" role="status" aria-live="polite">
          <div className="scan-banner-icon"><Radar size={22} /></div>
          <div className="scan-banner-main">
            <div className="scan-banner-top">
              <strong>{job?.message || "Queued for AI scan…"}</strong>
              <span>{job && job.total > 0 ? `${job.processed + job.failed}/${job.total} steps · ${scanProgress}%` : "Starting background function…"}</span>
            </div>
            <div className="scan-progress"><span style={{ width: `${Math.max(3, scanProgress)}%` }} /></div>
            <div className="scan-steps">
              {STEPS.map((s, i) => (
                <span key={s.key} className={`scan-step ${i < currentStep ? "is-done" : i === currentStep ? "is-current" : ""}`}>
                  {i < currentStep ? <CheckCircle2 size={13} /> : <span className="scan-step-dot" />} {s.label}
                </span>
              ))}
              <span className="scan-step-note">Runs in a Netlify Background Function · safe to leave this page</span>
            </div>
          </div>
        </div>
      )}

      {aiError && (
        <div className="inline-alert inline-alert-error" role="alert">
          <CircleAlert size={16} />
          <div>
            <strong>AI request didn't complete</strong>
            <span>{aiError}</span>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAiError(null)}>Dismiss</button>
        </div>
      )}

      <div className="radar-kpis">
        <div className="card radar-kpi">
          <div className="radar-kpi-top"><span>Issues detected</span><span className="radar-kpi-icon kpi-coral"><Radar size={16} /></span></div>
          <strong>{painPoints.length}</strong>
          <small>{topIssue ? `${topIssue.occurrenceCount} conversations on “${topIssue.title}”` : "No recurring issues found yet"}</small>
        </div>
        <div className="card radar-kpi">
          <div className="radar-kpi-top"><span>Conversations analysed</span><span className="radar-kpi-icon kpi-pine"><MessagesSquare size={16} /></span></div>
          <strong>{total}</strong>
          <small>{analytics?.previousConversationCount ? `vs ${analytics.previousConversationCount} in previous period` : data?.rangeLabel}</small>
        </div>
        <div className="card radar-kpi">
          <div className="radar-kpi-top"><span>Negative or mixed</span><span className="radar-kpi-icon kpi-gold"><Activity size={16} /></span></div>
          <strong>{analytics?.negativeShare ?? 0}%</strong>
          <small>{negCount} of {total} conversations carry friction</small>
        </div>
        <div className="card radar-kpi">
          <div className="radar-kpi-top"><span>Unresolved &amp; high priority</span><span className="radar-kpi-icon kpi-indigo"><CircleAlert size={16} /></span></div>
          <strong>{analytics?.unresolvedHighPriority ?? 0}</strong>
          <small>Still open and waiting on the team</small>
        </div>
      </div>

      {total === 0 ? (
        <div className="card radar-empty-card">
          <EmptyState
            icon={<Radar size={24} />}
            title={`No conversations in ${data?.rangeLabel?.toLowerCase()}`}
            description="Switch to a wider time range, or share your live chat link so customers can start new conversations."
            action={
              <div className="radar-empty-actions">
                <button type="button" className="btn btn-primary" onClick={() => setRange("all")}>View all time</button>
                <Link to="/app/integrations" className="btn btn-secondary">Get your chat link <ArrowRight size={14} /></Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          <div className="radar-top-grid">
            <section className={`radar-narrative ${isAi ? "is-ai" : ""}`}>
              <div className="radar-narrative-rings" aria-hidden="true"><span /><span /><span /></div>
              <div className="radar-narrative-head">
                <span className={`mode-pill mode-pill-on-dark ${isAi ? "mode-pill-ai" : ""}`}>
                  {isAi ? <><Bot size={13} /> AI-grouped report</> : <><Activity size={13} /> Baseline clustering</>}
                </span>
                <span className="radar-narrative-range">{data?.rangeLabel}</span>
              </div>
              <h2>{data?.headline}</h2>
              <p>{data?.summary}</p>
              <div className="radar-narrative-meta">
                {isAi ? (
                  <>
                    <span><Sparkles size={13} /> Netlify AI Gateway{data?.model ? ` · ${data.model}` : ""}</span>
                    <span><Clock3 size={13} /> Generated {data?.generatedAt ? formatDateTime(data.generatedAt) : "just now"}</span>
                    <span><MessagesSquare size={13} /> {analytics?.aiAnalyzedCount ?? 0} threads AI-analysed</span>
                  </>
                ) : (
                  <>
                    <span><Activity size={13} /> Deterministic keyword clustering over {total} stored conversation{total === 1 ? "" : "s"}</span>
                    <span><Sparkles size={13} /> Run the AI scan to group by meaning and get tailored recommendations</span>
                  </>
                )}
              </div>
              {data?.staleCount > 0 && (
                <div className="radar-stale">
                  <span>{data.staleCount} new conversation{data.staleCount === 1 ? "" : "s"} arrived since this report.</span>
                  {canWrite && (
                    <button type="button" className="btn btn-light btn-sm" onClick={refreshRange} disabled={refreshing || scanning || startingScan}>
                      {refreshing || scanning || startingScan ? <Spinner size={14} /> : <RefreshCw size={14} />} Refresh {data.rangeLabel?.toLowerCase()}
                    </button>
                  )}
                </div>
              )}
              {!isAi && canWrite && (
                <div className="radar-narrative-cta">
                  <button type="button" className="btn btn-light" onClick={() => startScan()} disabled={scanning || startingScan}>
                    {scanning || startingScan ? <Spinner size={15} /> : <Sparkles size={15} />} {scanning ? "AI scan running…" : "Run AI scan for deeper grouping"}
                  </button>
                  <span className="radar-narrative-hint">Uses Netlify AI Gateway · runs in the background</span>
                </div>
              )}
            </section>

            <section className="card radar-sentiment-card">
              <div className="card-head">
                <div>
                  <h2>Sentiment mix</h2>
                  <p>How customers sound across {total} conversation{total === 1 ? "" : "s"}.</p>
                </div>
              </div>
              <div className="sentiment-bar" role="img" aria-label="Sentiment distribution">
                {sentiment.positive > 0 && <span className="sent-positive" style={{ width: `${(sentiment.positive / total) * 100}%` }} />}
                {sentiment.neutral > 0 && <span className="sent-neutral" style={{ width: `${(sentiment.neutral / total) * 100}%` }} />}
                {sentiment.mixed > 0 && <span className="sent-mixed" style={{ width: `${(sentiment.mixed / total) * 100}%` }} />}
                {sentiment.negative > 0 && <span className="sent-negative" style={{ width: `${(sentiment.negative / total) * 100}%` }} />}
              </div>
              <div className="sentiment-legend">
                <div><span className="sent-dot sent-dot-positive" /><strong>{sentiment.positive}</strong><small>Positive</small></div>
                <div><span className="sent-dot sent-dot-neutral" /><strong>{sentiment.neutral}</strong><small>Neutral</small></div>
                <div><span className="sent-dot sent-dot-mixed" /><strong>{sentiment.mixed}</strong><small>Mixed</small></div>
                <div><span className="sent-dot sent-dot-negative" /><strong>{sentiment.negative}</strong><small>Negative</small></div>
              </div>
              <div className="radar-sentiment-divider" />
              <div className="radar-urgency-note">
                <div className="radar-urgency-icon"><Target size={17} /></div>
                <div>
                  <strong>Focus signal</strong>
                  <p>
                    {topIssue
                      ? `${topIssue.title} accounts for ${Math.round((topIssue.occurrenceCount / Math.max(1, total)) * 100)}% of conversations in this period.`
                      : "No single recurring complaint dominates this period."}
                  </p>
                </div>
              </div>
            </section>
          </div>

          <div className="radar-main-grid">
            <section className="card radar-frequency-card">
              <div className="card-head">
                <div>
                  <h2>Complaint frequency</h2>
                  <p>One bar per issue group. Select an issue to see its evidence and recommended fix.</p>
                </div>
                <span className="subtle-chip"><MessagesSquare size={13} /> {total} conversations</span>
              </div>
              {painPoints.length === 0 ? (
                <EmptyState compact icon={<CheckCircle2 size={20} />} title="No recurring complaints in this period" description="Conversations here look like general enquiries. Try a wider range or run the AI scan." />
              ) : (
                <div className="freq-list">
                  {painPoints.map((p, idx) => {
                    const active = selected?.key === p.key;
                    const width = Math.max(5, Math.round((p.occurrenceCount / maxCount) * 100));
                    return (
                      <button type="button" key={p.key} className={`freq-row ${active ? "is-active" : ""}`} onClick={() => selectIssue(p.key)} aria-pressed={active}>
                        <div className="freq-top">
                          <div className="freq-title">
                            <span className={`freq-rank freq-rank-${Math.min(idx, 3)}`}>{String(idx + 1).padStart(2, "0")}</span>
                            <div>
                              <strong>{p.title}</strong>
                              <span className="freq-meta">{p.category} · <span className={`severity-text severity-${p.severity}`}>{titleCase(p.severity)} severity</span></span>
                            </div>
                          </div>
                          <div className="freq-numbers">
                            <div className="freq-count"><strong>{p.occurrenceCount}</strong><span>conversation{p.occurrenceCount === 1 ? "" : "s"}</span></div>
                            <TrendBadge trend={p.trend} pct={p.growthPct} />
                            <ChevronRight size={16} className="freq-chevron" aria-hidden />
                          </div>
                        </div>
                        <div className="freq-bar"><span className={`freq-fill freq-fill-${Math.min(idx, 3)}`} style={{ width: `${width}%` }} /></div>
                        <div className="freq-foot">
                          <span>{Math.round((p.occurrenceCount / Math.max(1, total)) * 100)}% of conversations in this period</span>
                          <span>{p.trend === "new" ? "No matching issue last period" : p.previousCount != null ? `${p.previousCount} in previous period` : ""}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card radar-trend-card">
              <div className="card-head">
                <div>
                  <h2>Sentiment over time</h2>
                  <p>Conversations per period, split by customer sentiment.</p>
                </div>
              </div>
              {sentimentSeries.every((s: any) => s.Positive + s.Neutral + s.Negative === 0) ? (
                <ChartEmpty>No conversations in this period yet.</ChartEmpty>
              ) : (
                <>
                  <div className="chart-legend-row">
                    <ChartLegend items={[{ label: "Positive", color: "var(--chart-5)" }, { label: "Neutral", color: "var(--chart-4)" }, { label: "Negative / mixed", color: "var(--chart-2)" }]} />
                  </div>
                  <div className="chart-box chart-box-md">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={sentimentSeries} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gradPos" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-5)" stopOpacity={0.55} /><stop offset="100%" stopColor="var(--chart-5)" stopOpacity={0.08} /></linearGradient>
                          <linearGradient id="gradNeu" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-4)" stopOpacity={0.4} /><stop offset="100%" stopColor="var(--chart-4)" stopOpacity={0.05} /></linearGradient>
                          <linearGradient id="gradNeg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.55} /><stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0.08} /></linearGradient>
                        </defs>
                        <CartesianGrid {...chartGridProps} />
                        <XAxis dataKey="label" {...chartAxisProps} interval="preserveStartEnd" minTickGap={26} />
                        <YAxis {...chartAxisProps} allowDecimals={false} width={42} />
                        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border-strong)", strokeDasharray: "3 4" }} />
                        <Area type="monotone" dataKey="Positive" stackId="1" stroke="var(--chart-5)" strokeWidth={2} fill="url(#gradPos)" />
                        <Area type="monotone" dataKey="Neutral" stackId="1" stroke="var(--chart-4)" strokeWidth={2} fill="url(#gradNeu)" />
                        <Area type="monotone" dataKey="Negative" stackId="1" stroke="var(--chart-2)" strokeWidth={2} fill="url(#gradNeg)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}
              <div className="radar-trend-foot">
                <div><span>Peak negative period</span><strong>{(() => { const peak = sentimentSeries.reduce((best: any, s: any) => (s.Negative > (best?.Negative ?? -1) ? s : best), null); return peak && peak.Negative > 0 ? `${peak.label} · ${peak.Negative} conversation${peak.Negative === 1 ? "" : "s"}` : "No negative conversations"; })()}</strong></div>
                <div><span>Channels in view</span><strong>{Object.entries(analytics?.channelDistribution || {}).filter(([, v]) => Number(v) > 0).map(([k, v]) => `${channelLabel(k)} ${v}`).join(" · ") || "—"}</strong></div>
              </div>
            </section>
          </div>

          {painPoints.length > 0 && selected && (
            <div className="radar-deep-grid">
              <section className="card radar-deep-card">
                <div className="card-head">
                  <div>
                    <span className="card-kicker"><MessageSquareQuote size={13} /> Issue deep dive</span>
                    <h2>{selected.title}</h2>
                  </div>
                  <span className={`severity-pill severity-pill-${selected.severity}`}>{titleCase(selected.severity)} severity</span>
                </div>
                <p className="radar-deep-desc">{selected.description}</p>
                <div className="radar-deep-stats">
                  <div><strong>{selected.occurrenceCount}</strong><span>conversations this period</span></div>
                  <div><strong>{selected.previousCount ?? 0}</strong><span>in previous period</span></div>
                  <div><strong>{selected.growthPct != null ? `${selected.growthPct > 0 ? "+" : ""}${selected.growthPct}%` : selected.trend === "new" ? "New" : "—"}</strong><span>change vs previous</span></div>
                  <div><strong>{Math.round((selected.occurrenceCount / Math.max(1, total)) * 100)}%</strong><span>of all conversations</span></div>
                </div>
                <div className="radar-action-box">
                  <div className="radar-action-icon"><Lightbulb size={17} /></div>
                  <div>
                    <span>Recommended action</span>
                    <p>{selected.recommendedAction}</p>
                  </div>
                </div>
                <div className="radar-evidence-head">
                  <h3>Evidence from anonymized conversations</h3>
                  <span>{selectedEvidence.length} quote{selectedEvidence.length === 1 ? "" : "s"} · names shortened for privacy</span>
                </div>
                <div className="evidence-list">
                  {selectedEvidence.map((ev, i) => (
                    <article className="evidence-card" key={`${ev.conversationId}-${i}`}>
                      <Quote size={18} className="evidence-quote-icon" aria-hidden />
                      <p>“{ev.quote}”</p>
                      <div className="evidence-foot">
                        <div className="evidence-who">
                          <span className="evidence-avatar">{ev.customer?.slice(0, 1) || "C"}</span>
                          <div>
                            <strong>{ev.customer}</strong>
                            <span><span className="evidence-channel"><ChannelIcon channel={ev.channel} size={12} /></span> {channelLabel(ev.channel)} · {formatShortDate(ev.date)}</span>
                          </div>
                        </div>
                        {ev.conversationId && (
                          <Link to={`/app/inbox/${ev.conversationId}`} className="btn btn-secondary btn-sm">
                            Open conversation <ArrowRight size={13} />
                          </Link>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="card radar-actions-card">
                <div className="card-head">
                  <div>
                    <span className="card-kicker"><Target size={13} /> Recommended actions</span>
                    <h2>What to do about it</h2>
                  </div>
                  <span className={`mode-pill ${isAi ? "mode-pill-ai" : ""}`}>{isAi ? "AI-ranked" : "Baseline"}</span>
                </div>
                {recommendedActions.length === 0 ? (
                  <EmptyState compact icon={<Lightbulb size={20} />} title="No recommendations yet" description="Run the AI scan to generate actions with owners and impact ratings." />
                ) : (
                  <div className="action-list">
                    {recommendedActions.map((action, i) => (
                      <div className="action-card" key={`${action.title}-${i}`}>
                        <span className={`action-index ${i === 0 ? "is-top" : ""}`}>{i + 1}</span>
                        <div className="action-body">
                          <strong>{action.title}</strong>
                          <p>{action.rationale}</p>
                          <div className="action-tags">
                            <span className="micro-tag">{action.owner || "Operations"}</span>
                            <span className={`micro-tag micro-tag-${action.impact}`}>{titleCase(action.impact || "medium")} impact</span>
                            <span className="micro-tag">{titleCase(action.effort || "medium")} effort</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="radar-actions-foot">
                  <TrendingUp size={14} />
                  <span>{isAi ? "Recommendations are generated from this period's conversations and validated against real threads." : "Baseline recommendations map each recurring issue to a practical next step. Run AI for tailored reasoning."}</span>
                </div>
              </section>
            </div>
          )}

          <div className="radar-lower-grid">
            <section className="card">
              <div className="card-head">
                <div>
                  <span className="card-kicker"><TrendingUp size={13} /> Emerging signals</span>
                  <h2>What's rising now</h2>
                </div>
              </div>
              {emergingNeeds.length === 0 ? (
                <EmptyState compact icon={<CheckCircle2 size={20} />} title="No rapidly rising issues" description="Issue frequency is steady compared with the previous period." />
              ) : (
                <div className="emerging-list">
                  {emergingNeeds.map((need, i) => (
                    <button type="button" key={`${need.title}-${i}`} className="emerging-card" onClick={() => need.key && painPoints.some((p) => p.key === need.key) ? selectIssue(need.key) : undefined}>
                      <div className="emerging-top">
                        <span className="emerging-icon"><ArrowUpRight size={15} /></span>
                        <strong>{need.title}</strong>
                        {need.trend && <TrendBadge trend={need.trend} pct={need.growthPct} />}
                      </div>
                      <p>{need.description}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="card-kicker"><PackageSearch size={13} /> Demand signals</span>
                  <h2>Most requested products &amp; services</h2>
                </div>
              </div>
              {requestedItems.length === 0 ? (
                <EmptyState compact icon={<PackageSearch size={20} />} title="No product requests detected" description="Product mentions will appear here as customers ask about them." />
              ) : (
                <div className="requested-list">
                  {requestedItems.map((item, i) => {
                    const max = Math.max(1, ...requestedItems.map((r) => r.count));
                    return (
                      <div className="requested-row" key={`${item.name}-${i}`}>
                        <div className="requested-top">
                          <strong>{item.name}</strong>
                          <span className="requested-count">{item.count}</span>
                        </div>
                        <div className="requested-bar"><span style={{ width: `${Math.max(8, Math.round((item.count / max) * 100))}%` }} /></div>
                        {item.note && <span className="requested-note">{item.note}</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <div>
                  <span className="card-kicker"><MessageSquareQuote size={13} /> FAQ detector</span>
                  <h2>Questions customers keep asking</h2>
                </div>
              </div>
              {commonQuestions.length === 0 ? (
                <EmptyState compact icon={<MessageSquareQuote size={20} />} title="No repeated questions yet" description="As more conversations arrive, recurring questions will be listed here." />
              ) : (
                <div className="question-list">
                  {commonQuestions.map((q, i) => (
                    <div className="question-row" key={`${q.question}-${i}`}>
                      <span className="question-index">{String(i + 1).padStart(2, "0")}</span>
                      <p>{q.question}</p>
                      <span className="question-count">{q.count}<small>convos</small></span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {painPoints.length > 0 && (
            <div className="radar-issue-chips">
              <span>Jump to an issue:</span>
              {painPoints.map((p) => (
                <button type="button" key={p.key} className={`chip-btn ${selected?.key === p.key ? "is-active" : ""}`} onClick={() => selectIssue(p.key)}>
                  {p.title} <small>{p.occurrenceCount}</small>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
