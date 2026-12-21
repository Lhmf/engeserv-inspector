"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Download, ExternalLink, FileImage, FileSpreadsheet, FileText, FolderOpen, LayoutList, Layers, Search, ShieldCheck } from "lucide-react";
import type { PortalDocument } from "@/lib/portal-data";
import { DOCUMENT_TYPE_COLOR, DOCUMENT_TYPE_LABEL, DOCUMENT_TYPES } from "@/lib/document-library";
import { cn } from "@/lib/utils";
import { EmptyState, formatBytes, formatDate } from "./kit";
import { downloadUrl } from "./download-set";
import { EquipmentFolders } from "./EquipmentFolders";

type Report = { id: string; number: string; equipment: { id: string; tag: string } | null; inspectionDate: string | null; expiresAt: string | null };

function iconFor(doc: PortalDocument) {
  if (doc.mimeType.startsWith("image/")) return FileImage;
  if (/sheet|excel|csv/.test(doc.mimeType) || /\.(xlsx?|csv)$/i.test(doc.name)) return FileSpreadsheet;
  return FileText;
}

export function DocumentBrowser({ documents, reports, initialType }: { documents: PortalDocument[]; reports: Report[]; initialType?: string }) {
  const reduce = useReducedMotion();
  const [type, setType] = useState(DOCUMENT_TYPES.some((t) => t.value === initialType) ? initialType! : "");
  const [query, setQuery] = useState("");
  const [equipment, setEquipment] = useState("");
  const [view, setView] = useState<"vasos" | "lista">(initialType ? "lista" : "vasos");

  const types = useMemo(() => DOCUMENT_TYPES.filter((t) => documents.some((d) => d.type === t.value)), [documents]);
  const equipments = useMemo(
    () =>
      Array.from(new Map(documents.flatMap((d) => [...(d.equipment ? [d.equipment] : []), ...d.linkedEquipments]).map((e) => [e.id, e.tag])).entries()).sort((a, b) =>
        a[1].localeCompare(b[1], "pt-BR", { numeric: true }),
      ),
    [documents],
  );
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return documents
      .filter((d) => !type || d.type === type)
      .filter((d) => !equipment || d.equipment?.id === equipment || d.linkedEquipments.some((e) => e.id === equipment))
      .filter((d) => !q || [d.name, d.equipment?.tag, d.site, DOCUMENT_TYPE_LABEL[d.type]].some((v) => v?.toLowerCase().includes(q)));
  }, [documents, type, equipment, query]);
  const showReports = (!type || type === "LAUDO") && !query && reports.filter((r) => !equipment || r.equipment?.id === equipment).length > 0;

  if (!documents.length && !reports.length) {
    return <EmptyState icon={<FolderOpen className="h-6 w-6" />} title="Nenhum documento disponível ainda" text="Quando a EngeServ liberar laudos, prontuários e certificados, eles aparecem aqui." />;
  }

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome, TAG, unidade…"
            aria-label="Buscar documentos"
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/15"
          />
        </div>
        {equipments.length > 0 && (
          <select value={equipment} onChange={(e) => setEquipment(e.target.value)} aria-label="Equipamento" className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-cyan-500">
            <option value="">Todos os equipamentos</option>
            {equipments.map(([id, tag]) => (
              <option key={id} value={id}>
                {tag}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mt-3 inline-flex rounded-xl bg-white p-1 ring-1 ring-slate-200" role="tablist" aria-label="Organização">
        {([["vasos", "Por equipamento", Layers], ["lista", "Todos os arquivos", LayoutList]] as const).map(([v, label, Icon]) => (
          <button
            key={v}
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn("inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition", view === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
          >
            <Icon className="h-4 w-4" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {view === "vasos" ? (
        <EquipmentFolders documents={documents} query={query} equipment={equipment} />
      ) : (
      <>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Tipo de documento">
        {[{ value: "", label: "Todos" }, ...types].map((t) => {
          const active = type === t.value;
          const count = t.value ? documents.filter((d) => d.type === t.value).length : documents.length;
          return (
            <button
              key={t.value || "all"}
              role="tab"
              aria-selected={active}
              onClick={() => setType(t.value)}
              className={cn("relative inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition", active ? "text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-slate-300")}
            >
              {active && <motion.span layoutId="doc-filter" className="absolute inset-0 rounded-full bg-slate-900" transition={{ type: "spring", stiffness: 400, damping: 34 }} />}
              <span className="relative">{t.label}</span>
              <span className={cn("relative rounded-full px-1.5 text-xs", active ? "bg-white/20" : "bg-slate-100 text-slate-500")}>{count}</span>
            </button>
          );
        })}
      </div>

      {showReports && (
        <div className="mt-5 rounded-2xl bg-gradient-to-r from-cyan-50 to-blue-50 p-4 ring-1 ring-cyan-100">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ShieldCheck className="h-4 w-4 text-cyan-700" aria-hidden="true" /> Laudos emitidos pela EngeServ
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {reports
              .filter((r) => !equipment || r.equipment?.id === equipment)
              .map((r) => (
                <li key={r.id} className="rounded-xl bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-200/70">
                  <span className="font-semibold text-slate-900">nº {r.number}</span>
                  <span className="text-slate-500">
                    {r.equipment ? ` · ${r.equipment.tag}` : ""} · {formatDate(r.inspectionDate)}
                    {r.expiresAt ? ` · válido até ${formatDate(r.expiresAt)}` : ""}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      <motion.ul layout className="mt-5 grid gap-3 md:grid-cols-2">
        <AnimatePresence mode="popLayout">
          {list.map((d, i) => {
            const Icon = iconFor(d);
            return (
              <motion.li
                key={d.id}
                layout
                initial={reduce ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97 }}
                transition={{ duration: 0.3, delay: Math.min(i, 12) * 0.025 }}
                className="group flex min-w-0 items-center gap-3 rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-cyan-300"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-slate-500 ring-1 ring-slate-200/70 group-hover:text-cyan-700">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <a href={d.url} target="_blank" rel="noreferrer" className="block truncate text-sm font-semibold text-slate-900 hover:text-cyan-700">
                    {d.name}
                  </a>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className={cn("rounded-md px-1.5 py-0.5 font-semibold", DOCUMENT_TYPE_COLOR[d.type] || "bg-slate-100 text-slate-700")}>{DOCUMENT_TYPE_LABEL[d.type] || d.type}</span>
                    {d.equipment && <span className="font-medium text-slate-700">{d.equipment.tag}</span>}
                    {d.linkedEquipments.length > 0 && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">ART de frota · {d.linkedEquipments.length + (d.equipment ? 1 : 0)} vasos</span>}
                    <span>{formatDate(d.documentDate || d.createdAt)}</span>
                    {d.type === "LAUDO" && d.validUntil && <span>vence {formatDate(d.validUntil)}</span>}
                    <span>{formatBytes(d.sizeBytes)}</span>
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <a href={d.url} target="_blank" rel="noreferrer" className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label={`Abrir ${d.name}`}>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                  <a href={downloadUrl(d.id)} className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label={`Baixar ${d.name}`}>
                    <Download className="h-4 w-4" />
                  </a>
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </motion.ul>
      {!list.length && <p className="mt-8 text-center text-sm text-slate-500">Nenhum documento com esses filtros.</p>}
      </>
      )}
    </div>
  );
}
