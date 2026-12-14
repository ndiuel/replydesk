import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  ExternalLink,
  Inbox,
  Info,
  Mail,
  MessageCircle,
  MessagesSquare,
  PanelRight,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  StickyNote,
  Tag,
  UserRound,
  WandSparkles,
  X,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Avatar,
  ChannelIcon,
  ChannelTag,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PriorityBadge,
  SentimentBadge,
  Spinner,
  StatusPill,
} from "../components/ui";
import {
  channelLabel,
  formatDateTime,
  formatDayHeading,
  formatMinutes,
  formatRelative,
  formatShortDate,
  formatTime,
  roleLabel,
  titleCase,
  truncate,
} from "../lib/format";

const TONES = [
  { key: "friendly", label: "Friendly" },
  { key: "empathetic", label: "Empathetic" },
  { key: "formal", label: "Formal" },
  { key: "concise", label: "Concise" },
];

const STATUS_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "pending", label: "Pending" },
  { value: "resolved", label: "Resolved" },
  { value: "snoozed", label: "Snoozed" },
];

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const PRIORITY_BY_URGENCY: Record<string, string> = { low: "low", medium: "medium", high: "high", urgent: "urgent" };

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function InboxPage() {
  const { workspaceId, role, user } = useAuth();
  const { conversationId } = useParams<{ conversationId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canWrite = role !== "viewer";

  // Filters
  const [view, setView] = useState<"all" | "unread" | "mine" | "unresolved" | "resolved">("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 240);

  // Thread state
  const [contextOpen, setContextOpen] = useState(false);
  const [contextTab, setContextTab] = useState<"ai" | "customer">("ai");
  const [composerMode, setComposerMode] = useState<"reply" | "note">("reply");
  const [draft, setDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [tone, setTone] = useState("friendly");
  const [suggestionTone, setSuggestionTone] = useState("friendly");
  const [suggestionInstruction, setSuggestionInstruction] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [rewriting, setRewriting] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [updating, setUpdating] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [tagInput, setTagInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (debouncedSearch.trim()) p.set("q", debouncedSearch.trim());
    if (channelFilter !== "all") p.set("channel", channelFilter);
    if (priorityFilter !== "all") p.set("priority", priorityFilter);
    if (categoryFilter) p.set("category", categoryFilter);
    if (view === "unread") p.set("unread", "1");
    if (view === "mine") p.set("assignee", "me");
    if (view === "unresolved") p.set("status", "unresolved");
    else if (view === "resolved") p.set("status", "resolved");
    else if (statusFilter !== "all") p.set("status", statusFilter);
    p.set("limit", "80");
    return p.toString();
  }, [debouncedSearch, channelFilter, priorityFilter, categoryFilter, view, statusFilter]);

  const listQuery = useQuery<any>({
    queryKey: ["conversations", workspaceId, queryString],
    queryFn: () => api(`/conversations?${queryString}`),
    enabled: Boolean(workspaceId),
  });

  const detailQuery = useQuery<any>({
    queryKey: ["conversation", workspaceId, conversationId],
    queryFn: () => api(`/conversations/${conversationId}`),
    enabled: Boolean(workspaceId && conversationId),
    retry: false,
  });

  const detail = detailQuery.data;
  const conversation = detail?.conversation;
  const insight = detail?.insight;
  const messages: any[] = detail?.messages ?? [];
  const notes: any[] = detail?.notes ?? [];
  const counts = listQuery.data?.counts;
  const conversations: any[] = listQuery.data?.conversations ?? [];

  // Reset composer + panel when the selected conversation changes.
  useEffect(() => {
    setDraft("");
    setNoteDraft("");
    setAiError(null);
    setComposerMode("reply");
    setTagInput("");
    setSuggestionInstruction("");
    if (window.innerWidth < 1380) setContextOpen(false);
  }, [conversationId]);

  // Auto-scroll the thread when messages/notes change.
  const timelineCount = messages.length + notes.length;
  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [conversationId, timelineCount]);

  // Mark conversation read once opened.
  const markedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!conversation || !conversationId) return;
    if (conversation.unread_count > 0 && markedRef.current !== conversationId) {
      markedRef.current = conversationId;
      // Viewers are strictly read-only; opening a thread must not change its unread state for them.
      if (canWrite) {
        api(`/conversations/${conversationId}/read`, { method: "POST" })
          .then(() => {
            queryClient.setQueryData(["conversation", workspaceId, conversationId], (old: any) => {
              if (!old) return old;
              return { ...old, conversation: { ...old.conversation, unread_count: 0 } };
            });
            queryClient.invalidateQueries({ queryKey: ["conversations"] });
            queryClient.invalidateQueries({ queryKey: ["inbox-counts"] });
          })
          .catch(() => undefined);
      }
    }
    if (markedRef.current !== conversationId) markedRef.current = conversationId;
  }, [conversation, conversationId, workspaceId, queryClient, canWrite]);

  useEffect(() => {
    markedRef.current = null;
  }, [conversationId]);

  const refreshAfterMutation = (id?: string) => {
    queryClient.invalidateQueries({ queryKey: ["conversations"] });
    queryClient.invalidateQueries({ queryKey: ["inbox-counts"] });
    if (id) queryClient.invalidateQueries({ queryKey: ["conversation", workspaceId, id] });
    queryClient.invalidateQueries({ queryKey: ["overview"] });
    queryClient.invalidateQueries({ queryKey: ["pain-radar"] });
    queryClient.invalidateQueries({ queryKey: ["customers"] });
    queryClient.invalidateQueries({ queryKey: ["analytics"] });
  };

  const selectConversation = (id: string) => {
    navigate(`/app/inbox/${id}`);
  };

  const changeView = (next: typeof view) => {
    setView(next);
    setStatusFilter("all");
  };

  const clearFilters = () => {
    setView("all");
    setStatusFilter("all");
    setChannelFilter("all");
    setPriorityFilter("all");
    setCategoryFilter("");
    setSearch("");
  };

  const activeFilterCount =
    (view !== "all" ? 1 : 0) + (statusFilter !== "all" ? 1 : 0) + (channelFilter !== "all" ? 1 : 0) + (priorityFilter !== "all" ? 1 : 0) + (categoryFilter ? 1 : 0) + (search.trim() ? 1 : 0);

  // ---------------- mutations ----------------

  const analyze = async () => {
    if (!conversationId || !canWrite) return;
    setAnalyzing(true);
    setAiError(null);
    try {
      const res = await api<any>(`/conversations/${conversationId}/analyze`, { method: "POST" });
      queryClient.setQueryData(["conversation", workspaceId, conversationId], (old: any) => {
        if (!old) return old;
        return {
          ...old,
          insight: { ...res.insight, fallback: false },
          conversation: { ...old.conversation, priority: PRIORITY_BY_URGENCY[res.insight.urgency] || old.conversation.priority },
        };
      });
      setContextTab("ai");
      refreshAfterMutation(conversationId);
      toast("AI analysis complete — category, sentiment, urgency and a reply draft are ready.", "success");
    } catch (err) {
      const message = errorMessage(err);
      setAiError(message);
      toast(message, "error");
    } finally {
      setAnalyzing(false);
    }
  };

  const regenerateSuggestion = async () => {
    if (!conversationId || !canWrite) return;
    setSuggesting(true);
    setAiError(null);
    try {
      const res = await api<any>(`/conversations/${conversationId}/suggest`, {
        method: "POST",
        body: { tone: suggestionTone, instruction: suggestionInstruction.trim() },
      });
      queryClient.setQueryData(["conversation", workspaceId, conversationId], (old: any) => {
        if (!old) return old;
        return { ...old, insight: { ...old.insight, suggested_reply: res.reply } };
      });
      toast("New suggested reply drafted. Review it before sending.", "success");
    } catch (err) {
      const message = errorMessage(err);
      setAiError(message);
      toast(message, "error");
    } finally {
      setSuggesting(false);
    }
  };

  const useSuggestion = (text: string) => {
    setDraft(text);
    setComposerMode("reply");
    window.setTimeout(() => {
      draftRef.current?.focus();
      draftRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 50);
  };

  const improveDraft = async () => {
    if (!canWrite) return;
    const text = draft.trim();
    if (!text) {
      toast("Write a draft first — or use the suggested reply from the AI Copilot.", "info");
      return;
    }
    setRewriting(true);
    try {
      const res = await api<any>("/ai/rewrite", { method: "POST", body: { text, tone, conversationId } });
      setDraft(res.text);
      toast(`Draft rewritten in a ${tone} tone. Facts and commitments were preserved.`, "success");
    } catch (err) {
      const message = errorMessage(err);
      setAiError(message);
      toast(message, "error");
    } finally {
      setRewriting(false);
    }
  };

  const sendReply = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!conversationId || !canWrite || sending) return;
    const content = draft.trim();
    if (!content) {
      toast("Write a reply before sending.", "info");
      return;
    }
    setSending(true);
    try {
      const res = await api<any>(`/conversations/${conversationId}/messages`, { method: "POST", body: { content } });
      setDraft("");
      refreshAfterMutation(conversationId);
      if (res.delivery?.simulated) toast("Reply saved as simulated delivery — no external message was sent on this demo connector.", "success");
      else toast(`Reply sent live via ${channelLabel(conversation?.channel_type || "")}.`, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSending(false);
    }
  };

  const addNote = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!conversationId || !canWrite || savingNote) return;
    const content = noteDraft.trim();
    if (!content) {
      toast("Write a note for your teammates first.", "info");
      return;
    }
    setSavingNote(true);
    try {
      await api(`/conversations/${conversationId}/notes`, { method: "POST", body: { content } });
      setNoteDraft("");
      refreshAfterMutation(conversationId);
      toast("Internal note added. Customers never see notes.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSavingNote(false);
    }
  };

  const patchConversation = async (payload: Record<string, any>, label: string) => {
    if (!conversationId || !canWrite) return;
    setUpdating(label);
    try {
      await api(`/conversations/${conversationId}`, { method: "PATCH", body: payload });
      refreshAfterMutation(conversationId);
      toast(label, "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setUpdating(null);
    }
  };

  const changeStatus = (status: string) => {
    if (!conversation || status === conversation.status) return;
    patchConversation({ status }, status === "resolved" ? "Conversation marked as resolved." : `Status changed to ${titleCase(status)}.`);
  };

  const changeAssignee = (value: string) => {
    const current = conversation?.assigned_agent_id || "";
    if (value === current) return;
    const agent = (detail?.agents || []).find((a: any) => a.id === value);
    patchConversation({ assigned_agent_id: value || null }, value ? `Assigned to ${agent?.name || "agent"}.` : "Conversation unassigned.");
  };

  const toggleResolved = () => {
    if (!conversation) return;
    changeStatus(conversation.status === "resolved" ? "open" : "resolved");
  };

  const saveTags = async (nextTags: string[]) => {
    if (!canWrite || !conversation) return;
    setSavingTags(true);
    try {
      await api(`/customers/${conversation.customer_id}`, { method: "PATCH", body: { tags: nextTags } });
      refreshAfterMutation();
      queryClient.invalidateQueries({ queryKey: ["conversation", workspaceId, conversationId] });
      toast("Customer tags updated.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSavingTags(false);
    }
  };

  const addTag = () => {
    const tag = tagInput.trim().slice(0, 24);
    if (!tag || !conversation) return;
    const tags: string[] = conversation.customer_tags || [];
    if (tags.includes(tag)) {
      setTagInput("");
      return;
    }
    setTagInput("");
    void saveTags([...tags, tag]);
  };

  const removeTag = (tag: string) => {
    if (!conversation) return;
    const tags: string[] = conversation.customer_tags || [];
    void saveTags(tags.filter((t) => t !== tag));
  };

  // ---------------- timeline ----------------

  const timeline = useMemo(() => {
    const items: Array<{ kind: "message" | "note"; at: string; data: any }> = [];
    for (const m of messages) items.push({ kind: "message", at: m.sent_at, data: m });
    for (const n of notes) items.push({ kind: "note", at: n.created_at, data: n });
    items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
    const grouped: Array<{ day: string; items: typeof items }> = [];
    for (const item of items) {
      const day = formatDayHeading(item.at);
      const last = grouped[grouped.length - 1];
      if (last && last.day === day) last.items.push(item);
      else grouped.push({ day, items: [item] });
    }
    return grouped;
  }, [messages, notes]);

  // ---------------- derived UI ----------------

  const channel = conversation?.channel_type;
  const isLiveChannel = conversation?.channel_status === "connected";
  const deliveryNote = isLiveChannel
    ? channel === "website"
      ? "Live delivery — the customer sees this in their website chat."
      : `${channelLabel(channel || "")} connector is connected. Delivery goes through the channel adapter.`
    : "Simulated delivery — this demo connector does not send external messages.";

  const simCounts = counts || { all: 0, unread: 0, assignedToMe: 0, unresolved: 0, resolved: 0, byChannel: {}, categories: [] };
  const categories: Array<{ category: string; count: number }> = simCounts.categories || [];
  const views = [
    { key: "all", label: "All conversations", count: simCounts.all, icon: Inbox },
    { key: "unread", label: "Unread", count: simCounts.unread, icon: Mail },
    { key: "mine", label: "Assigned to me", count: simCounts.assignedToMe, icon: UserRound },
    { key: "unresolved", label: "Unresolved", count: simCounts.unresolved, icon: MessageCircle },
    { key: "resolved", label: "Resolved", count: simCounts.resolved, icon: CheckCheck },
  ] as const;

  const handleSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") setSearch("");
  };

  const insightIsAi = insight?.analyzed_by === "ai";
  const extractedEntries = insight?.extracted_info
    ? Object.entries(insight.extracted_info).filter(([, v]) => typeof v === "string" && String(v).trim().length > 0)
    : [];

  const customer = conversation
    ? {
        id: conversation.customer_id,
        name: conversation.customer_name,
        email: conversation.customer_email,
        phone: conversation.customer_phone,
        company: conversation.customer_company,
        location: conversation.customer_location,
        since: conversation.customer_since,
        tags: conversation.customer_tags || [],
        metadata: conversation.customer_metadata || {},
      }
    : null;

  return (
    <div className={`inbox-page ${conversationId ? "has-thread" : ""}`}>
      <div className="page-head inbox-page-head">
        <div>
          <span className="eyebrow">Unified Inbox</span>
          <h1 className="page-title">Customer conversations</h1>
          <p className="page-sub">Email, WhatsApp and live chat in one queue — with full context and an AI copilot beside every thread.</p>
        </div>
        <div className="page-actions inbox-head-meta">
          <span className="inbox-meta-pill"><span className="live-dot" /> Live channels: {channelLabel("website")}{isLiveChannel ? "" : ""}</span>
          <span className="inbox-meta-pill"><Bot size={14} /> AI drafts are never auto-sent</span>
        </div>
      </div>

      <div className="inbox-shell">
        {/* LEFT: navigation & filters */}
        <aside className="inbox-nav" aria-label="Inbox filters">
          <div className="inbox-nav-scroll">
            <div className="inbox-nav-section">
              <div className="inbox-nav-label">Views</div>
              {views.map((v) => {
                const Icon = v.icon;
                return (
                  <button key={v.key} type="button" className={`inbox-view-btn ${view === v.key ? "is-active" : ""}`} onClick={() => changeView(v.key)}>
                    <Icon size={15} aria-hidden />
                    <span>{v.label}</span>
                    <small>{v.count}</small>
                  </button>
                );
              })}
            </div>

            <div className="inbox-nav-section">
              <div className="inbox-nav-label">Channels</div>
              <button type="button" className={`inbox-view-btn ${channelFilter === "all" ? "is-active" : ""}`} onClick={() => setChannelFilter("all")}>
                <MessagesSquare size={15} aria-hidden />
                <span>All channels</span>
                <small>{simCounts.all}</small>
              </button>
              {(["email", "whatsapp", "website"] as const).map((ch) => (
                <button key={ch} type="button" className={`inbox-view-btn ${channelFilter === ch ? "is-active" : ""}`} onClick={() => setChannelFilter(ch)}>
                  <ChannelIcon channel={ch} size={15} />
                  <span>{channelLabel(ch)}</span>
                  <small>{simCounts.byChannel?.[ch] ?? 0}</small>
                </button>
              ))}
            </div>

            <div className="inbox-nav-section">
              <div className="inbox-nav-label">Priority</div>
              <div className="inbox-priority-chips">
                {[{ value: "all", label: "Any" }, ...PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label }))].map((p) => (
                  <button key={p.value} type="button" className={`chip-btn ${priorityFilter === p.value ? "is-active" : ""}`} onClick={() => setPriorityFilter(p.value)}>
                    {p.value !== "all" && <span className={`priority-dot priority-${p.value}`} />}
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="inbox-nav-section">
              <div className="inbox-nav-label">Categories {categories.length > 0 && <span className="inbox-nav-label-note">AI</span>}</div>
              {categories.length === 0 ? (
                <p className="inbox-nav-hint">Open a conversation and run <strong>Analyze with AI</strong> to unlock category filters.</p>
              ) : (
                <>
                  <button type="button" className={`inbox-view-btn ${categoryFilter === "" ? "is-active" : ""}`} onClick={() => setCategoryFilter("")}>
                    <Tag size={15} aria-hidden />
                    <span>All categories</span>
                    <small>{categories.reduce((sum, c) => sum + c.count, 0)}</small>
                  </button>
                  {categories.slice(0, 6).map((c) => (
                    <button key={c.category} type="button" className={`inbox-view-btn ${categoryFilter === c.category ? "is-active" : ""}`} onClick={() => setCategoryFilter(categoryFilter === c.category ? "" : c.category)}>
                      <span className="category-dot" aria-hidden />
                      <span>{c.category}</span>
                      <small>{c.count}</small>
                    </button>
                  ))}
                </>
              )}
            </div>

            {activeFilterCount > 0 && (
              <button type="button" className="btn btn-ghost btn-sm inbox-clear-btn" onClick={clearFilters}>
                <X size={14} /> Clear all filters ({activeFilterCount})
              </button>
            )}
          </div>
        </aside>

        {/* MIDDLE: conversation list */}
        <section className="inbox-list" aria-label="Conversations">
          <div className="inbox-list-head">
            <div className="inbox-list-title">
              <h2>Inbox</h2>
              <span className="count-badge">{conversations.length}{conversations.length === 80 ? "+" : ""}</span>
            </div>
            <div className="inbox-search">
              <Search size={15} aria-hidden />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} onKeyDown={handleSearchKey} placeholder="Search people, messages, orders…" aria-label="Search conversations" />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="inbox-list-filters">
              <label className="mini-select">
                <span className="sr-only">Status</span>
                <select
                  value={view === "resolved" || view === "unresolved" ? "all" : statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    if (view === "resolved" || view === "unresolved" || view === "unread" || view === "mine") setView("all");
                  }}
                >
                  <option value="all">Any status</option>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <ChevronDown size={13} aria-hidden />
              </label>
              <label className="mini-select">
                <span className="sr-only">Channel</span>
                <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)}>
                  <option value="all">Any channel</option>
                  <option value="email">Email</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="website">Live chat</option>
                </select>
                <ChevronDown size={13} aria-hidden />
              </label>
            </div>
          </div>

          <div className="inbox-list-body">
            {listQuery.isLoading ? (
              <div className="inbox-list-loading">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div className="conv-item-skeleton" key={i}>
                    <div className="skeleton-circle" />
                    <div className="skeleton-lines">
                      <div className="skeleton-line" style={{ width: "55%" }} />
                      <div className="skeleton-line" style={{ width: "85%" }} />
                      <div className="skeleton-line" style={{ width: "40%" }} />
                    </div>
                  </div>
                ))}
              </div>
            ) : listQuery.isError ? (
              <div className="inbox-list-state">
                <ErrorState compact message={errorMessage(listQuery.error)} onRetry={() => listQuery.refetch()} />
              </div>
            ) : conversations.length === 0 ? (
              <div className="inbox-list-state">
                <EmptyState
                  compact
                  icon={<Inbox size={20} />}
                  title={activeFilterCount > 0 ? "No conversations match these filters" : "Your inbox is clear"}
                  description={activeFilterCount > 0 ? "Try a different view or clear the filters to see all conversations." : "New emails, WhatsApp messages and live chats will appear here."}
                  action={activeFilterCount > 0 ? <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>Clear filters</button> : undefined}
                />
              </div>
            ) : (
              conversations.map((c) => {
                const selected = c.id === conversationId;
                const unread = c.unread_count > 0;
                return (
                  <button key={c.id} type="button" className={`conv-item ${selected ? "is-selected" : ""} ${unread ? "is-unread" : ""}`} onClick={() => selectConversation(c.id)} aria-current={selected ? "true" : undefined}>
                    <div className="conv-item-top">
                      <Avatar name={c.customer_name} size={36} />
                      <div className="conv-item-who">
                        <strong>{c.customer_name}</strong>
                        <span>{formatRelative(c.last_message_at)}</span>
                      </div>
                      {unread && <span className="unread-badge">{c.unread_count > 9 ? "9+" : c.unread_count}</span>}
                    </div>
                    <div className="conv-item-subject">
                      <span className={`priority-dot priority-${c.priority}`} title={`${titleCase(c.priority)} priority`} />
                      <strong>{c.subject}</strong>
                    </div>
                    <p className="conv-item-preview">
                      {c.last_sender_type === "agent" ? <span className="preview-prefix">You: </span> : c.last_sender_type === "system" ? <span className="preview-prefix">System: </span> : null}
                      {truncate(c.last_message || "", 96)}
                    </p>
                    <div className="conv-item-foot">
                      <ChannelTag channel={c.channel_type} size="sm" />
                      {c.category && <span className="conv-cat">{c.category}</span>}
                      <span className="conv-foot-spacer" />
                      {c.status !== "open" && <StatusPill status={c.status} />}
                      {c.assignee_name ? (
                        <span className="assignee-mini" title={`Assigned to ${c.assignee_name}`}>
                          <Avatar name={c.assignee_name} color={c.assignee_color} size={20} />
                        </span>
                      ) : (
                        <span className="assignee-none" title="Unassigned">Unassigned</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT: thread */}
        <section className={`inbox-thread ${conversationId ? "thread-active" : ""}`} aria-label="Conversation thread">
          {!conversationId ? (
            <div className="thread-placeholder">
              <div className="thread-placeholder-art" aria-hidden="true">
                <span className="tp-bubble tp-bubble-1"><MessagesSquare size={22} /></span>
                <span className="tp-bubble tp-bubble-2"><Sparkles size={16} /></span>
                <span className="tp-bubble tp-bubble-3"><UserRound size={16} /></span>
              </div>
              <h2>Pick a conversation to dive in</h2>
              <p>Read the full history, see what AI extracts from the thread, assign an owner and reply with a draft you control.</p>
              <div className="thread-placeholder-points">
                <span><Bot size={14} /> Full-thread AI analysis</span>
                <span><StickyNote size={14} /> Private team notes</span>
                <span><UserRound size={14} /> Customer history &amp; tags</span>
              </div>
            </div>
          ) : detailQuery.isLoading ? (
            <div className="thread-loading">
              <LoadingBlock label="Opening conversation…" rows={6} />
            </div>
          ) : detailQuery.isError || !detail ? (
            <div className="thread-loading">
              <ErrorState message={errorMessage(detailQuery.error)} onRetry={() => detailQuery.refetch()} />
              <button type="button" className="btn btn-ghost" onClick={() => navigate("/app/inbox")}>← Back to inbox</button>
            </div>
          ) : (
            <>
              <header className="thread-head">
                <button type="button" className="icon-btn thread-back" onClick={() => navigate("/app/inbox")} aria-label="Back to conversations">
                  <ArrowLeft size={18} />
                </button>
                <Avatar name={conversation.customer_name} size={40} />
                <div className="thread-head-who">
                  <div className="thread-head-name">
                    <h2>{conversation.customer_name}</h2>
                    <ChannelTag channel={conversation.channel_type} />
                    {conversation.is_demo_data && <span className="demo-chip" title="Seeded demo conversation">Demo data</span>}
                  </div>
                  <p className="thread-head-subject">{conversation.subject}</p>
                </div>
                <div className="thread-head-actions">
                  <label className="select-wrap">
                    <span className="sr-only">Conversation status</span>
                    <select value={conversation.status} onChange={(e) => changeStatus(e.target.value)} disabled={!canWrite || updating !== null} aria-label="Change status">
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                      ))}
                    </select>
                    <ChevronDown size={13} aria-hidden />
                  </label>
                  <label className="select-wrap select-wrap-wide">
                    <span className="sr-only">Assign conversation</span>
                    <select value={conversation.assigned_agent_id || ""} onChange={(e) => changeAssignee(e.target.value)} disabled={!canWrite || updating !== null} aria-label="Assign conversation">
                      <option value="">Unassigned</option>
                      {(detail.agents || []).filter((a: any) => a.role !== "viewer").map((a: any) => (
                        <option key={a.id} value={a.id}>{a.id === user?.id ? `${a.name} (you)` : a.name}</option>
                      ))}
                    </select>
                    <ChevronDown size={13} aria-hidden />
                  </label>
                  <button type="button" className={`btn btn-sm ${conversation.status === "resolved" ? "btn-secondary" : "btn-primary"}`} onClick={toggleResolved} disabled={!canWrite || updating !== null}>
                    {updating === "Conversation marked as resolved." || updating === "Status changed to Open." ? <Spinner size={14} /> : conversation.status === "resolved" ? <RefreshCw size={14} /> : <Check size={14} />}
                    {conversation.status === "resolved" ? "Reopen" : "Resolve"}
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm context-toggle" onClick={() => setContextOpen((v) => !v)} aria-label="Toggle AI Copilot and customer panel">
                    <PanelRight size={15} /> <span>Copilot</span>
                  </button>
                </div>
              </header>

              {!canWrite && (
                <div className="readonly-banner"><Info size={15} /> You have view-only access as a Viewer. Replying, notes and AI actions are disabled.</div>
              )}

              <div className="thread-body" ref={threadRef}>
                <div className="thread-intro-strip">
                  <div>
                    <span className="thread-intro-kicker">Conversation started {formatDateTime(conversation.created_at)}</span>
                    <span className="thread-intro-meta">
                      via {channelLabel(conversation.channel_type)} · {conversation.channel_name}
                      {conversation.first_response_minutes != null && <> · first reply in {formatMinutes(conversation.first_response_minutes)}</>}
                    </span>
                  </div>
                  {conversation.status === "resolved" && <span className="resolved-chip"><Check size={13} /> Resolved {conversation.resolved_at ? formatRelative(conversation.resolved_at) : ""}</span>}
                </div>

                {timeline.map((group) => (
                  <div className="thread-day-group" key={group.day}>
                    <div className="thread-day"><span>{group.day}</span></div>
                    {group.items.map((item) => {
                      if (item.kind === "note") {
                        const n = item.data;
                        return (
                          <div className="thread-note" key={`note-${n.id}`}>
                            <div className="thread-note-icon"><StickyNote size={15} /></div>
                            <div className="thread-note-body">
                              <div className="thread-note-head">
                                <strong>Internal note</strong>
                                <span>Only your team can see this</span>
                                <time>{formatTime(n.created_at)}</time>
                              </div>
                              <p>{n.content}</p>
                              <div className="thread-note-author"><Avatar name={n.author_name || "Team"} color={n.author_color} size={18} /> {n.author_name || "Team member"}</div>
                            </div>
                          </div>
                        );
                      }
                      const m = item.data;
                      if (m.sender_type === "system") {
                        return (
                          <div className="thread-system" key={m.id}>
                            <span><CheckCheck size={13} /> {m.content} <em>{formatTime(m.sent_at)}</em></span>
                          </div>
                        );
                      }
                      const mine = m.sender_type === "agent";
                      return (
                        <div className={`thread-msg ${mine ? "thread-msg-agent" : "thread-msg-customer"}`} key={m.id}>
                          {!mine && <Avatar name={conversation.customer_name} size={30} />}
                          <div className="thread-msg-wrap">
                            <div className="thread-bubble">
                              <p>{m.content}</p>
                            </div>
                            <div className="thread-msg-meta">
                              <span>{mine ? `${m.sender_name || "Agent"}${m.sender_user_id === user?.id ? " (you)" : ""}` : conversation.customer_name} · {formatTime(m.sent_at)}</span>
                              {mine &&
                                (m.delivery_mode === "live" ? (
                                  <span className="delivery-tag delivery-live"><CheckCheck size={12} /> Live delivery</span>
                                ) : (
                                  <span className="delivery-tag delivery-sim"><Info size={12} /> Simulated delivery</span>
                                ))}
                            </div>
                          </div>
                          {mine && <Avatar name={m.sender_name || "Agent"} color={m.sender_color} size={30} />}
                        </div>
                      );
                    })}
                  </div>
                ))}

                {conversation.status === "resolved" && (
                  <div className="thread-resolved-banner">
                    <span className="thread-resolved-icon"><Check size={16} /></span>
                    <div>
                      <strong>This conversation is resolved{conversation.csat ? ` · customer rated ${conversation.csat}/5` : ""}.</strong>
                      <p>Send a reply or reopen it if the customer needs more help. New replies automatically reopen resolved threads.</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="composer">
                <div className="composer-tabs">
                  <button type="button" className={composerMode === "reply" ? "is-active" : ""} onClick={() => setComposerMode("reply")}>
                    <Send size={14} /> Reply
                  </button>
                  <button type="button" className={composerMode === "note" ? "is-active" : ""} onClick={() => setComposerMode("note")}>
                    <StickyNote size={14} /> Internal note
                  </button>
                  <span className="composer-channel-hint">
                    {composerMode === "reply" ? (
                      <><ChannelIcon channel={conversation.channel_type} size={13} /> to {conversation.customer_name}{conversation.customer_email && conversation.channel_type === "email" ? ` <${conversation.customer_email}>` : ""}</>
                    ) : (
                      "Private — not visible to the customer"
                    )}
                  </span>
                </div>

                {composerMode === "reply" ? (
                  <form onSubmit={sendReply} className="composer-form">
                    <textarea
                      ref={draftRef}
                      className="composer-textarea"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={canWrite ? "Write your reply, or insert the AI suggestion from the Copilot panel…" : "View-only role: replying is disabled."}
                      rows={3}
                      maxLength={6000}
                      disabled={!canWrite}
                      aria-label="Reply draft"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                          e.preventDefault();
                          void sendReply();
                        }
                      }}
                    />
                    <div className="composer-row">
                      <div className="composer-tools">
                        <label className="mini-select">
                          <span className="sr-only">Tone for AI rewrite</span>
                          <select value={tone} onChange={(e) => setTone(e.target.value)} disabled={!canWrite || rewriting}>
                            {TONES.map((t) => (
                              <option key={t.key} value={t.key}>{t.label} tone</option>
                            ))}
                          </select>
                          <ChevronDown size={13} aria-hidden />
                        </label>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={improveDraft} disabled={!canWrite || rewriting || !draft.trim()}>
                          {rewriting ? <Spinner size={14} /> : <WandSparkles size={14} />} {rewriting ? "Rewriting…" : "Improve with AI"}
                        </button>
                      </div>
                      <div className="composer-send">
                        <span className={`delivery-hint ${isLiveChannel ? "is-live" : ""}`}>
                          {isLiveChannel ? <><CheckCheck size={13} /> Live delivery</> : <><Info size={13} /> Simulated delivery</>}
                        </span>
                        <button type="submit" className="btn btn-primary" disabled={!canWrite || sending || !draft.trim()}>
                          {sending ? <Spinner size={15} /> : <Send size={15} />} {sending ? "Sending…" : "Send reply"}
                        </button>
                      </div>
                    </div>
                    <p className="composer-note">{deliveryNote} <span className="composer-shortcut">⌘/Ctrl + Enter to send</span></p>
                  </form>
                ) : (
                  <form onSubmit={addNote} className="composer-form">
                    <textarea
                      className="composer-textarea composer-textarea-note"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder={canWrite ? "Leave context for your teammates — e.g. ‘Courier confirmed pickup for tomorrow 9am.’" : "View-only role: notes are disabled."}
                      rows={2}
                      maxLength={2000}
                      disabled={!canWrite}
                      aria-label="Internal note"
                    />
                    <div className="composer-row">
                      <span className="composer-note-inline"><StickyNote size={13} /> Notes appear in the thread timeline for your team only.</span>
                      <button type="submit" className="btn btn-amber" disabled={!canWrite || savingNote || !noteDraft.trim()}>
                        {savingNote ? <Spinner size={15} /> : <Plus size={15} />} {savingNote ? "Adding…" : "Add internal note"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </section>

        {/* CONTEXT PANEL: AI Copilot + Customer */}
        {contextOpen && <button type="button" className="context-scrim" aria-label="Close context panel" onClick={() => setContextOpen(false)} />}
        <aside className={`inbox-context ${contextOpen ? "is-open" : ""}`} aria-label="AI Copilot and customer context">
          {!conversationId || !detail ? (
            <div className="context-empty">
              <span className="context-empty-icon"><Bot size={20} /></span>
              <strong>AI Copilot &amp; customer context</strong>
              <p>Select a conversation to see AI analysis, a suggested reply, extracted details and the customer's history.</p>
            </div>
          ) : (
            <>
              <div className="context-tabs">
                <button type="button" className={contextTab === "ai" ? "is-active" : ""} onClick={() => setContextTab("ai")}>
                  <Bot size={15} /> AI Copilot
                </button>
                <button type="button" className={contextTab === "customer" ? "is-active" : ""} onClick={() => setContextTab("customer")}>
                  <UserRound size={15} /> Customer
                </button>
                <button type="button" className="icon-btn context-close" onClick={() => setContextOpen(false)} aria-label="Close context panel">
                  <X size={16} />
                </button>
              </div>

              {contextTab === "ai" ? (
                <div className="context-scroll">
                  <div className={`copilot-status-card ${insightIsAi ? "is-ai" : ""}`}>
                    <div className="copilot-status-top">
                      <span className="copilot-status-icon">{insightIsAi ? <Sparkles size={15} /> : <Info size={15} />}</span>
                      <div>
                        <strong>{insightIsAi ? "AI analysis · full thread" : "Instant baseline analysis"}</strong>
                        <span>
                          {insightIsAi
                            ? `${insight?.model || "AI Gateway"}${insight?.updated_at ? ` · ${formatRelative(insight.updated_at)}` : ""}`
                            : "Computed locally from keywords — run AI for context, nuance and a tailored draft."}
                        </span>
                      </div>
                    </div>
                    {canWrite && (
                      <button type="button" className="btn btn-primary btn-sm btn-block" onClick={analyze} disabled={analyzing || suggesting}>
                        {analyzing ? <Spinner size={14} /> : <Sparkles size={14} />}
                        {analyzing ? "Reading the whole thread…" : insightIsAi ? "Re-analyze with AI" : "Analyze with AI"}
                      </button>
                    )}
                    {analyzing && (
                      <div className="copilot-reading">
                        <span className="typing-dots"><i /><i /><i /></span>
                        Netlify AI Gateway is classifying category, sentiment, urgency and extracting details…
                      </div>
                    )}
                    {aiError && <div className="copilot-error" role="alert">{aiError}</div>}
                  </div>

                  <div className="copilot-grid">
                    <div className="copilot-field">
                      <span>Category</span>
                      <strong>{insight?.category || "—"}</strong>
                    </div>
                    <div className="copilot-field">
                      <span>Urgency</span>
                      <PriorityBadge priority={PRIORITY_BY_URGENCY[insight?.urgency] || "medium"} />
                    </div>
                    <div className="copilot-field">
                      <span>Sentiment</span>
                      <SentimentBadge sentiment={insight?.sentiment} />
                    </div>
                    <div className="copilot-field">
                      <span>Issue group</span>
                      <strong>{insight?.pain_label || "—"}</strong>
                    </div>
                  </div>

                  <div className="copilot-block">
                    <div className="copilot-block-label">Intent</div>
                    <p className="copilot-intent">{insight?.intent || "—"}</p>
                  </div>

                  <div className="copilot-block">
                    <div className="copilot-block-label">Conversation summary</div>
                    <p className="copilot-summary">{insight?.summary || "No summary available yet."}</p>
                  </div>

                  {(extractedEntries.length > 0 || (insight?.tags && insight.tags.length > 0)) && (
                    <div className="copilot-block">
                      <div className="copilot-block-label">Extracted details</div>
                      <dl className="extracted-list">
                        {extractedEntries.map(([key, value]) => (
                          <div key={key}>
                            <dt>{titleCase(key)}</dt>
                            <dd>{String(value)}</dd>
                          </div>
                        ))}
                      </dl>
                      {insight?.tags?.length > 0 && (
                        <div className="copilot-tags">
                          {insight.tags.map((t: string) => (
                            <span className="micro-tag" key={t}>{t}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="copilot-suggestion">
                    <div className="copilot-suggestion-head">
                      <div>
                        <span className="copilot-block-label">{insightIsAi ? "Suggested reply" : "Instant draft"}</span>
                        <small>{insightIsAi ? "Grounded in this thread · editable before sending" : "Baseline template — run AI for a tailored reply"}</small>
                      </div>
                      <span className={`mode-pill ${insightIsAi ? "mode-pill-ai" : ""}`}>{insightIsAi ? "AI" : "Baseline"}</span>
                    </div>
                    {suggesting ? (
                      <div className="suggestion-loading"><Spinner size={15} label="Drafting a reply…" /></div>
                    ) : (
                      <div className="suggestion-text">{insight?.suggested_reply || "No draft yet. Run Analyze with AI to generate one."}</div>
                    )}
                    <div className="suggestion-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => useSuggestion(insight?.suggested_reply || "")} disabled={!canWrite || !insight?.suggested_reply || suggesting}>
                        <ArrowRight size={14} /> Use in reply
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={regenerateSuggestion} disabled={!canWrite || suggesting || analyzing}>
                        {suggesting ? <Spinner size={14} /> : <RefreshCw size={14} />} Regenerate
                      </button>
                    </div>
                    {canWrite && (
                      <div className="suggestion-controls">
                        <label className="mini-select">
                          <span className="sr-only">Suggestion tone</span>
                          <select value={suggestionTone} onChange={(e) => setSuggestionTone(e.target.value)} disabled={suggesting}>
                            {TONES.map((t) => (
                              <option key={t.key} value={t.key}>{t.label} tone</option>
                            ))}
                          </select>
                          <ChevronDown size={13} aria-hidden />
                        </label>
                        <input
                          className="input input-sm"
                          value={suggestionInstruction}
                          onChange={(e) => setSuggestionInstruction(e.target.value)}
                          placeholder="Optional guidance — e.g. offer a Saturday slot"
                          maxLength={300}
                          aria-label="Optional guidance for the AI suggestion"
                          disabled={suggesting}
                        />
                      </div>
                    )}
                  </div>

                  <div className="copilot-safety">
                    <Bot size={14} />
                    <span>AI drafts are suggestions only. Nothing is sent until an agent edits and clicks <strong>Send reply</strong>.</span>
                  </div>
                </div>
              ) : (
                customer && (
                  <div className="context-scroll">
                    <div className="customer-card">
                      <Avatar name={customer.name} size={46} />
                      <div>
                        <strong>{customer.name}</strong>
                        <span>{customer.company || customer.location || "Customer"}</span>
                        <span className="customer-since">Customer since {formatShortDate(customer.since)}</span>
                      </div>
                    </div>
                    <div className="customer-contact">
                      {customer.email && (
                        <a href={`mailto:${customer.email}`} className="contact-row"><Mail size={14} /><span>{customer.email}</span></a>
                      )}
                      {customer.phone && (
                        <span className="contact-row"><MessageCircle size={14} /><span>{customer.phone}</span></span>
                      )}
                      {customer.location && (
                        <span className="contact-row"><UserRound size={14} /><span>{customer.location}</span></span>
                      )}
                    </div>

                    <div className="context-stats">
                      <div><strong>{detail.otherConversations.length + 1}</strong><span>Conversations</span></div>
                      <div><strong>{conversation.first_response_minutes != null ? formatMinutes(conversation.first_response_minutes) : "—"}</strong><span>First response</span></div>
                      <div><strong>{conversation.csat ? `${conversation.csat}/5` : "—"}</strong><span>Last CSAT</span></div>
                    </div>

                    <div className="customer-section">
                      <div className="customer-section-head">
                        <span>Tags</span>
                        {savingTags && <Spinner size={12} />}
                      </div>
                      <div className="tag-editor">
                        {customer.tags.length === 0 && <span className="muted-small">No tags yet.</span>}
                        {customer.tags.map((tag: string) => (
                          <span className="tag-pill" key={tag}>
                            {tag}
                            {canWrite && (
                              <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove tag ${tag}`} disabled={savingTags}>
                                <X size={11} />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                      {canWrite && (
                        <div className="tag-add">
                          <input
                            className="input input-sm"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addTag();
                              }
                            }}
                            placeholder="Add a tag and press Enter"
                            maxLength={24}
                            aria-label="Add customer tag"
                          />
                          <button type="button" className="btn btn-secondary btn-sm" onClick={addTag} disabled={!tagInput.trim() || savingTags}>
                            <Plus size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {Object.keys(customer.metadata || {}).filter((k) => !["company", "preferred_channel"].includes(k)).length > 0 && (
                      <div className="customer-section">
                        <div className="customer-section-head"><span>Profile details</span></div>
                        <dl className="extracted-list">
                          {Object.entries(customer.metadata)
                            .filter(([k]) => !["company", "preferred_channel"].includes(k))
                            .map(([key, value]) => (
                              <div key={key}>
                                <dt>{titleCase(key)}</dt>
                                <dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
                              </div>
                            ))}
                        </dl>
                      </div>
                    )}

                    <div className="customer-section">
                      <div className="customer-section-head">
                        <span>Conversation history</span>
                        <small>{detail.otherConversations.length} other{detail.otherConversations.length === 1 ? "" : "s"}</small>
                      </div>
                      <div className="history-list">
                        <div className="history-row is-current">
                          <span className="history-dot" />
                          <div>
                            <strong>{conversation.subject}</strong>
                            <span>{formatShortDate(conversation.created_at)} · {channelLabel(conversation.channel_type)} · current</span>
                          </div>
                        </div>
                        {(detail.otherConversations || []).map((o: any) => (
                          <button type="button" className="history-row" key={o.id} onClick={() => selectConversation(o.id)}>
                            <span className="history-dot" />
                            <div>
                              <strong>{o.subject}</strong>
                              <span>{formatShortDate(o.created_at)} · {channelLabel(o.channel_type)}</span>
                            </div>
                            <StatusPill status={o.status} />
                          </button>
                        ))}
                      </div>
                      <Link to={`/app/customers?customer=${customer.id}`} className="text-link customer-profile-link">
                        Open full customer profile <ExternalLink size={13} />
                      </Link>
                    </div>
                  </div>
                )
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
