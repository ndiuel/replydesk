import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  Info,
  KeyRound,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Webhook,
  X,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { EmptyState, ErrorState, LoadingBlock, Modal, Spinner } from "../components/ui";
import { formatRelative, formatShortDate } from "../lib/format";

const TYPE_META: Record<string, { label: string; blurb: string }> = {
  website: { label: "Website live chat", blurb: "Live right now. Customers chat from your public link or popup widget and messages land in the Inbox immediately." },
  whatsapp: { label: "WhatsApp Business", blurb: "Connect your WhatsApp Business number in a few clicks. Inbound messages are signature-verified and replies go out through Meta's Cloud API." },
  email: { label: "Gmail / Google Workspace", blurb: "Connect a Gmail or Google Workspace mailbox with an App Password. ReplyDesk imports inbox mail and sends replies from the same Gmail thread." },
};

function CopyButton({ value, label = "Copy", onCopied, small = true }: { value: string; label?: string; onCopied: (value: string) => void; small?: boolean }) {
  return (
    <button type="button" className={`btn btn-secondary ${small ? "btn-sm" : ""}`} onClick={() => onCopied(value)} disabled={!value}>
      <Copy size={13} /> {label}
    </button>
  );
}

export default function IntegrationsPage() {
  const { workspace, workspaceId, role } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "Website live chat", greeting: "Hi there! Ask us about any product, order or delivery — a real person will reply here shortly." });
  const [editing, setEditing] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({ name: "", greeting: "" });
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const [connectModal, setConnectModal] = useState<"whatsapp" | "gmail" | null>(null);
  const [waForm, setWaForm] = useState({ phone_number_id: "", access_token: "", app_secret: "" });
  const [gmForm, setGmForm] = useState({ email: "", app_password: "" });
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [syncingIds, setSyncingIds] = useState<Record<string, boolean>>({});
  const [disconnectTarget, setDisconnectTarget] = useState<any | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const autoOpenedRef = useRef(false);
  const connectParam = searchParams.get("connect");

  const integrationsQuery = useQuery<any>({
    queryKey: ["integrations", workspaceId],
    queryFn: () => api("/integrations"),
    enabled: Boolean(workspaceId),
  });

  const data = integrationsQuery.data;
  const channels: any[] = data?.channels ?? [];
  const canManage = Boolean(data?.roles?.canManage);
  const vaultReady = data?.connectorVaultReady !== false;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const websiteChannels = useMemo(() => channels.filter((c) => c.channel_type === "website"), [channels]);
  const whatsappChannel = channels.find((c) => c.channel_type === "whatsapp");
  const emailChannel = channels.find((c) => c.channel_type === "email");
  const gmailConnected = Boolean(emailChannel && emailChannel.connection_status === "connected" && emailChannel.config?.provider === "gmail");
  const legacyEmailConnected = Boolean(emailChannel && emailChannel.connection_status === "connected" && emailChannel.config?.provider !== "gmail");
  const whatsappConnected = whatsappChannel?.connection_status === "connected";

  // Deep link from the onboarding checklist: /app/integrations?connect=whatsapp|gmail
  useEffect(() => {
    if (!data || autoOpenedRef.current || !connectParam) return;
    if (connectParam === "whatsapp" || connectParam === "gmail") {
      autoOpenedRef.current = true;
      if (canManage && vaultReady) openConnect(connectParam);
      const next = new URLSearchParams(searchParams);
      next.delete("connect");
      setSearchParams(next, { replace: true });
    }
  }, [data, connectParam, canManage, vaultReady]);

  const copy = async (value: string, message = "Copied to clipboard.") => {
    try {
      await navigator.clipboard.writeText(value);
      toast(message, "success");
    } catch {
      toast("Couldn't copy automatically — select and copy the text manually.", "error");
    }
  };

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["integrations", workspaceId] });
    queryClient.invalidateQueries({ queryKey: ["inbox-counts"] });
    queryClient.invalidateQueries({ queryKey: ["conversations"] });
  };

  const patchChannel = async (channelId: string, body: Record<string, any>, label: string, successMessage: string) => {
    setBusy(label);
    try {
      const res = await api<any>(`/integrations/channels/${channelId}`, { method: "PATCH", body });
      refresh();
      toast(successMessage, "success");
      return res;
    } catch (err) {
      toast(errorMessage(err), "error");
      return null;
    } finally {
      setBusy(null);
    }
  };

  const createWebsiteChannel = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!createForm.name.trim() || !createForm.greeting.trim()) {
      setFormError("Add a channel name and greeting.");
      return;
    }
    setBusy("create");
    try {
      const res = await api<any>("/integrations/channels", { method: "POST", body: { channel_type: "website", ...createForm } });
      refresh();
      setCreateOpen(false);
      toast("Live chat channel created. Share its link or embed the widget.", "success");
      if (res.channel?.public_url) navigator.clipboard?.writeText(res.channel.public_url).then(() => toast("New chat link copied to clipboard.", "info")).catch(() => undefined);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const openEdit = (channel: any) => {
    setEditing(channel);
    setEditForm({ name: channel.name, greeting: channel.config?.greeting || "" });
    setFormError(null);
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const res = await patchChannel(editing.id, { name: editForm.name, greeting: editForm.greeting }, `edit-${editing.id}`, "Channel settings saved.");
    if (res) setEditing(null);
  };

  function openConnect(kind: "whatsapp" | "gmail") {
    setConnectError(null);
    if (kind === "whatsapp") setWaForm({ phone_number_id: "", access_token: "", app_secret: "" });
    else setGmForm({ email: "", app_password: "" });
    setConnectModal(kind);
  }

  const submitWhatsApp = async (e: FormEvent) => {
    e.preventDefault();
    if (!whatsappChannel) return;
    setConnectError(null);
    if (!waForm.phone_number_id.trim() || !waForm.access_token.trim() || !waForm.app_secret.trim()) {
      setConnectError("Fill in the Phone number ID, permanent access token and App secret.");
      return;
    }
    setConnecting(true);
    try {
      await api(`/integrations/channels/${whatsappChannel.id}`, { method: "PATCH", body: { action: "verify_connect", ...waForm } });
      refresh();
      setConnectModal(null);
      toast("WhatsApp is live. New messages sent to your business number will appear in the Inbox.", "success");
    } catch (err) {
      setConnectError(errorMessage(err));
    } finally {
      setConnecting(false);
    }
  };

  const triggerEmailSync = async (channelId: string) => {
    setSyncingIds((s) => ({ ...s, [channelId]: true }));
    try {
      const res = await fetch("/jobs/email-sync", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json", "x-workspace-id": workspaceId || "" },
        body: JSON.stringify({ channelId }),
      });
      if (!res.ok && res.status !== 202) throw new Error("sync trigger failed");
    } catch {
      toast("Gmail is connected, but the first sync could not be started. Use “Sync now” in a moment.", "info");
    } finally {
      window.setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ["integrations", workspaceId] });
        setSyncingIds((s) => ({ ...s, [channelId]: false }));
      }, 9000);
      window.setTimeout(() => queryClient.invalidateQueries({ queryKey: ["integrations", workspaceId] }), 20000);
    }
  };

  const submitGmail = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailChannel) return;
    setConnectError(null);
    if (!gmForm.email.trim() || !gmForm.app_password.trim()) {
      setConnectError("Enter your Gmail address and the 16-character Google App Password.");
      return;
    }
    setConnecting(true);
    try {
      await api(`/integrations/channels/${emailChannel.id}`, { method: "PATCH", body: { action: "connect_gmail", email: gmForm.email, app_password: gmForm.app_password } });
      refresh();
      setConnectModal(null);
      toast("Gmail connected. Importing recent inbox messages in the background…", "success");
      void triggerEmailSync(emailChannel.id);
    } catch (err) {
      setConnectError(errorMessage(err));
    } finally {
      setConnecting(false);
    }
  };

  const syncNow = async (channel: any) => {
    toast("Checking the Gmail mailbox for new messages…", "info");
    await triggerEmailSync(channel.id);
    void channel;
  };

  const confirmDisconnect = async () => {
    if (!disconnectTarget) return;
    setDisconnecting(true);
    try {
      await api(`/integrations/channels/${disconnectTarget.id}`, { method: "PATCH", body: { action: "use_demo" } });
      refresh();
      toast(`${disconnectTarget.channel_type === "email" ? "Gmail" : "WhatsApp"} disconnected. The connector is back in demo mode.`, "success");
      setDisconnectTarget(null);
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setDisconnecting(false);
    }
  };

  if (integrationsQuery.isLoading) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Integrations</span><h1 className="page-title">Loading channels…</h1></div></div>
        <div className="card"><LoadingBlock rows={6} label="Loading channel configuration" /></div>
      </div>
    );
  }
  if (integrationsQuery.isError || !data) {
    return (
      <div className="page">
        <div className="page-head"><div><span className="eyebrow">Integrations</span><h1 className="page-title">Integrations</h1></div></div>
        <ErrorState message={errorMessage(integrationsQuery.error)} onRetry={() => integrationsQuery.refetch()} />
      </div>
    );
  }

  const waWebhook = whatsappChannel?.webhook_url || data.whatsapp?.webhook_url || `${origin}/api/webhooks/whatsapp`;
  const waVerifyToken = whatsappChannel?.verify_token || "";
  const gmConnecting = connecting && connectModal === "gmail";
  const waConnecting = connecting && connectModal === "whatsapp";

  return (
    <div className="page page-integrations">
      <div className="page-head">
        <div>
          <span className="eyebrow">Channels &amp; integrations</span>
          <h1 className="page-title">Meet customers where they already are</h1>
          <p className="page-sub">Start with live chat immediately, then connect WhatsApp and Gmail in a few clicks. No technical setup, no server configuration — connections are verified, encrypted and stored securely for this workspace.</p>
        </div>
        <div className="page-actions">
          {canManage ? <button type="button" className="btn btn-primary" onClick={() => { setCreateForm({ name: "Website live chat", greeting: "Hi there! Ask us about any product, order or delivery — a real person will reply here shortly." }); setFormError(null); setCreateOpen(true); }}><Plus size={16} /> New live chat channel</button> : <span className="subtle-chip"><ShieldCheck size={14} /> Only Owners and Admins can connect channels</span>}
        </div>
      </div>

      <div className="integration-legend">
        <div className="legend-item"><span className="connector-status is-live"><CheckCircle2 size={13} /> Live</span><span>Messages are read and replies are delivered right now.</span></div>
        <div className="legend-item"><span className="connector-status is-demo"><Radio size={13} /> Demo mode</span><span>Seeded demo data; replies are saved with <em>Simulated delivery</em>.</span></div>
        <div className="legend-item"><ShieldCheck size={15} /><span>Your login credentials are encrypted for this workspace and never shown again.</span></div>
      </div>

      {!vaultReady && (
        <div className="inline-alert inline-alert-error" role="alert">
          <Info size={16} />
          <div><strong>Connector setup is temporarily unavailable</strong><span>Secure credential storage is not enabled on this deployment yet. Live chat and the demo workspace still work normally.</span></div>
        </div>
      )}

      {/* WEBSITE LIVE CHAT */}
      {websiteChannels.length === 0 ? (
        <section className="card integration-card">
          <EmptyState icon={<Globe size={22} />} title="No website chat channel yet" description="Create one to start receiving real customer messages in your Inbox." action={canManage ? <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><Plus size={15} /> Create live chat channel</button> : undefined} />
        </section>
      ) : (
        websiteChannels.map((channel) => {
          const embedCode = `<script src="${origin}/embed.js" data-replydesk-chat="${channel.public_url}" data-label="Chat with us" async></script>`;
          return (
            <section className="card integration-card integration-website" key={channel.id}>
              <div className="integration-head">
                <div className="integration-title">
                  <span className="integration-icon integration-icon-website"><Globe size={22} /></span>
                  <div>
                    <div className="integration-name-row">
                      <h2>{channel.name}</h2>
                      <span className="connector-status is-live"><CheckCircle2 size={13} /> Live · working now</span>
                    </div>
                    <p>{TYPE_META.website.blurb}</p>
                  </div>
                </div>
                <div className="integration-head-actions">
                  <span className="subtle-chip">{channel.conversation_count} conversation{channel.conversation_count === 1 ? "" : "s"}</span>
                  {canManage && <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(channel)}><Pencil size={13} /> Edit name &amp; greeting</button>}
                </div>
              </div>

              <div className="website-channel-grid">
                <div className="website-channel-box">
                  <div className="box-label"><ExternalLink size={14} /> Shareable chat link</div>
                  <p className="box-desc">Send this link to customers or open it to test the real flow: their message appears in this workspace's Inbox instantly, and your reply shows up in the chat.</p>
                  <div className="copy-row">
                    <input className="input" readOnly value={channel.public_url} onFocus={(e) => e.currentTarget.select()} aria-label="Public chat link" />
                    <CopyButton value={channel.public_url} onCopied={(v) => copy(v, "Chat link copied.")} />
                    <a className="btn btn-primary btn-sm" href={channel.public_url} target="_blank" rel="noreferrer"><ArrowUpRight size={14} /> Open chat</a>
                  </div>
                  <div className="website-channel-meta">
                    <span><strong>Greeting:</strong> “{channel.config?.greeting || "—"}”</span>
                    <span>Created {formatShortDate(channel.created_at)}</span>
                  </div>
                </div>
                <div className="website-channel-box">
                  <div className="box-label"><Code2 size={14} /> Popup chat widget for any website</div>
                  <p className="box-desc">Paste this before <code>&lt;/body&gt;</code> on your site. It adds a lightweight chat button that opens this live chat in a popup window — no iframe, no external scripts.</p>
                  <div className="code-block">
                    <pre>{embedCode}</pre>
                    <CopyButton value={embedCode} label="Copy code" onCopied={(v) => copy(v, "Widget code copied.")} />
                  </div>
                </div>
              </div>
            </section>
          );
        })
      )}

      <div className="integration-two-col">
        {/* WHATSAPP */}
        {whatsappChannel && (
          <section className="card integration-card">
            <div className="integration-head">
              <div className="integration-title">
                <span className="integration-icon integration-icon-whatsapp"><MessageCircle size={22} /></span>
                <div>
                  <div className="integration-name-row">
                    <h2>{whatsappChannel.name}</h2>
                    <span className={`connector-status ${whatsappConnected ? "is-live" : "is-demo"}`}>
                      {whatsappConnected ? <><CheckCircle2 size={13} /> Live</> : <><Radio size={13} /> Demo mode</>}
                    </span>
                  </div>
                  <p>{TYPE_META.whatsapp.blurb}</p>
                </div>
              </div>
              <span className="subtle-chip">{whatsappChannel.conversation_count} conversation{whatsappChannel.conversation_count === 1 ? "" : "s"}</span>
            </div>

            {whatsappConnected ? (
              <div className="connector-live-wrap">
                <div className="connector-live-box">
                  <div>
                    <strong>{whatsappChannel.config?.verified_name ? `${whatsappChannel.config.verified_name} is connected` : "WhatsApp Business is connected"}</strong>
                    <span>
                      {whatsappChannel.config?.display_phone_number ? `${whatsappChannel.config.display_phone_number} · ` : ""}
                      Connected {whatsappChannel.config?.connected_at ? formatRelative(whatsappChannel.config.connected_at) : "just now"}. Customer messages arrive automatically and your replies are delivered through Meta.
                    </span>
                  </div>
                  {canManage && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDisconnectTarget(whatsappChannel)} disabled={busy === `disconnect-${whatsappChannel.id}`}>
                      <X size={13} /> Disconnect
                    </button>
                  )}
                </div>
                <p className="connector-helper"><ShieldCheck size={14} /> Your Meta access token and app secret are encrypted for this workspace and never displayed again.</p>
              </div>
            ) : (
              <>
                <div className="connector-demo-note">
                  <Info size={15} />
                  <p>
                    <strong>Demo mode is on.</strong> Seeded WhatsApp conversations are labelled “Demo data” and replies are saved with a <em>Simulated delivery</em> badge — nothing is sent until you connect your number.
                  </p>
                </div>
                <div className="connector-cta-row">
                  <div className="connector-cta-copy">
                    <strong>Connect your WhatsApp Business number</strong>
                    <span>You'll need a Meta Business account and a WhatsApp app. ReplyDesk shows you exactly what to paste and verifies it with Meta before going live.</span>
                  </div>
                  {canManage ? (
                    <button type="button" className="btn btn-primary" onClick={() => openConnect("whatsapp")} disabled={!vaultReady || !whatsappChannel.verify_token}>
                      <MessageCircle size={16} /> Connect WhatsApp
                    </button>
                  ) : (
                    <span className="muted-small">Ask a workspace Owner or Admin to connect the number.</span>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {/* GMAIL / EMAIL */}
        {emailChannel && (
          <section className="card integration-card">
            <div className="integration-head">
              <div className="integration-title">
                <span className="integration-icon integration-icon-email"><Mail size={22} /></span>
                <div>
                  <div className="integration-name-row">
                    <h2>{emailChannel.name}</h2>
                    <span className={`connector-status ${emailChannel.connection_status === "connected" ? "is-live" : "is-demo"}`}>
                      {emailChannel.connection_status === "connected" ? <><CheckCircle2 size={13} /> Live</> : <><Radio size={13} /> Demo mode</>}
                    </span>
                  </div>
                  <p>{TYPE_META.email.blurb}</p>
                </div>
              </div>
              <span className="subtle-chip">{emailChannel.conversation_count} conversation{emailChannel.conversation_count === 1 ? "" : "s"}</span>
            </div>

            {gmailConnected ? (
              <div className="connector-live-wrap">
                <div className="connector-live-box">
                  <div>
                    <strong>{emailChannel.config?.gmail_email || emailChannel.name} is connected</strong>
                    <span>
                      {syncingIds[emailChannel.id] || !emailChannel.config?.last_sync_at
                        ? "Importing recent inbox messages and checking for new mail…"
                        : `Last checked ${formatRelative(emailChannel.config.last_sync_at)}. New mail is imported automatically every few minutes; replies are sent from this Gmail address in the same thread.`}
                    </span>
                    {emailChannel.config?.last_sync_error && <span className="connector-sync-error">{emailChannel.config.last_sync_error}</span>}
                  </div>
                  {canManage && (
                    <div className="connector-live-actions">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => syncNow(emailChannel)} disabled={Boolean(syncingIds[emailChannel.id])}>
                        {syncingIds[emailChannel.id] ? <Spinner size={13} /> : <RefreshCw size={13} />} {syncingIds[emailChannel.id] ? "Syncing…" : "Sync now"}
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDisconnectTarget(emailChannel)} disabled={busy === `disconnect-${emailChannel.id}`}>
                        <X size={13} /> Disconnect
                      </button>
                    </div>
                  )}
                </div>
                <p className="connector-helper"><ShieldCheck size={14} /> Your Google App Password is encrypted for this workspace and never displayed again. Revoke it anytime from your Google Account.</p>
              </div>
            ) : legacyEmailConnected ? (
              <div className="connector-live-wrap">
                <div className="connector-live-box">
                  <div>
                    <strong>Email is connected</strong>
                    <span>This workspace uses ReplyDesk's forwarded email adapter. To use a Gmail mailbox instead, disconnect it first.</span>
                  </div>
                  {canManage && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDisconnectTarget(emailChannel)} disabled={busy === `disconnect-${emailChannel.id}`}>
                      <X size={13} /> Disconnect
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="connector-demo-note">
                  <Info size={15} />
                  <p>
                    <strong>Demo mode is on.</strong> Seeded email conversations are labelled “Demo data” and replies are saved with a <em>Simulated delivery</em> badge — nothing is sent until you connect a mailbox.
                  </p>
                </div>
                <div className="connector-cta-row">
                  <div className="connector-cta-copy">
                    <strong>Connect Gmail or Google Workspace</strong>
                    <span>Use a Google App Password — no developer setup. ReplyDesk imports recent inbox messages and sends replies from the same Gmail thread.</span>
                  </div>
                  {canManage ? (
                    <button type="button" className="btn btn-primary" onClick={() => openConnect("gmail")} disabled={!vaultReady}>
                      <Mail size={16} /> Connect Gmail
                    </button>
                  ) : (
                    <span className="muted-small">Ask a workspace Owner or Admin to connect the mailbox.</span>
                  )}
                </div>
              </>
            )}
          </section>
        )}
      </div>

      <section className="card integration-architecture">
        <div className="card-head">
          <div>
            <h2>How messages flow</h2>
            <p>Every channel ends at a Netlify Function and is stored in your workspace's Netlify Database — no other backend server.</p>
          </div>
          <span className="subtle-chip"><Send size={13} /> Provider → Netlify → ReplyDesk</span>
        </div>
        <div className="flow-row">
          <div className="flow-step"><span className="flow-num">1</span><strong>Customer sends a message</strong><span>Website chat page, WhatsApp Cloud API webhook, or your connected Gmail inbox.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">2</span><strong>Netlify Function normalizes it</strong><span>Channel adapters verify signatures or mailbox credentials, find your workspace + customer, and write the conversation.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">3</span><strong>Netlify Database stores it</strong><span>Workspace-scoped rows in Postgres. The Inbox and Pain Radar read the same source of truth.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">4</span><strong>Agent replies</strong><span>The channel adapter delivers live through the connected channel, or saves with a clearly labelled simulated delivery in demo mode.</span></div>
        </div>
      </section>

      {/* Create website channel modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New live chat channel"
        description="Create another public chat link — useful for a campaign page, a second brand or a specific product line."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)} disabled={busy === "create"}>Cancel</button>
            <button type="submit" form="create-channel-form" className="btn btn-primary" disabled={busy === "create"}>{busy === "create" ? <Spinner size={15} /> : <Plus size={15} />} {busy === "create" ? "Creating…" : "Create live chat channel"}</button>
          </>
        }
      >
        <form id="create-channel-form" onSubmit={createWebsiteChannel} className="form-stack">
          {formError && <div className="form-error" role="alert">{formError}</div>}
          <label className="field">
            <span>Channel name</span>
            <input className="input" required maxLength={80} value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Christmas campaign chat" />
          </label>
          <label className="field">
            <span>Greeting message</span>
            <textarea className="textarea" rows={3} required maxLength={400} value={createForm.greeting} onChange={(e) => setCreateForm((f) => ({ ...f, greeting: e.target.value }))} placeholder="Hi there! How can we help?" />
            <small className="field-hint">Shown at the top of the customer's chat before they send their first message.</small>
          </label>
        </form>
      </Modal>

      {/* Edit website channel modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit live chat channel"
        description="Update the internal channel name and the greeting customers see."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={busy === `edit-${editing?.id}`}>Cancel</button>
            <button type="submit" form="edit-channel-form" className="btn btn-primary" disabled={busy === `edit-${editing?.id}`}>{busy === `edit-${editing?.id}` ? <Spinner size={15} /> : <Check size={15} />} {busy === `edit-${editing?.id}` ? "Saving…" : "Save changes"}</button>
          </>
        }
      >
        <form id="edit-channel-form" onSubmit={saveEdit} className="form-stack">
          <label className="field">
            <span>Channel name</span>
            <input className="input" required maxLength={80} value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
          </label>
          <label className="field">
            <span>Greeting message</span>
            <textarea className="textarea" rows={3} required maxLength={400} value={editForm.greeting} onChange={(e) => setEditForm((f) => ({ ...f, greeting: e.target.value }))} />
          </label>
          <p className="muted-small">Changes go live immediately for new and existing chat sessions.</p>
        </form>
      </Modal>

      {/* WhatsApp connect modal */}
      <Modal
        open={connectModal === "whatsapp"}
        onClose={() => { if (!waConnecting) setConnectModal(null); }}
        title="Connect WhatsApp Business"
        description="Link your WhatsApp Cloud API number. ReplyDesk verifies the details with Meta, then stores them encrypted for this workspace."
        width={600}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConnectModal(null)} disabled={waConnecting}>Cancel</button>
            <button type="submit" form="wa-connect-form" className="btn btn-primary" disabled={waConnecting || !waForm.phone_number_id.trim() || !waForm.access_token.trim() || !waForm.app_secret.trim()}>
              {waConnecting ? <Spinner size={15} /> : <ShieldCheck size={15} />} {waConnecting ? "Verifying with Meta…" : "Verify & go live"}
            </button>
          </>
        }
      >
        <form id="wa-connect-form" onSubmit={submitWhatsApp} className="form-stack">
          {connectError && <div className="form-error" role="alert">{connectError}</div>}
          <div className="connect-step">
            <span className="connect-step-num">1</span>
            <div>
              <strong>Tell Meta where to send your messages</strong>
              <p>In <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer" className="text-link">Meta for Developers <ExternalLink size={12} /></a>, open your WhatsApp app → <em>Configuration → Webhook → Edit</em>. Paste these two values and subscribe to the <code>messages</code> field.</p>
              <div className="connect-copy-grid">
                <div>
                  <span className="connect-copy-label">Callback URL</span>
                  <div className="copy-row">
                    <input className="input input-sm" readOnly value={waWebhook} onFocus={(e) => e.currentTarget.select()} aria-label="WhatsApp webhook callback URL" />
                    <CopyButton value={waWebhook} onCopied={(v) => copy(v, "Callback URL copied.")} />
                  </div>
                </div>
                <div>
                  <span className="connect-copy-label">Verify token</span>
                  <div className="copy-row">
                    <input className="input input-sm" readOnly value={waVerifyToken} onFocus={(e) => e.currentTarget.select()} aria-label="WhatsApp webhook verify token" placeholder="Refreshing token…" />
                    <CopyButton value={waVerifyToken} onCopied={(v) => copy(v, "Verify token copied.")} />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="connect-step">
            <span className="connect-step-num">2</span>
            <div>
              <strong>Paste your WhatsApp credentials</strong>
              <p>Find the Phone number ID under <em>WhatsApp → API Setup</em>, create a <em>permanent</em> access token for a System User, and copy the App Secret from <em>App settings → Basic</em>.</p>
              <div className="form-stack connect-fields">
                <label className="field">
                  <span>Phone number ID</span>
                  <input className="input" value={waForm.phone_number_id} onChange={(e) => setWaForm((f) => ({ ...f, phone_number_id: e.target.value }))} placeholder="e.g. 1234567890123456" autoComplete="off" spellCheck={false} />
                </label>
                <label className="field">
                  <span>Permanent access token</span>
                  <input className="input" type="password" value={waForm.access_token} onChange={(e) => setWaForm((f) => ({ ...f, access_token: e.target.value }))} placeholder="Paste the System User token" autoComplete="off" spellCheck={false} />
                </label>
                <label className="field">
                  <span>App secret</span>
                  <input className="input" type="password" value={waForm.app_secret} onChange={(e) => setWaForm((f) => ({ ...f, app_secret: e.target.value }))} placeholder="32-character Meta app secret" autoComplete="off" spellCheck={false} />
                </label>
              </div>
            </div>
          </div>

          <div className="connect-safety"><ShieldCheck size={15} /><span>We test these with Meta before saving. Secrets are encrypted before storage, never shown again, and only messages sent to your business number are read.</span></div>
        </form>
      </Modal>

      {/* Gmail connect modal */}
      <Modal
        open={connectModal === "gmail"}
        onClose={() => { if (!gmConnecting) setConnectModal(null); }}
        title="Connect Gmail or Google Workspace"
        description="Import recent inbox messages and reply from your Gmail address in the same thread. Uses a Google App Password — no developer setup."
        width={580}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setConnectModal(null)} disabled={gmConnecting}>Cancel</button>
            <button type="submit" form="gm-connect-form" className="btn btn-primary" disabled={gmConnecting || !gmForm.email.trim() || !gmForm.app_password.trim()}>
              {gmConnecting ? <Spinner size={15} /> : <ShieldCheck size={15} />} {gmConnecting ? "Checking your mailbox…" : "Verify & connect Gmail"}
            </button>
          </>
        }
      >
        <form id="gm-connect-form" onSubmit={submitGmail} className="form-stack">
          {connectError && <div className="form-error" role="alert">{connectError}</div>}
          <div className="connect-guide">
            <div className="connect-guide-item">
              <span className="connect-guide-num">1</span>
              <div><strong>Turn on 2-Step Verification</strong><p>Google App Passwords require 2-Step Verification on the account.</p><a className="text-link" href="https://myaccount.google.com/security" target="_blank" rel="noreferrer">Open Google Security <ExternalLink size={12} /></a></div>
            </div>
            <div className="connect-guide-item">
              <span className="connect-guide-num">2</span>
              <div><strong>Create an App Password</strong><p>Open Google App Passwords, create one named “ReplyDesk” and copy the 16-character password.</p><a className="text-link" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">Open Google App Passwords <ExternalLink size={12} /></a></div>
            </div>
            <div className="connect-guide-item">
              <span className="connect-guide-num">3</span>
              <div><strong>Enter your mailbox details</strong><p>ReplyDesk signs in securely to verify the mailbox, then imports up to 30 recent inbox messages.</p></div>
            </div>
          </div>
          <div className="form-stack connect-fields">
            <label className="field">
              <span>Gmail or Google Workspace address</span>
              <input className="input" type="email" value={gmForm.email} onChange={(e) => setGmForm((f) => ({ ...f, email: e.target.value }))} placeholder="support@yourcompany.com" autoComplete="off" spellCheck={false} />
            </label>
            <label className="field">
              <span>Google App Password <small>(16 characters, spaces are fine)</small></span>
              <input className="input" type="password" value={gmForm.app_password} onChange={(e) => setGmForm((f) => ({ ...f, app_password: e.target.value }))} placeholder="abcd efgh ijkl mnop" autoComplete="off" spellCheck={false} />
            </label>
          </div>
          <div className="connect-safety"><ShieldCheck size={15} /><span>Use a dedicated support mailbox where possible. The App Password is encrypted for this workspace, never shown again, and can be revoked from your Google Account at any time. New mail is checked every few minutes, or instantly with “Sync now”.</span></div>
        </form>
      </Modal>

      {/* Disconnect confirmation */}
      <Modal
        open={Boolean(disconnectTarget)}
        onClose={() => { if (!disconnecting) setDisconnectTarget(null); }}
        title={disconnectTarget ? `Disconnect ${disconnectTarget.channel_type === "email" ? "Gmail" : "WhatsApp"}?` : "Disconnect"}
        description="The channel returns to demo mode and its saved credentials are permanently deleted. Existing conversations stay in your Inbox."
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDisconnectTarget(null)} disabled={disconnecting}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={confirmDisconnect} disabled={disconnecting}>{disconnecting ? <Spinner size={15} /> : <X size={15} />} {disconnecting ? "Disconnecting…" : "Disconnect channel"}</button>
          </>
        }
      >
        <div className="connect-safety"><KeyRound size={15} /><span>No new messages will arrive from this channel and replies will be saved as simulated until you reconnect it. You can reconnect at any time.</span></div>
      </Modal>
    </div>
  );
}
