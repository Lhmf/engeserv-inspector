import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Status = "OK" | "PROXIMO" | "VENCIDO" | "SEM_DATA";

export const STATUS_STYLE: Record<Status, { label: string; pill: string; dot: string; text: string; soft: string }> = {
  OK: { label: "Em dia", pill: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", dot: "bg-emerald-500", text: "text-emerald-600", soft: "from-emerald-500/15" },
  PROXIMO: { label: "Vence em breve", pill: "bg-amber-50 text-amber-800 ring-amber-600/25", dot: "bg-amber-400", text: "text-amber-600", soft: "from-amber-400/20" },
  VENCIDO: { label: "Vencido", pill: "bg-rose-50 text-rose-700 ring-rose-600/20", dot: "bg-rose-500", text: "text-rose-600", soft: "from-rose-500/15" },
  SEM_DATA: { label: "Sem laudo", pill: "bg-slate-100 text-slate-600 ring-slate-500/20", dot: "bg-slate-400", text: "text-slate-500", soft: "from-slate-400/15" },
};

export function StatusPill({ status, className }: { status: Status; className?: string }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset", s.pill, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} aria-hidden="true" />
      {s.label}
    </span>
  );
}

export function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export function daysText(days: number | null) {
  if (days === null) return "Sem data de vencimento";
  if (days < 0) return `Vencido há ${-days} dia${days === -1 ? "" : "s"}`;
  if (days === 0) return "Vence hoje";
  if (days === 1) return "Vence amanhã";
  if (days <= 60) return `Vence em ${days} dias`;
  const months = Math.round(days / 30);
  return `Vence em ~${months} ${months === 1 ? "mês" : "meses"}`;
}

export function formatBytes(n: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">{eyebrow}</p>}
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/70", className)}>{children}</div>;
}

export function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-14 text-center">
      <div className="mb-3 rounded-2xl bg-slate-100 p-3 text-slate-500">{icon}</div>
      <p className="font-semibold text-slate-700">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
    </div>
  );
}
