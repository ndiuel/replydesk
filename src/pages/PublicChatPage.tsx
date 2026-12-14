import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUp, CheckCheck, Clock3, Globe, MessageCircle, Moon, Send, Sun } from "lucide-react";
import { LogoMark } from "../components/Logo";
import { Spinner } from "../components/ui";
import { useTheme } from "../context/ThemeContext";
import { api, ApiError, errorMessage } from "../lib/api";
import { formatRelative, formatTime } from "../lib/format";

interface ChatInfo {
  workspace_name: string;
  channel_name: string;
  greeting: string;
}

interface ChatMessage {
  id: string;
  sender_type: "customer" | "agent" | "system";
  content: string;
  sent_at: string;
}

interface ThreadData {
  token: string;
  status: string;
  closed: boolean;
  customer: { name: string };
  workspace_name: string;
  channel_name: string;
  greeting: string;
  messages: ChatMessage[];
}

function storageKeyFor(key: string) {
  return `rd_chat_${key}`;
}

export default function PublicChatPage() {
  const { key = "" } = useParams<{ key: string }>();
  const { theme, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKeyFor(key));
    } catch {
      return null;
    }
  });
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [starting, setStarting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = "Live chat · ReplyDesk";
    return () => {
      document.title = "ReplyDesk — Every customer message is a clue";
    };
  }, []);

  const infoQuery = useQuery<ChatInfo>({
    queryKey: ["public-chat-info", key],
    queryFn: () => api<ChatInfo>(`/public/chat/${key}`, { workspaceId: null }),
    enabled: Boolean(key),
    retry: false,
  });

  const threadQuery = useQuery<ThreadData>({
    queryKey: ["public-thread", key, token],
    queryFn: () => api<ThreadData>(`/public/chat/${key}/thread/${token}`, { workspaceId: null }),
    enabled: Boolean(key && token),
    retry: false,
    refetchInterval: token ? 3500 : false,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (threadQuery.error instanceof ApiError && threadQuery.error.status === 404) {
      clearToken();
    }
  }, [threadQuery.error]);

  const messages = threadQuery.data?.messages ?? [];
  const lastMessageId = messages.length ? messages[messages.length - 1].id : null;

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [lastMessageId, token]);

  const info = infoQuery.data;
  const workspaceName = threadQuery.data?.workspace_name || info?.workspace_name || "Live chat";
  const greeting = threadQuery.data?.greeting || info?.greeting || "Hi there! How can we help you today?";
  const closed = Boolean(threadQuery.data?.closed);

  const monogram = useMemo(() => workspaceName.slice(0, 1).toUpperCase(), [workspaceName]);

  function clearToken() {
    try {
      if (key) sessionStorage.removeItem(storageKeyFor(key));
    } catch {
      /* ignore */
    }
    setToken(null);
  }

  function saveToken(next: string) {
    try {
      sessionStorage.setItem(storageKeyFor(key), next);
    } catch {
      /* ignore */
    }
    setToken(next);
  }

  const startChat = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) {
      setFormError("Please add your name, email and a message so the team can help.");
      return;
    }
    setStarting(true);
    try {
      const res = await api<{ token: string; customer: { name: string }; messages: ChatMessage[]; workspace_name: string; greeting: string }>(`/public/chat/${key}/session`, {
        method: "POST",
        body: form,
        workspaceId: null,
      });
      queryClient.setQueryData<ThreadData>(["public-thread", key, res.token], {
        token: res.token,
        status: "open",
        closed: false,
        customer: res.customer,
        workspace_name: res.workspace_name,
        channel_name: info?.channel_name || "Website chat",
        greeting: res.greeting || greeting,
        messages: res.messages,
      });
      saveToken(res.token);
      setDraft("");
      setForm({ name: "", email: "", message: "" });
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const sendMessage = async (e: FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !token || sending) return;
    setSendError(null);
    setSending(true);
    try {
      const res = await api<{ message: ChatMessage }>(`/public/chat/${key}/thread/${token}/messages`, {
        method: "POST",
        body: { content },
        workspaceId: null,
      });
      setDraft("");
      queryClient.setQueryData<ThreadData>(["public-thread", key, token], (old) => {
        if (!old) return old;
        return { ...old, closed: false, status: "open", messages: [...old.messages, res.message] };
      });
      window.setTimeout(() => threadQuery.refetch(), 800);
    } catch (err) {
      setSendError(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  if (!key || (infoQuery.isError && !info)) {
    return (
      <div className="chat-page">
        <div className="chat-unavailable">
          <LogoMark size={46} />
          <h1>This chat link isn't active</h1>
          <p>{infoQuery.isError ? errorMessage(infoQuery.error) : "Check that you opened the full chat link from the business."}</p>
          <Link to="/" className="btn btn-primary">Go to ReplyDesk</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="chat-page">
      <div className="chat-page-glow" aria-hidden="true" />
      <div className="chat-shell">
        <header className="chat-head">
          <div className="chat-brand">
            <span className="chat-monogram">{monogram}</span>
            <div>
              <strong>{workspaceName}</strong>
              <span className="chat-status"><span className="live-dot" /> Live chat · {threadQuery.data ? "Connected" : "Website widget"}</span>
            </div>
          </div>
          <div className="chat-head-actions">
            <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle color theme">
              {theme === "light" ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>

        {!token ? (
          <div className="chat-start">
            <div className="chat-start-copy">
              <span className="chat-hello-icon"><MessageCircle size={22} /></span>
              <h1>Hello! 👋</h1>
              <p>{greeting}</p>
            </div>
            <form className="chat-start-form" onSubmit={startChat}>
              {formError && <div className="form-error" role="alert">{formError}</div>}
              <div className="form-row-2">
                <label className="field">
                  <span>Your name</span>
                  <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="e.g. Adaeze Okafor" autoComplete="name" maxLength={80} required />
                </label>
                <label className="field">
                  <span>Email</span>
                  <input className="input" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="you@example.com" autoComplete="email" maxLength={160} required />
                </label>
              </div>
              <label className="field">
                <span>How can we help?</span>
                <textarea className="textarea" rows={4} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} placeholder="Tell us about an order, a product or anything else…" maxLength={2000} required />
              </label>
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={starting}>
                {starting ? <Spinner size={16} /> : <Send size={16} />} {starting ? "Starting chat…" : "Start live chat"}
              </button>
              <p className="chat-start-note">
                <Clock3 size={13} /> This is a live channel connected to {workspaceName}'s ReplyDesk inbox. Replies appear here as soon as the team responds.
              </p>
            </form>
          </div>
        ) : (
          <>
            <div className="chat-thread" ref={scrollRef}>
              <div className="chat-day"><span>Today</span></div>
              <div className="chat-msg chat-msg-agent chat-msg-greeting">
                <span className="chat-msg-avatar">{monogram}</span>
                <div className="chat-bubble-wrap">
                  <div className="chat-bubble">
                    <p>{greeting}</p>
                  </div>
                  <span className="chat-msg-meta">{workspaceName} team · Automated greeting</span>
                </div>
              </div>

              {threadQuery.isLoading && (
                <div className="chat-loading"><Spinner size={16} label="Loading your conversation…" /></div>
              )}

              {messages.map((m) => {
                const mine = m.sender_type === "customer";
                return (
                  <div key={m.id} className={`chat-msg ${mine ? "chat-msg-customer" : "chat-msg-agent"}`}>
                    {!mine && <span className="chat-msg-avatar">{monogram}</span>}
                    <div className="chat-bubble-wrap">
                      <div className="chat-bubble">
                        <p>{m.content}</p>
                      </div>
                      <span className="chat-msg-meta">
                        {formatTime(m.sent_at)}
                        {mine && <CheckCheck size={13} aria-label="Sent" />}
                        {!mine && `· ${threadQuery.data?.customer?.name ? "Support team" : "Team"}`}
                      </span>
                    </div>
                  </div>
                );
              })}

              {closed && (
                <div className="chat-closed-note">
                  <CheckCheck size={15} /> This conversation was marked resolved by the team. Send a message below if you still need help — it will reopen automatically.
                </div>
              )}
            </div>

            <form className="chat-composer" onSubmit={sendMessage}>
              {sendError && <div className="form-error chat-send-error" role="alert">{sendError}</div>}
              <div className="chat-composer-row">
                <textarea
                  className="chat-input"
                  rows={1}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage(e as unknown as FormEvent);
                    }
                  }}
                  placeholder="Write a message…"
                  maxLength={2000}
                  aria-label="Message"
                />
                <button type="submit" className="chat-send-btn" disabled={sending || !draft.trim()} aria-label="Send message">
                  {sending ? <Spinner size={16} /> : <ArrowUp size={18} />}
                </button>
              </div>
              <div className="chat-composer-foot">
                <span><Globe size={12} /> Messages are delivered live to the ReplyDesk inbox.</span>
                <button type="button" className="chat-new-btn" onClick={() => { clearToken(); setDraft(""); setSendError(null); }}>
                  <ArrowLeft size={12} /> Start a new chat
                </button>
              </div>
            </form>
          </>
        )}
        <footer className="chat-foot">
          <span>Powered by <strong>ReplyDesk</strong></span>
          <span>{formatRelative(new Date())}</span>
        </footer>
      </div>
    </div>
  );
}
