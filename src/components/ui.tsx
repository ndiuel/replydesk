import { useEffect, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  Clock3,
  Globe,
  LoaderCircle,
  Mail,
  MessageCircle,
  Minus,
  RefreshCw,
  X,
} from "lucide-react";
import { initials, channelLabel, titleCase } from "../lib/format";

const AVATAR_PALETTE = ["#D9644A", "#2F7D6B", "#5B6ABF", "#B07A3B", "#A3487A", "#3E7CB1", "#7C6A3F", "#C2623E"];

function colorForName(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 33 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function Avatar({ name, color, size = 36, className = "", square = false }: { name: string; color?: string | null; size?: number; className?: string; square?: boolean }) {
  const style: CSSProperties = {
    width: size,
    height: size,
    fontSize: Math.max(10, Math.round(size * 0.34)),
    background: color || colorForName(name || "?"),
    borderRadius: square ? Math.round(size * 0.28) : "50%",
  };
  return (
    <span className={`avatar ${className}`} style={style} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function ChannelIcon({ channel, size = 15 }: { channel: string; size?: number }) {
  if (channel === "email") return <Mail size={size} aria-hidden="true" />;
  if (channel === "whatsapp") return <MessageCircle size={size} aria-hidden="true" />;
  return <Globe size={size} aria-hidden="true" />;
}

export function ChannelTag({ channel, label = true, size = "md" }: { channel: string; label?: boolean; size?: "sm" | "md" }) {
  return (
    <span className={`channel-tag channel-${channel} channel-tag-${size}`} title={channelLabel(channel)}>
      <ChannelIcon channel={channel} size={size === "sm" ? 12 : 14} />
      {label && <span>{channelLabel(channel)}</span>}
    </span>
  );
}

export function StatusPill({ status }: { status: string }) {
  return <span className={`status-pill status-${status}`}>{titleCase(status)}</span>;
}

export function PriorityBadge({ priority, dotOnly = false }: { priority: string; dotOnly?: boolean }) {
  if (dotOnly) return <span className={`priority-dot priority-${priority}`} title={`${titleCase(priority)} priority`} aria-label={`${titleCase(priority)} priority`} />;
  return <span className={`priority-badge priority-${priority}`}>{titleCase(priority)}</span>;
}

export function SentimentBadge({ sentiment }: { sentiment?: string | null }) {
  if (!sentiment) return null;
  const label = sentiment === "negative" ? "Negative" : sentiment === "positive" ? "Positive" : sentiment === "mixed" ? "Mixed" : "Neutral";
  return (
    <span className={`badge sentiment-${sentiment}`}>
      <span className="badge-dot" />
      {label}
    </span>
  );
}

export function TrendBadge({ trend, pct }: { trend: string; pct?: number | null }) {
  if (trend === "rising") {
    return (
      <span className="trend-badge trend-rising">
        <ArrowUpRight size={13} aria-hidden /> {pct != null ? `${Math.abs(pct)}%` : "Rising"}
      </span>
    );
  }
  if (trend === "falling") {
    return (
      <span className="trend-badge trend-falling">
        <ArrowDownRight size={13} aria-hidden /> {pct != null ? `${Math.abs(pct)}%` : "Falling"}
      </span>
    );
  }
  if (trend === "new") {
    return (
      <span className="trend-badge trend-new">
        <ArrowUpRight size={13} aria-hidden /> New
      </span>
    );
  }
  return (
    <span className="trend-badge trend-stable">
      <Minus size={13} aria-hidden /> Steady
    </span>
  );
}

export function Spinner({ size = 16, label }: { size?: number; label?: string }) {
  return (
    <span className="spinner-wrap" role="status">
      <LoaderCircle size={size} className="spin" aria-hidden />
      {label && <span>{label}</span>}
    </span>
  );
}

export function LoadingBlock({ label = "Loading…", rows = 3 }: { label?: string; rows?: number }) {
  return (
    <div className="loading-block" role="status" aria-live="polite">
      <div className="loading-head">
        <Spinner size={15} />
        <span>{label}</span>
      </div>
      <div className="skeleton-lines">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton-line" style={{ width: `${[92, 78, 64, 84, 58][i % 5]}%` }} />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry, compact = false }: { message: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <div className={`state-box state-error ${compact ? "state-compact" : ""}`} role="alert">
      <div className="state-icon state-icon-error">
        <AlertTriangle size={22} aria-hidden />
      </div>
      <div>
        <strong>Something went wrong</strong>
        <p>{message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} aria-hidden /> Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`state-box state-empty ${compact ? "state-compact" : ""}`}>
      <div className="state-icon">{icon ?? <Check size={22} aria-hidden />}</div>
      <div>
        <strong>{title}</strong>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  // Portal to <body> so position: fixed stays viewport-relative even inside animated page containers.
  return createPortal(
    <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={title} style={{ maxWidth: width }}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function StatDelta({ value, suffix = "%", invert = false, points = false }: { value: number | null | undefined; suffix?: string; invert?: boolean; points?: boolean }) {
  if (value == null) return <span className="delta delta-flat">No prior data</span>;
  const positive = invert ? value < 0 : value > 0;
  const negative = invert ? value > 0 : value < 0;
  const cls = value === 0 ? "delta delta-flat" : positive ? "delta delta-up" : negative ? "delta delta-down" : "delta delta-flat";
  const arrow = value > 0 ? "▲" : value < 0 ? "▼" : "•";
  const abs = Math.abs(value);
  const shown = points ? `${abs.toFixed(1)} pts` : `${abs}${suffix}`;
  return (
    <span className={cls}>
      <span aria-hidden>{arrow}</span> {shown}
    </span>
  );
}

export function Clock({ children }: { children: ReactNode }) {
  return (
    <span className="inline-meta">
      <Clock3 size={13} aria-hidden /> {children}
    </span>
  );
}
