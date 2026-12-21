"use client";

import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Download, ExternalLink, FileText, FolderArchive, Loader2, Truck } from "lucide-react";
import type { PortalDocument } from "@/lib/portal-data";
import { DOCUMENT_TYPE_COLOR, DOCUMENT_TYPE_LABEL } from "@/lib/document-library";
import { cn } from "@/lib/utils";
import { formatDate } from "./kit";
import { downloadSet, downloadUrl } from "./download-set";

type Folder = {
  id: string;
  tag: string;
  laudos: PortalDocument[];
  arts: PortalDocument[];
  prontuarios: PortalDocument[];
  outros: PortalDocument[];
};

const SLOTS = [
  { key: "laudos", label: "Laudo técnico" },
  { key: "arts", label: "ART" },
  { key: "prontuarios", label: "Prontuário" },
] as const;

const byDateDesc = (a: PortalDocument, b: PortalDocument) => (b.documentDate || b.createdAt).localeCompare(a.documentDate || a.createdAt);
const isFleet = (d: PortalDocument) => d.type === "ART" && d.linkedEquipments.length > 0;

function DocActions({ doc }: { doc: PortalDocument }) {
  return (
    <div className="flex shrink-0 gap-0.5">
      <a href={doc.url} target="_blank" rel="noreferrer" className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label={`Abrir ${doc.name}`} title="Abrir">
        <ExternalLink className="h-4 w-4" />
      </a>
      <a href={downloadUrl(doc.id)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label={`Baixar ${doc.name}`} title="Baixar">
        <Download className="h-4 w-4" />
      </a>
    </div>
  );
}

function Slot({ label, docs, tag }: { label: string; docs: PortalDocument[]; tag: string }) {
  const [open, setOpen] = useState(false);
  const [main, ...older] = docs;
  return (
    <div className={cn("rounded-xl p-3 ring-1", main ? "bg-white ring-slate-200" : "bg-slate-50 ring-slate-100")}>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label} {tag}
      </p>
      {main ? (
        <>
          <div className="mt-1 flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-slate-900" title={main.name}>{main.name}</p>
              <p className="text-xs text-slate-500">
                {formatDate(main.documentDate || main.createdAt)}
                {main.type === "LAUDO" && main.validUntil ? ` · vence ${formatDate(main.validUntil)}` : ""}
              </p>
              {isFleet(main) && (
                <p className="mt-0.5 inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700">
                  <Truck className="h-3 w-3" aria-hidden="true" /> ART de frota · {main.linkedEquipments.length + (main.equipment ? 1 : 0)} vasos
                </p>
              )}
            </div>
            <DocActions doc={main} />
          </div>
          {older.length > 0 && (
            <>
              <button onClick={() => setOpen((v) => !v)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-cyan-700 hover:underline" aria-expanded={open}>
                {older.length} anterior(es) <ChevronDown className={cn("h-3 w-3 transition", open && "rotate-180")} />
              </button>
              {open && (
                <ul className="mt-1 space-y-1 border-t border-slate-100 pt-1">
                  {older.map((d) => (
                    <li key={d.id} className="flex items-center gap-2 text-xs text-slate-600">
                      <span className="min-w-0 flex-1 truncate" title={d.name}>{formatDate(d.documentDate || d.createdAt)} · {d.name}</span>
                      <DocActions doc={d} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-400">Não disponível</p>
      )}
    </div>
  );
}

function FolderCard({ folder, index }: { folder: Folder; index: number }) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState<string | null>(null);
  const [showOthers, setShowOthers] = useState(false);
  const set = [folder.laudos[0], folder.arts[0], folder.prontuarios[0]].filter(Boolean) as PortalDocument[];

  async function downloadAll() {
    setProgress("Preparando…");
    await downloadSet(
      set.map((d) => ({ id: d.id, name: `${DOCUMENT_TYPE_LABEL[d.type] || d.type} - ${d.name}` })),
      `${folder.tag} - Laudo ART Prontuario`,
      (done, total) => setProgress(`Baixando ${done}/${total}…`),
    );
    setProgress(null);
  }

  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: Math.min(index, 10) * 0.04 }}
      className="rounded-2xl bg-white/70 p-4 shadow-sm ring-1 ring-slate-200/70 backdrop-blur"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold tracking-tight text-slate-900">{folder.tag}</h3>
          <p className="text-xs text-slate-500">
            {folder.laudos.length + folder.arts.length + folder.prontuarios.length + folder.outros.length} documento(s)
          </p>
        </div>
        {set.length > 0 && (
          <button
            onClick={downloadAll}
            disabled={!!progress}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-70"
            title="Baixa o laudo, a ART e o prontuário mais recentes num só arquivo .zip"
          >
            {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderArchive className="h-4 w-4" />}
            {progress || (set.length > 1 ? `Baixar conjunto (${set.length})` : "Baixar")}
          </button>
        )}
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {SLOTS.map((s) => (
          <Slot key={s.key} label={s.label} tag={folder.tag} docs={folder[s.key]} />
        ))}
      </div>
      {folder.outros.length > 0 && (
        <div className="mt-2">
          <button onClick={() => setShowOthers((v) => !v)} className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900" aria-expanded={showOthers}>
            Outros documentos ({folder.outros.length}) <ChevronDown className={cn("h-3 w-3 transition", showOthers && "rotate-180")} />
          </button>
          {showOthers && (
            <ul className="mt-1 divide-y divide-slate-100 rounded-xl bg-white ring-1 ring-slate-200">
              {folder.outros.map((d) => (
                <li key={d.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                  <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", DOCUMENT_TYPE_COLOR[d.type] || "bg-slate-100 text-slate-700")}>{DOCUMENT_TYPE_LABEL[d.type] || d.type}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-700" title={d.name}>{d.name}</span>
                  <DocActions doc={d} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </motion.section>
  );
}

/** Documentos organizados por vaso: Laudo | ART | Prontuário de cada TAG, ARTs de frota e gerais. */
export function EquipmentFolders({ documents, query, equipment }: { documents: PortalDocument[]; query: string; equipment: string }) {
  const { folders, fleet, general } = useMemo(() => {
    const map = new Map<string, Folder>();
    const folderFor = (e: { id: string; tag: string }) => {
      if (!map.has(e.id)) map.set(e.id, { id: e.id, tag: e.tag, laudos: [], arts: [], prontuarios: [], outros: [] });
      return map.get(e.id)!;
    };
    const general: PortalDocument[] = [];
    for (const d of [...documents].sort(byDateDesc)) {
      const owners = [...(d.equipment ? [d.equipment] : []), ...d.linkedEquipments];
      if (!owners.length) {
        general.push(d);
        continue;
      }
      for (const e of owners) {
        const f = folderFor(e);
        if (d.type === "LAUDO") f.laudos.push(d);
        else if (d.type === "ART") f.arts.push(d);
        else if (d.type === "PRONTUARIO") f.prontuarios.push(d);
        else if (e.id === d.equipment?.id) f.outros.push(d);
      }
    }
    const folders = Array.from(map.values()).sort((a, b) => a.tag.localeCompare(b.tag, "pt-BR", { numeric: true }));
    return { folders, fleet: documents.filter(isFleet), general };
  }, [documents]);

  const q = query.trim().toLowerCase();
  const matches = (d: PortalDocument) => d.name.toLowerCase().includes(q);
  const visible = folders.filter(
    (f) => (!equipment || f.id === equipment) && (!q || f.tag.toLowerCase().includes(q) || [...f.laudos, ...f.arts, ...f.prontuarios, ...f.outros].some(matches)),
  );
  const visibleFleet = fleet.filter((d) => (!equipment || d.equipment?.id === equipment || d.linkedEquipments.some((e) => e.id === equipment)) && (!q || matches(d) || d.linkedEquipments.some((e) => e.tag.toLowerCase().includes(q))));
  const visibleGeneral = equipment ? [] : general.filter((d) => !q || matches(d));

  return (
    <div className="mt-5 space-y-4">
      {visible.map((f, i) => <FolderCard key={f.id} folder={f} index={i} />)}

      {visibleFleet.length > 0 && (
        <section className="rounded-2xl bg-violet-50/60 p-4 ring-1 ring-violet-100">
          <h3 className="flex items-center gap-2 font-semibold text-violet-900"><Truck className="h-4 w-4" aria-hidden="true" /> ARTs de frota</h3>
          <p className="text-xs text-violet-700">Uma ART que cobre vários vasos do mesmo comboio.</p>
          <ul className="mt-2 space-y-2">
            {visibleFleet.map((d) => (
              <li key={d.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 ring-1 ring-violet-100">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900" title={d.name}>{d.name}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(d.documentDate || d.createdAt)} · Vasos: {[...(d.equipment ? [d.equipment] : []), ...d.linkedEquipments].map((e) => e.tag).sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true })).join(", ")}
                  </p>
                </div>
                <DocActions doc={d} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {visibleGeneral.length > 0 && (
        <section className="rounded-2xl bg-white/70 p-4 ring-1 ring-slate-200/70">
          <h3 className="font-semibold text-slate-900">Documentos gerais da empresa</h3>
          <ul className="mt-2 divide-y divide-slate-100">
            {visibleGeneral.map((d) => (
              <li key={d.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-semibold", DOCUMENT_TYPE_COLOR[d.type] || "bg-slate-100 text-slate-700")}>{DOCUMENT_TYPE_LABEL[d.type] || d.type}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700" title={d.name}>{d.name}</span>
                <DocActions doc={d} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {!visible.length && !visibleFleet.length && !visibleGeneral.length && (
        <p className="mt-8 text-center text-sm text-slate-500">Nenhum documento com esses filtros.</p>
      )}
    </div>
  );
}
