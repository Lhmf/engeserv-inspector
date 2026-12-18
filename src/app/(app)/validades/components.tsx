"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDate, cn } from "@/lib/utils";
import type { ValidadeStatus } from "@/lib/validades";
import { Eye, ChevronLeft, ChevronRight, FileText } from "lucide-react";

export interface ValidadeItem {
  equipmentId: string;
  equipmentTag: string;
  equipmentType: string;
  equipmentDescription?: string | null;
  clientId?: string;
  clientName: string;
  clientCnpj?: string | null;
  clientTradeName?: string | null;
  lastApprovedAt: Date | null;
  periodicityMonths: number | null;
  nextDueDate: Date | null;
  status: ValidadeStatus;
  reportId?: string | null;
  reportNumber?: string | null;
  laudoSource?: "APP" | "BIBLIOTECA" | null;
  libraryDocName?: string | null;
  libraryDocUrl?: string | null;
}

/** Laudo vigente: do app (abre o laudo) ou da biblioteca (abre o arquivo). */
function LaudoLink({ item, compact }: { item: ValidadeItem; compact?: boolean }) {
  if (item.reportId) {
    return (
      <Link href={`/reports/${item.reportId}`} className="font-medium text-navy hover:underline">
        {item.reportNumber || "Abrir"}
      </Link>
    );
  }
  if (item.laudoSource === "BIBLIOTECA" && item.libraryDocUrl) {
    return (
      <a href={item.libraryDocUrl} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-[220px] items-center gap-1 font-medium text-navy hover:underline" title={item.libraryDocName || undefined}>
        <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-blue-700">Biblioteca</span>
        {!compact && <span className="truncate">{item.libraryDocName}</span>}
      </a>
    );
  }
  return <span className="text-slate-400">Sem laudo</span>;
}

export function parseValidade(v: any): ValidadeItem {
  return {
    ...v,
    lastApprovedAt: v.lastApprovedAt ? new Date(v.lastApprovedAt) : null,
    nextDueDate: v.nextDueDate ? new Date(v.nextDueDate) : null,
  };
}

export function formatCnpj(cnpj?: string | null) {
  const d = (cnpj || "").replace(/\D/g, "");
  if (d.length === 14) return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (d.length === 11) return d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return cnpj || "—";
}

export const STATUS_LABELS: Record<ValidadeStatus, string> = {
  VENCIDO: "Vencido",
  PROXIMO: "Vence em 30 dias",
  OK: "Em dia",
  SEM_DATA: "Sem data",
};

export const STATUS_COLORS: Record<ValidadeStatus, string> = {
  VENCIDO: "bg-rose-100 text-rose-700 border-rose-200",
  PROXIMO: "bg-amber-100 text-amber-700 border-amber-200",
  OK: "bg-emerald-100 text-emerald-700 border-emerald-200",
  SEM_DATA: "bg-slate-100 text-slate-500 border-slate-200",
};

export const STATUS_BG: Record<ValidadeStatus, string> = {
  VENCIDO: "border-l-rose-500",
  PROXIMO: "border-l-amber-500",
  OK: "border-l-emerald-500",
  SEM_DATA: "border-l-slate-400",
};

export function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  const colors: Record<string, string> = {
    slate: "border-slate-200",
    rose: "border-rose-200 bg-rose-50",
    amber: "border-amber-200 bg-amber-50",
    emerald: "border-emerald-200 bg-emerald-50",
  };
  return (
    <div className={cn("rounded-xl border bg-white p-4 shadow-sm", colors[color])}>
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn("text-2xl font-bold", color === "rose" ? "text-rose-700" : color === "amber" ? "text-amber-700" : color === "emerald" ? "text-emerald-700" : "text-slate-800")}>
        {value}
      </p>
    </div>
  );
}

export function ValidadeTable({ items }: { items: ValidadeItem[] }) {
  const getDaysLeft = (nextDueDate: Date | null) => {
    if (!nextDueDate) return null;
    const d = new Date(nextDueDate);
    if (isNaN(d.getTime())) return null;
    return Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  };
  
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {items.length === 0 ? (
        <EmptyState title="Nenhum equipamento encontrado" description="Tente ajustar os filtros" />
      ) : (
        <>
          {/* Mobile cards (< md) */}
          <div className="space-y-3 p-4 md:hidden">
            {items.map((item) => {
              const daysLeft = getDaysLeft(item.nextDueDate);
              return (
                <div
                  key={item.equipmentId}
                  className={cn("rounded-xl border border-slate-200 bg-white p-4 shadow-sm", item.status === "VENCIDO" && "border-l-4 border-l-rose-500")}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{item.equipmentTag}</p>
                      <p className="truncate text-sm text-slate-500">{item.equipmentDescription || item.equipmentType.replace(/_/g, " ")}</p>
                    </div>
                    <Badge variant="outline" className={STATUS_COLORS[item.status]}>
                      {STATUS_LABELS[item.status]}
                    </Badge>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-sm">
                    <div>
                      <p className="text-xs uppercase text-slate-400">Laudo</p>
                      <p className="truncate text-slate-700"><LaudoLink item={item} compact /></p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-slate-400">Próxima</p>
                      <p className="text-slate-700">{item.nextDueDate ? formatDate(item.nextDueDate) : "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-slate-400">Última</p>
                      <p className="text-slate-700">{item.lastApprovedAt ? formatDate(item.lastApprovedAt) : "—"}</p>
                    </div>
                    <div>
                      <p className="text-xs uppercase text-slate-400">Prazo</p>
                      <p className={cn("font-medium", daysLeft !== null && daysLeft <= 0 ? "text-rose-600" : daysLeft !== null && daysLeft <= 60 ? "text-amber-600" : "text-slate-700")}>
                        {daysLeft !== null ? (daysLeft <= 0 ? `${Math.abs(daysLeft)}d vencido` : `${daysLeft}d`) : "—"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex gap-2">
                    {item.reportId && (
                      <Link
                        href={`/reports/${item.reportId}`}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-navy/30 px-4 py-2 text-sm font-medium text-navy hover:bg-navy/5"
                      >
                        <FileText className="w-4 h-4" />
                        Laudo
                      </Link>
                    )}
                    <Link
                      href={`/equipamentos/${item.equipmentId}`}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90 transition-colors"
                    >
                      <Eye className="w-4 h-4" />
                      Ver equipamento
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table (md+) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">TAG</th>
                  <th className="px-4 py-3 text-left">Descrição</th>
                  <th className="px-4 py-3 text-left">Laudo</th>
                  <th className="px-4 py-3 text-left">Última</th>
                  <th className="px-4 py-3 text-left">Próxima</th>
                  <th className="px-4 py-3 text-left">Dias</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const daysLeft = getDaysLeft(item.nextDueDate);
                  return (
                    <tr key={item.equipmentId} className={cn("hover:bg-slate-50", item.status === "VENCIDO" && "bg-rose-50/50")}>
                      <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">{item.equipmentTag}</td>
                      <td className="px-4 py-3 text-slate-600"><span className="block max-w-[220px] truncate">{item.equipmentDescription || item.equipmentType.replace(/_/g, " ")}</span></td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <LaudoLink item={item} />
                      </td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{item.lastApprovedAt ? formatDate(item.lastApprovedAt) : "—"}</td>
                      <td className="px-4 py-3 text-slate-500 whitespace-nowrap">{item.nextDueDate ? formatDate(item.nextDueDate) : "—"}</td>
                      <td className="px-4 py-3">
                        {daysLeft !== null ? (
                          <span className={cn("font-medium", daysLeft <= 0 ? "text-rose-600" : daysLeft <= 60 ? "text-amber-600" : "text-slate-600")}>
                            {daysLeft <= 0 ? `${Math.abs(daysLeft)}d vencido` : `${daysLeft}d`}
                          </span>
                        ) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={STATUS_COLORS[item.status]}>
                          {STATUS_LABELS[item.status]}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/equipamentos/${item.equipmentId}`}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-navy px-3 py-2 text-sm font-medium text-white hover:bg-navy/90 active:scale-95 transition-all"
                        >
                          <Eye className="w-4 h-4" />
                          Ver
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export function ValidadeCalendar({ items, initialMonth }: { items: ValidadeItem[]; initialMonth?: Date | null }) {
  const [currentMonth, setCurrentMonth] = useState(initialMonth || new Date());

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();

  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => setCurrentMonth(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentMonth(new Date(year, month + 1, 1));

  // Build an object: "YYYY-MM-DD" -> ValidadeItem[]
  const eventsByDay: Record<string, ValidadeItem[]> = {};
  items.forEach((item) => {
    if (!item.nextDueDate) return;
    const d = new Date(item.nextDueDate);
    if (isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!eventsByDay[key]) eventsByDay[key] = [];
    eventsByDay[key].push(item);
  });

  const monthNames = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Month header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <button
          onClick={prevMonth}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-100 active:scale-95 transition-all"
          aria-label="Mês anterior"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h3 className="text-lg font-semibold text-slate-800">{monthNames[month]} {year}</h3>
        <button
          onClick={nextMonth}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-slate-100 active:scale-95 transition-all"
          aria-label="Próximo mês"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500 py-2 border-b border-slate-100">
        {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
          <div key={d} className="py-1">{d}</div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7">
        {Array.from({ length: firstDay }).map((_, i) => (
          <div key={`empty-${i}`} className="min-h-[80px] p-1 border-b border-r border-slate-100" />
        ))}
        {Array.from({ length: daysInMonth }).map((_, i) => {
          const day = i + 1;
          const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const dayEvents = eventsByDay[key] || [];
          const isToday = new Date().getFullYear() === year && new Date().getMonth() === month && new Date().getDate() === day;

          return (
            <div key={day} className={cn("min-h-[80px] p-1 border-b border-r border-slate-100", isToday && "bg-navy/5")}>
              <span className={cn("inline-flex items-center justify-center w-6 h-6 text-xs rounded-full", isToday && "bg-navy text-white font-bold")}>
                {day}
              </span>
              {dayEvents.slice(0, 3).map((ev) => (
                <Link key={ev.equipmentId} href={`/equipamentos/${ev.equipmentId}`}
                  className={cn("flex min-h-7 items-center rounded px-1 text-[10px] leading-tight truncate mt-0.5 active:opacity-70", ev.status === "VENCIDO" ? "bg-rose-100 text-rose-700" : ev.status === "PROXIMO" ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700")}
                >
                  {ev.equipmentTag}
                </Link>
              ))}
              {dayEvents.length > 3 && (
                <span className="text-[10px] text-slate-400 ml-1">+{dayEvents.length - 3}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
