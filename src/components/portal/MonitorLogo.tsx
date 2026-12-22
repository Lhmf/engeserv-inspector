/** Marca do EngeServ Monitor (app do cliente), distinta do EngeServ Inspector. */
export function MonitorLogo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="mon-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="0.55" stopColor="#0ea5e9" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="116" fill="url(#mon-bg)" />
      <path d="M256 92 L392 140 V252 C392 340 333 398 256 424 C179 398 120 340 120 252 V140 Z" fill="#0b1b33" fillOpacity="0.22" stroke="#fff" strokeWidth="26" strokeLinejoin="round" />
      <path d="M150 268 H212 L238 210 L270 318 L296 250 H362" fill="none" stroke="#fff" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="362" cy="250" r="20" fill="#fff" />
    </svg>
  );
}
