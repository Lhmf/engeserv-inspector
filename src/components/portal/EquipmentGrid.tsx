"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronRight, FileText, Gauge, MapPin, Search } from "lucide-react";
import type { PortalEquipment } from "@/lib/portal-data";
import { cn } from "@/lib/utils";
import { CycleBar } from "./motion";
import { daysText, EmptyState, formatDate, STATUS_STYLE, StatusPill, type Status } from "./kit";

const FILTERS: Array<{ key: "" | Status; label: string }> = [
  { key: "", label: "Todos" },
  { key: "VENCIDO", label: "Vencidos" },
  { key: "PROXIMO", label: "Vencem em breve" },
  { key: "OK", label: "Em dia" },
  { key: "SEM_DATA", label: "Sem laudo" },
];

const ORDER: Record<Status, number> = { VENCIDO: 0, PROXIMO: 1, SEM_DATA: 2, OK: 3 };

export function EquipmentGrid({ equipments, initialStatus }: { equipments: PortalEquipment[]; initialStatus?: string }) {
  const reduce = useReducedMotion();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"" | Status>(FILTERS.some((f) => f.key === initialStatus) ? (initialStatus as Status) : "");
  const [site, setSite] = useState("");
  const sites = useMemo(() => Array.from(new Map(equipments.filter((e) => e.site).map((e) => [e.site!.id, e.site!.name])).entries()), [equipments]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { "": equipments.length };
    for (const e of equipments) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [equipments]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return equipments
      .filter((e) => !status || e.status === status)
      .filter((e) => !site || e.site?.id === site)
      .filter((e) => !q || [e.tag, e.description, e.typeLabel, e.manufacturer, e.site?.name, e.fluidType].some((v) => v?.toLowerCase().includes(q)))
      .sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999) || a.tag.localeCompare(b.tag));
  }, [equipments, query, status, site]);

  if (!equipments.length) {
    return <EmptyState icon={<Gauge className="h-6 w-6" />} title="Nenhum equipamento cadastrado ainda" text="Assim que a EngeServ cadastrar seus equipamentos, eles aparecem aqui com a situação de cada laudo." />;
  }

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por TAG, tipo, fabricante, unidade…"
            aria-label="Buscar equipamentos"
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/15"
          />
        </div>
        {sites.length > 1 && (
          <select
            value={site}
            onChange={(e) => setSite(e.target.value)}
            aria-label="Unidade"
            className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-cyan-500"
          >
            <option value="">Todas as unidades</option>
            {sites.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filtrar por situação">
        {FILTERS.map((f) => {
          const active = status === f.key;
          return (
            <button
              key={f.key || "all"}
              role="tab"
              aria-selected={active}
              onClick={() => setStatus(f.key)}
              className={cn(
                "relative inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition",
                active ? "text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300",
              )}
            >
              {active && <motion.span layoutId="eq-filter" className="absolute inset-0 rounded-full bg-slate-900" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
              {f.key && <span className={cn("relative h-2 w-2 rounded-full", STATUS_STYLE[f.key].dot)} aria-hidden="true" />}
              <span className="relative">{f.label}</span>
              <span className={cn("relative rounded-full px-1.5 text-xs", active ? "bg-white/20" : "bg-slate-100 text-slate-500")}>{counts[f.key] || 0}</span>
            </button>
          );
        })}
      </div>

      <motion.ul layout className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence mode="popLayout">
          {list.map((e, i) => (
            <motion.li
              key={e.id}
              className="min-w-0"
              layout
              initial={reduce ? false : { opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.35, delay: Math.min(i, 10) * 0.03, ease: [0.22, 1, 0.36, 1] }}
            >
              <Link
                href={`/portal/equipamentos/${e.id}`}
                className="group block h-full rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(15,23,42,0.12)] ring-1 ring-slate-200/70 transition hover:-translate-y-0.5 hover:ring-cyan-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-bold tracking-tight text-slate-900">{e.tag}</p>
                    <p className="truncate text-sm text-slate-500">{e.description || e.typeLabel}</p>
                  </div>
                  <StatusPill status={e.status} />
                </div>
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className={cn("font-semibold", STATUS_STYLE[e.status].text)}>{daysText(e.daysLeft)}</span>
                    <span className="text-slate-400">{e.dueDate ? `até ${formatDate(e.dueDate)}` : ""}</span>
                  </div>
                  <CycleBar used={e.cycleUsed} status={e.status} />
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{e.site?.name || e.typeLabel}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    {e.docsCount > 0 && (
                      <span className="flex items-center gap-1">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" /> {e.docsCount}
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-cyan-600" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
      {!list.length && <p className="mt-8 text-center text-sm text-slate-500">Nenhum equipamento com esses filtros.</p>}
    </div>
  );
}
