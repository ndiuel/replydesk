import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  Clock3,
  Mail,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import {
  Avatar,
  ChannelTag,
  EmptyState,
  ErrorState,
  LoadingBlock,
  PriorityBadge,
  SentimentBadge,
  Spinner,
  StatusPill,
} from "../components/ui";
import { channelLabel, formatDateTime, formatMinutes, formatRelative, formatShortDate, titleCase } from "../lib/format";

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export default function CustomersPage() {
  const { workspaceId, role } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canWrite = role !== "viewer";
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedId = searchParams.get("customer") || "";
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounced(search, 250);
  const [tagFilter, setTagFilter] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [savingTags, setSavingTags] = useState(false);

  const listQuery = useQuery<any>({
    queryKey: ["customers", workspaceId, debouncedSearch, tagFilter],
    queryFn: () => {
      const p = new URLSearchParams();
      if (debouncedSearch.trim()) p.set("q", debouncedSearch.trim());
      if (tagFilter) p.set("tag", tagFilter);
      const qs = p.toString();
      return api(`/customers${qs ? `?${qs}` : ""}`);
    },
    enabled: Boolean(workspaceId),
  });

  const detailQuery = useQuery<any>({
    queryKey: ["customer", workspaceId, selectedId],
    queryFn: () => api(`/customers/${selectedId}`),
    enabled: Boolean(workspaceId && selectedId),
    retry: false,
  });

  const customers: any[] = listQuery.data?.customers ?? [];
  const tags: string[] = listQuery.data?.tags ?? [];
  const customer = detailQuery.data?.customer;
  const conversations: any[] = detailQuery.data?.conversations ?? [];
  const extracted: any[] = detailQuery.data?.extracted ?? [];

  useEffect(() => {
    setTagInput("");
  }, [selectedId]);

  const selectCustomer = (id: string) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set("customer", id);
    else next.delete("customer");
    setSearchParams(next, { replace: true });
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["customers"] });
    queryClient.invalidateQueries({ queryKey: ["customer", workspaceId, selectedId] });
  };

  const saveTags = async (nextTags: string[]) => {
    if (!canWrite || !selectedId) return;
    setSavingTags(true);
    try {
      await api(`/customers/${selectedId}`, { method: "PATCH", body: { tags: nextTags } });
      refresh();
      toast("Customer tags updated.", "success");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSavingTags(false);
    }
  };

  const addTag = () => {
    const tag = tagInput.trim().slice(0, 24);
    if (!tag || !customer) return;
    const existing: string[] = customer.tags || [];
    if (existing.includes(tag)) {
      setTagInput("");
      return;
    }
    setTagInput("");
    void saveTags([...existing, tag]);
  };

  const removeTag = (tag: string) => {
    if (!customer) return;
    void saveTags((customer.tags || []).filter((t: string) => t !== tag));
  };

  const totalCustomers = customers.length;
  const hasFilters = Boolean(debouncedSearch.trim() || tagFilter);
  const metaEntries = useMemo(() => Object.entries(customer?.metadata || {}).filter(([key]) => !["preferred_channel"].includes(key)), [customer]);

  return (
    <div className="page page-customers">
      <div className="page-head">
        <div>
          <span className="eyebrow">Customers</span>
          <h1 className="page-title">Everyone behind the conversations</h1>
          <p className="page-sub">A living profile for every customer: contact details, channels, tags, extracted order context and full conversation history.</p>
        </div>
        <div className="page-actions">
          <span className="subtle-chip"><Users size={14} /> {totalCustomers} customer{totalCustomers === 1 ? "" : "s"}{hasFilters ? " match" : ""}</span>
        </div>
      </div>

      <div className={`customers-layout ${selectedId ? "has-panel" : ""}`}>
        <section className="card customers-list-card">
          <div className="customers-toolbar">
            <div className="inbox-search customers-search">
              <Search size={15} aria-hidden />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, email, phone or company…" aria-label="Search customers" />
              {search && (
                <button type="button" onClick={() => setSearch("")} aria-label="Clear search">
                  <X size={14} />
                </button>
              )}
            </div>
            <label className="mini-select customers-tag-filter">
              <span className="sr-only">Filter by tag</span>
              <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                <option value="">All tags</option>
                {tags.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <X size={13} aria-hidden style={{ display: tagFilter ? "block" : "none" }} />
            </label>
          </div>

          {tags.length > 0 && (
            <div className="customers-tag-row">
              <button type="button" className={`chip-btn ${tagFilter === "" ? "is-active" : ""}`} onClick={() => setTagFilter("")}>All</button>
              {tags.slice(0, 9).map((t) => (
                <button type="button" key={t} className={`chip-btn ${tagFilter === t ? "is-active" : ""}`} onClick={() => setTagFilter(tagFilter === t ? "" : t)}>{t}</button>
              ))}
            </div>
          )}

          {listQuery.isLoading ? (
            <div className="customers-loading"><LoadingBlock rows={6} label="Loading customer profiles…" /></div>
          ) : listQuery.isError ? (
            <div className="customers-loading"><ErrorState message={errorMessage(listQuery.error)} onRetry={() => listQuery.refetch()} /></div>
          ) : customers.length === 0 ? (
            <div className="customers-loading">
              <EmptyState
                icon={<Users size={22} />}
                title={hasFilters ? "No customers match these filters" : "No customers yet"}
                description={hasFilters ? "Try a broader search or clear the tag filter." : "Customers are created automatically when they start a live chat or when a connected channel receives a message."}
                action={hasFilters ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSearch(""); setTagFilter(""); }}>Clear filters</button> : <Link to="/app/integrations" className="btn btn-primary btn-sm">Open Integrations <ArrowRight size={14} /></Link>}
              />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="table customers-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Channels</th>
                    <th className="num">Conversations</th>
                    <th>Last interaction</th>
                    <th>Tags</th>
                    <th className="num col-csat">CSAT</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id} className={selectedId === c.id ? "is-selected" : ""} onClick={() => selectCustomer(c.id)} tabIndex={0} role="button" aria-label={`Open profile for ${c.name}`} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectCustomer(c.id); } }}>
                      <td>
                        <div className="customer-cell">
                          <Avatar name={c.name} size={38} />
                          <div>
                            <strong>{c.name}</strong>
                            <span>{c.email || c.phone || "No contact details"}</span>
                            {c.location && <small><MapPin size={11} /> {c.location}</small>}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="channel-stack">
                          {(c.channels || []).length === 0 ? <span className="muted-small">—</span> : c.channels.map((ch: string) => <ChannelTag key={ch} channel={ch} label={false} size="sm" />)}
                        </div>
                      </td>
                      <td className="num">
                        <strong>{c.conversation_count}</strong>
                        {c.open_count > 0 && <small className="open-count-note">{c.open_count} open</small>}
                      </td>
                      <td>
                        <span className="last-interaction" title={formatDateTime(c.last_interaction)}>{c.last_interaction ? formatRelative(c.last_interaction) : "—"}</span>
                      </td>
                      <td>
                        <div className="tag-cell">
                          {(c.tags || []).slice(0, 2).map((t: string) => <span className="tag-pill tag-pill-static" key={t}>{t}</span>)}
                          {(c.tags || []).length > 2 && <span className="tag-more">+{c.tags.length - 2}</span>}
                          {(c.tags || []).length === 0 && <span className="muted-small">No tags</span>}
                        </div>
                      </td>
                      <td className="num col-csat">
                        {c.avg_csat != null ? <span className="csat-value">{Number(c.avg_csat).toFixed(1)}<small>/5</small></span> : <span className="muted-small">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedId && (
          <>
            <button type="button" className="customer-panel-scrim" aria-label="Close customer profile" onClick={() => selectCustomer("")} />
            <aside className="customer-panel card" aria-label="Customer profile">
              {detailQuery.isLoading ? (
                <div className="customer-panel-pad"><LoadingBlock rows={8} label="Opening customer profile…" /></div>
              ) : detailQuery.isError || !customer ? (
                <div className="customer-panel-pad">
                  <ErrorState message={errorMessage(detailQuery.error)} onRetry={() => detailQuery.refetch()} />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => selectCustomer("")}>Close</button>
                </div>
              ) : (
                <>
                  <div className="customer-panel-head">
                    <span className="card-kicker"><UserRound size={13} /> Customer profile</span>
                    <button type="button" className="icon-btn" onClick={() => selectCustomer("")} aria-label="Close customer profile"><X size={17} /></button>
                  </div>
                  <div className="customer-panel-scroll">
                    <div className="customer-hero">
                      <Avatar name={customer.name} size={56} />
                      <div>
                        <h2>{customer.name}</h2>
                        <span className="customer-hero-sub">{customer.company || customer.location || "Customer"}</span>
                        <span className="customer-hero-since">Customer since {formatShortDate(customer.created_at)}</span>
                      </div>
                    </div>

                    <div className="customer-contact-list">
                      {customer.email && <a className="contact-row" href={`mailto:${customer.email}`}><Mail size={14} /><span>{customer.email}</span></a>}
                      {customer.phone && <span className="contact-row"><MessageCircle size={14} /><span>{customer.phone}</span></span>}
                      {customer.location && <span className="contact-row"><MapPin size={14} /><span>{customer.location}</span></span>}
                      {customer.company && <span className="contact-row"><Building2 size={14} /><span>{customer.company}</span></span>}
                    </div>

                    <div className="customer-stat-grid">
                      <div><strong>{customer.conversation_count}</strong><span>Conversations</span></div>
                      <div><strong>{customer.open_count}</strong><span>Open now</span></div>
                      <div><strong>{customer.avg_csat != null ? `${Number(customer.avg_csat).toFixed(1)}/5` : "—"}</strong><span>Avg. CSAT</span></div>
                      <div><strong>{customer.last_interaction ? formatRelative(customer.last_interaction) : "—"}</strong><span>Last interaction</span></div>
                    </div>

                    <div className="customer-detail-section">
                      <div className="customer-detail-head"><span>Channels used</span></div>
                      <div className="channel-row">
                        {(customer.channels || []).length === 0 ? <span className="muted-small">No conversations yet.</span> : customer.channels.map((ch: string) => <ChannelTag key={ch} channel={ch} />)}
                      </div>
                    </div>

                    <div className="customer-detail-section">
                      <div className="customer-detail-head"><span>Tags</span>{savingTags && <Spinner size={13} />}</div>
                      <div className="tag-editor">
                        {(customer.tags || []).length === 0 && <span className="muted-small">No tags yet.</span>}
                        {(customer.tags || []).map((tag: string) => (
                          <span className="tag-pill" key={tag}>
                            {tag}
                            {canWrite && <button type="button" disabled={savingTags} onClick={() => removeTag(tag)} aria-label={`Remove tag ${tag}`}><X size={11} /></button>}
                          </span>
                        ))}
                      </div>
                      {canWrite && (
                        <div className="tag-add">
                          <input
                            className="input input-sm"
                            value={tagInput}
                            onChange={(e) => setTagInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
                            placeholder="Add a tag and press Enter"
                            maxLength={24}
                            aria-label="Add customer tag"
                          />
                          <button type="button" className="btn btn-secondary btn-sm" onClick={addTag} disabled={!tagInput.trim() || savingTags}><Plus size={14} /></button>
                        </div>
                      )}
                    </div>

                    {metaEntries.length > 0 && (
                      <div className="customer-detail-section">
                        <div className="customer-detail-head"><span>Profile details</span></div>
                        <dl className="extracted-list">
                          {metaEntries.map(([key, value]) => (
                            <div key={key}>
                              <dt>{titleCase(key)}</dt>
                              <dd>{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}

                    <div className="customer-detail-section">
                      <div className="customer-detail-head"><span className="inline-title"><Sparkles size={13} /> Extracted from conversations</span><small>{extracted.length} insight{extracted.length === 1 ? "" : "s"}</small></div>
                      {extracted.length === 0 ? (
                        <p className="muted-small">Run AI analysis on this customer's conversations to extract order details, preferences and recurring needs here.</p>
                      ) : (
                        <div className="customer-extracted-list">
                          {extracted.slice(0, 4).map((ex) => (
                            <Link key={ex.conversation_id} to={`/app/inbox/${ex.conversation_id}`} className="customer-extracted-item">
                              <div className="customer-extracted-top">
                                <strong>{ex.category}</strong>
                                <SentimentBadge sentiment={ex.sentiment} />
                              </div>
                              <p>{ex.summary}</p>
                              <span>{formatShortDate(ex.date)} · Open conversation <ArrowRight size={12} /></span>
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="customer-detail-section">
                      <div className="customer-detail-head"><span>Conversation history</span><small>{conversations.length} thread{conversations.length === 1 ? "" : "s"}</small></div>
                      {conversations.length === 0 ? (
                        <EmptyState compact icon={<MessageCircle size={18} />} title="No conversations yet" description="Threads from every channel will be listed here." />
                      ) : (
                        <div className="customer-history-list">
                          {conversations.map((c) => (
                            <Link to={`/app/inbox/${c.id}`} key={c.id} className="customer-history-item">
                              <div className="customer-history-top">
                                <strong>{c.subject}</strong>
                                <StatusPill status={c.status} />
                              </div>
                              <div className="customer-history-meta">
                                <ChannelTag channel={c.channel_type} size="sm" />
                                <span><Clock3 size={12} /> {formatShortDate(c.created_at)}</span>
                                <PriorityBadge priority={c.priority} />
                              </div>
                              {c.summary && <p>{c.summary}</p>}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </aside>
          </>
        )}
      </div>

      {!selectedId && customers.length > 0 && (
        <p className="customers-foot-note"><UserRound size={14} /> Select a customer to open their full profile, extracted information and conversation history.</p>
      )}
    </div>
  );
}
