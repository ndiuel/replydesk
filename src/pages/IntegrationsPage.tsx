import { useMemo, useState, type FormEvent } from "react";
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
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Radio,
  Send,
  Settings2,
  ShieldCheck,
  Webhook,
  X,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { EmptyState, ErrorState, LoadingBlock, Modal, Spinner } from "../components/ui";
import { formatShortDate } from "../lib/format";

const ENV_HELP: Record<string, string> = {
  WHATSAPP_ACCESS_TOKEN: "Permanent System User token with whatsapp_business_messaging permission",
  WHATSAPP_PHONE_NUMBER_ID: "Phone number ID from Meta Business Manager → WhatsApp → API Setup",
  WHATSAPP_APP_SECRET: "App Secret used to verify X-Hub-Signature-256 on inbound webhooks",
  WHATSAPP_VERIFY_TOKEN: "Any strong random string — enter the same value in Meta's webhook setup",
  RESEND_API_KEY: "API key from resend.com with permission to send from your verified domain",
  EMAIL_FROM: "Verified sender, e.g. Hearth & Home <support@yourdomain.com>",
  EMAIL_WEBHOOK_SECRET: "Strong random secret; inbound requests must send it as x-replydesk-secret",
  EMAIL_INBOUND_ADDRESS: "Optional mailbox address that inbound email is delivered to",
};

const TYPE_META: Record<string, { label: string; icon: any; tone: string; blurb: string }> = {
  website: { label: "Website live chat", icon: Globe, tone: "website", blurb: "A real, working channel. Customers chat from a public link or popup widget and their messages land in the Inbox in real time." },
  whatsapp: { label: "WhatsApp Business", icon: MessageCircle, tone: "whatsapp", blurb: "Meta WhatsApp Cloud API adapter. Inbound webhooks are signature-verified and outbound replies use the Graph API." },
  email: { label: "Email", icon: Mail, tone: "email", blurb: "Resend outbound adapter plus a signed JSON inbound webhook. Replies thread by customer and subject." },
};

function CopyButton({ value, label = "Copy", onCopied, small = true }: { value: string; label?: string; onCopied: (value: string) => void; small?: boolean }) {
  return (
    <button type="button" className={`btn btn-secondary ${small ? "btn-sm" : ""}`} onClick={() => onCopied(value)}>
      <Copy size={13} /> {label}
    </button>
  );
}

export default function IntegrationsPage() {
  const { workspace, workspaceId, role } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: "Website live chat", greeting: "Hi there! Ask us about any product, order or delivery — a real person will reply here shortly." });
  const [editing, setEditing] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({ name: "", greeting: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string>("");
  const [connectorInputs, setConnectorInputs] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const integrationsQuery = useQuery<any>({
    queryKey: ["integrations", workspaceId],
    queryFn: () => api("/integrations"),
    enabled: Boolean(workspaceId),
  });

  const data = integrationsQuery.data;
  const channels: any[] = data?.channels ?? [];
  const canManage = Boolean(data?.roles?.canManage);
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  const websiteChannels = useMemo(() => channels.filter((c) => c.channel_type === "website"), [channels]);
  const whatsappChannel = channels.find((c) => c.channel_type === "whatsapp");
  const emailChannel = channels.find((c) => c.channel_type === "email");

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
  };

  const patchChannel = async (channelId: string, body: Record<string, any>, actionLabel: string) => {
    setBusy(channelId);
    setBusyAction(actionLabel);
    try {
      const res = await api<any>(`/integrations/channels/${channelId}`, { method: "PATCH", body });
      refresh();
      toast(
        actionLabel === "saved"
          ? "Channel settings saved."
          : res.channel?.connection_status === "connected"
            ? `${TYPE_META[res.channel.channel_type]?.label || "Channel"} is now live.`
            : "Channel switched to demo mode. Replies are simulated until you reconnect.",
        "success",
      );
      return true;
    } catch (err) {
      toast(errorMessage(err), "error");
      return false;
    } finally {
      setBusy(null);
      setBusyAction("");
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
      if (res.channel?.id) navigator.clipboard?.writeText(res.channel.public_url).then(() => toast("New chat link copied to clipboard.", "info")).catch(() => undefined);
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
    const ok = await patchChannel(editing.id, { name: editForm.name, greeting: editForm.greeting }, "saved");
    if (ok) setEditing(null);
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

  const renderConnectorSetup = (channel: any) => {
    const type = channel.channel_type;
    const isWhatsApp = type === "whatsapp";
    const env = isWhatsApp ? data.whatsapp : data.email;
    const connected = channel.connection_status === "connected";
    const inputValue = connectorInputs[channel.id] ?? (isWhatsApp ? channel.config?.phone_number_id || "" : channel.config?.inbound_address || data.email.inbound_address || "");

    return (
      <div className="connector-setup">
        <div className="connector-setup-head">
          <span className="connector-webhook">
            <Webhook size={12} /> <code>{isWhatsApp ? data.whatsapp.webhook_url : data.email.webhook_url}</code>
            <CopyButton value={isWhatsApp ? data.whatsapp.webhook_url : data.email.webhook_url} label="" onCopied={(v) => copy(v, "Webhook URL copied.")} />
          </span>
        </div>

        {connected ? (
          <div className="connector-live-box">
            <div>
              <strong>{isWhatsApp ? "WhatsApp Cloud API is connected" : "Email delivery is connected"}</strong>
              <span>
                {isWhatsApp
                  ? `Phone number ID ${channel.config?.phone_number_id || "—"} · Graph API ${data.whatsapp.api_version}. Outbound replies go through Meta; inbound webhooks are signature-verified.`
                  : `Inbound mailbox ${channel.config?.inbound_address || data.email.inbound_address || "—"} · outbound via Resend. Inbound webhook requires the x-replydesk-secret header.`}
              </span>
            </div>
            {canManage && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => patchChannel(channel.id, { action: "use_demo" }, "demo")} disabled={busy === channel.id}>
                {busy === channel.id ? <Spinner size={13} /> : <Radio size={13} />} Switch to demo mode
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="connector-demo-note">
              <Info size={15} />
              <p>
                <strong>Demo mode is active.</strong> Seeded conversations are clearly labelled “Demo data”, and any reply you send is saved with a <em>Simulated delivery</em> badge — nothing is sent to {isWhatsApp ? "WhatsApp" : "email"}. No fake connection is shown.
              </p>
            </div>
            {env.configured ? (
              canManage ? (
                <div className="connector-connect-row">
                  <label className="field">
                    <span>{isWhatsApp ? "WhatsApp Phone number ID" : "Inbound email address"}</span>
                    <input
                      className="input input-sm"
                      value={inputValue}
                      onChange={(e) => setConnectorInputs((prev) => ({ ...prev, [channel.id]: e.target.value }))}
                      placeholder={isWhatsApp ? "e.g. 123456789012345" : "support@yourdomain.com"}
                      disabled={busy === channel.id}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy === channel.id || !inputValue.trim()}
                    onClick={() =>
                      patchChannel(
                        channel.id,
                        isWhatsApp ? { action: "verify_connect", phone_number_id: inputValue.trim() } : { action: "verify_connect", inbound_address: inputValue.trim() },
                        "connect",
                      )
                    }
                  >
                    {busy === channel.id ? <Spinner size={15} /> : <ShieldCheck size={15} />} Verify &amp; go live
                  </button>
                </div>
              ) : (
                <p className="muted-small">Netlify environment variables are configured. An Owner or Admin can verify and switch this connector live.</p>
              )
            ) : (
              <div className="connector-env">
                <div className="connector-env-title"><Settings2 size={14} /> Add these Netlify environment variables to enable the live connector</div>
                <div className="env-chip-list">
                  {env.missing_env.map((key: string) => (
                    <span className="env-chip" key={key} title={ENV_HELP[key] || key}><code>{key}</code></span>
                  ))}
                </div>
                <p className="muted-small">
                  Set them in <strong>Netlify → Project configuration → Environment variables</strong> (scope: Functions), then redeploy. Secrets stay server-side and are never returned by the API or shown in the browser.
                </p>
                <details className="env-details">
                  <summary>What each variable is for</summary>
                  <ul>
                    {env.missing_env.map((key: string) => (
                      <li key={key}><code>{key}</code> — {ENV_HELP[key] || "Required by the connector."}</li>
                    ))}
                  </ul>
                </details>
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="page page-integrations">
      <div className="page-head">
        <div>
          <span className="eyebrow">Channels &amp; integrations</span>
          <h1 className="page-title">Meet customers where they already are</h1>
          <p className="page-sub">Website live chat is live out of the box. WhatsApp and email run as clearly labelled demo connectors until you add provider credentials to Netlify — then the same inbox handles real deliveries.</p>
        </div>
        <div className="page-actions">
          {canManage ? <button type="button" className="btn btn-primary" onClick={() => { setCreateForm({ name: "Website live chat", greeting: "Hi there! Ask us about any product, order or delivery — a real person will reply here shortly." }); setFormError(null); setCreateOpen(true); }}><Plus size={16} /> New live chat channel</button> : <span className="subtle-chip"><ShieldCheck size={14} /> Channel settings require Owner or Admin</span>}
        </div>
      </div>

      <div className="integration-legend">
        <div className="legend-item"><span className="connector-status is-live"><CheckCircle2 size={13} /> Live</span><span>Messages are delivered through the real channel right now.</span></div>
        <div className="legend-item"><span className="connector-status is-demo"><Radio size={13} /> Demo connector</span><span>Seeded demo data; replies are saved with <em>Simulated delivery</em>.</span></div>
        <div className="legend-item"><ShieldCheck size={15} /><span>Credentials live only in Netlify environment variables. The database stores a reference name, never a secret.</span></div>
      </div>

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
                  <p className="box-desc">Send this link to customers or open it to test the real end-to-end flow: your message appears in this workspace's Inbox instantly, and replies show up in the chat.</p>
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
                    <span className={`connector-status ${whatsappChannel.connection_status === "connected" ? "is-live" : "is-demo"}`}>
                      {whatsappChannel.connection_status === "connected" ? <><CheckCircle2 size={13} /> Live</> : <><Radio size={13} /> Demo connector</>}
                    </span>
                  </div>
                  <p>{TYPE_META.whatsapp.blurb}</p>
                </div>
              </div>
              <span className="subtle-chip">{whatsappChannel.conversation_count} conversation{whatsappChannel.conversation_count === 1 ? "" : "s"}</span>
            </div>
            {renderConnectorSetup(whatsappChannel)}
          </section>
        )}

        {/* EMAIL */}
        {emailChannel && (
          <section className="card integration-card">
            <div className="integration-head">
              <div className="integration-title">
                <span className="integration-icon integration-icon-email"><Mail size={22} /></span>
                <div>
                  <div className="integration-name-row">
                    <h2>{emailChannel.name}</h2>
                    <span className={`connector-status ${emailChannel.connection_status === "connected" ? "is-live" : "is-demo"}`}>
                      {emailChannel.connection_status === "connected" ? <><CheckCircle2 size={13} /> Live</> : <><Radio size={13} /> Demo connector</>}
                    </span>
                  </div>
                  <p>{TYPE_META.email.blurb}</p>
                </div>
              </div>
              <span className="subtle-chip">{emailChannel.conversation_count} conversation{emailChannel.conversation_count === 1 ? "" : "s"}</span>
            </div>
            {renderConnectorSetup(emailChannel)}
          </section>
        )}
      </div>

      <section className="card integration-architecture">
        <div className="card-head">
          <div>
            <h2>How messages flow</h2>
            <p>Every channel ends at a Netlify Function and is stored in Netlify Database — no other backend server.</p>
          </div>
          <span className="subtle-chip"><Send size={13} /> Provider → Netlify → ReplyDesk</span>
        </div>
        <div className="flow-row">
          <div className="flow-step"><span className="flow-num">1</span><strong>Customer sends a message</strong><span>Website chat page, WhatsApp Cloud API webhook, or inbound email webhook.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">2</span><strong>Netlify Function normalizes it</strong><span>Channel adapter verifies signatures, finds the workspace + customer, and writes the conversation.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">3</span><strong>Netlify Database stores it</strong><span>Workspace-scoped rows in Postgres. The Inbox and Pain Radar read the same source of truth.</span></div>
          <div className="flow-arrow" aria-hidden>→</div>
          <div className="flow-step"><span className="flow-num">4</span><strong>Agent replies</strong><span>The channel adapter delivers live when connected, or saves with a clearly labelled simulated delivery in demo mode.</span></div>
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
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)} disabled={busy === editing?.id}>Cancel</button>
            <button type="submit" form="edit-channel-form" className="btn btn-primary" disabled={busy === editing?.id}>{busy === editing?.id ? <Spinner size={15} /> : <Check size={15} />} {busy === editing?.id ? "Saving…" : "Save changes"}</button>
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
    </div>
  );
}
