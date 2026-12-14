export function LogoMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true" className="logo-mark">
      <rect width="40" height="40" rx="12" fill="#16362E" />
      <rect x="0.5" y="0.5" width="39" height="39" rx="11.5" stroke="rgba(255,255,255,0.10)" />
      <path d="M12.5 28.5C12.5 20.8 17.8 15 26.5 14.2" stroke="#F5EFE3" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M12.5 28.5C12.5 16.4 21 8.4 33.2 8" stroke="#F5EFE3" strokeOpacity="0.42" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12.5" cy="28.5" r="3.6" fill="#EE7A55" />
      <circle cx="12.5" cy="28.5" r="1.4" fill="#FFF4EA" />
    </svg>
  );
}

export function Logo({ light = false, compact = false, size = 34 }: { light?: boolean; compact?: boolean; size?: number }) {
  return (
    <span className={`logo ${light ? "logo-light" : ""} ${compact ? "logo-compact" : ""}`}>
      <LogoMark size={size} />
      {!compact && (
        <span className="logo-word">
          Reply<span>Desk</span>
        </span>
      )}
    </span>
  );
}
