"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Eye, File, FileImage, FileSpreadsheet, FileText, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { DOCUMENT_TYPE_COLOR, DOCUMENT_TYPE_LABEL, extensionOf, formatBytes, isImageName } from "@/lib/document-library";

interface DocumentoPortal {
  id: string;
  type: string;
  originalName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  site: string | null;
  equipment: string | null;
  documentDate: string | null;
  validUntil: string | null;
  createdAt: string;
}

interface PortalSession {
  clientId: string;
  name: string;
  role: "CLIENTE";
}

function fmt(iso: string | null) {
  if (!iso) return null;
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function downloadUrl(url: string) {
  return /\.blob\.vercel-storage\.com\//.test(url) ? `${url}${url.includes("?") ? "&" : "?"}download=1` : url;
}

function Icon({ name }: { name: string }) {
  const ext = extensionOf(name);
  if (isImageName(name)) return <FileImage className="h-6 w-6 text-emerald-600" />;
  if (["xls", "xlsx", "xlsm", "csv"].includes(ext)) return <FileSpreadsheet className="h-6 w-6 text-green-600" />;
  if (ext === "pdf") return <FileText className="h-6 w-6 text-rose-600" />;
  if (["doc", "docx"].includes(ext)) return <FileText className="h-6 w-6 text-blue-600" />;
  return <File className="h-6 w-6 text-slate-500" />;
}

export default function DocumentosPage() {
  const [session, setSession] = useState<PortalSession | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoPortal[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [equipment, setEquipment] = useState("");
  const router = useRouter();

  useEffect(() => {
    async function init() {
      const sessionResp = await fetch("/api/portal/session", { credentials: "include" });
      const sessionData = sessionResp.ok ? await sessionResp.json() : null;
      if (!sessionData?.session) {
        router.replace("/portal/login");
        return;
      }
      setSession(sessionData.session);
      const resp = await fetch("/api/portal/documentos", { credentials: "include" });
      if (resp.ok) {
        const data = await resp.json();
        setDocumentos(data.documentos || []);
      }
      setLoading(false);
    }
    init();
  }, [router]);

  const types = useMemo(() => {
    const counts: Record<string, number> = {};
    documentos.forEach((d) => (counts[d.type] = (counts[d.type] || 0) + 1));
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [documentos]);
  const equipments = useMemo(
    () => Array.from(new Set(documentos.map((d) => d.equipment).filter(Boolean) as string[])).sort(),
    [documentos],
  );
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return documentos.filter(
      (d) =>
        (!type || d.type === type) &&
        (!equipment || (equipment === "-" ? !d.equipment : d.equipment === equipment)) &&
        (!term || [d.originalName, d.equipment, d.site, DOCUMENT_TYPE_LABEL[d.type]].some((v) => v && v.toLowerCase().includes(term))),
    );
  }, [documentos, type, equipment, query]);

  if (loading || !session) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-4 dark:bg-gray-800">
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-navy"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-gray-800">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/80 px-4 py-3">
        <div className="mx-auto max-w-7xl">
          <h1 className="text-xl font-bold text-slate-900">Documentos</h1>
          <p className="text-sm text-slate-500">Olá, {session.name} · {documentos.length} documento(s)</p>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-4 p-4 md:p-6 lg:p-8">
        {documentos.length === 0 ? (
          <div className="py-16 text-center">
            <FileText className="mx-auto mb-4 h-16 w-16 text-slate-300" />
            <h2 className="mb-1 text-lg font-medium text-slate-900">Nenhum documento disponível</h2>
            <p className="text-slate-500">Laudos, ARTs, certificados e prontuários liberados pela EngeServ aparecerão aqui.</p>
          </div>
        ) : (
          <>
            {types.length > 1 && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setType("")} className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset", !type ? "bg-navy text-white ring-navy" : "bg-white text-slate-600 ring-slate-200")}>
                  Todos {documentos.length}
                </button>
                {types.map(([t, n]) => (
                  <button key={t} onClick={() => setType(type === t ? "" : t)} className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset", DOCUMENT_TYPE_COLOR[t], type === t ? "ring-navy" : "ring-transparent")}>
                    {DOCUMENT_TYPE_LABEL[t] || t} {n}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar documento..." aria-label="Procurar documento" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-navy focus:outline-none" />
              </label>
              {equipments.length > 0 && (
                <select value={equipment} onChange={(e) => setEquipment(e.target.value)} aria-label="Equipamento" className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:w-56">
                  <option value="">Todos os equipamentos</option>
                  <option value="-">Documentos gerais</option>
                  {equipments.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
                </select>
              )}
            </div>
            <ul className="space-y-3">
              {filtered.map((doc) => (
                <li key={doc.id} className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-gray-800">
                  <div className="flex h-12 w-12 flex-shrink-0 items-center justify-center rounded-lg bg-slate-100"><Icon name={doc.originalName} /></div>
                  <div className="min-w-0 flex-1">
                    <a href={doc.url} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-slate-900 hover:text-navy hover:underline dark:text-white">{doc.originalName}</a>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span className={cn("rounded px-2 py-0.5 font-medium", DOCUMENT_TYPE_COLOR[doc.type])}>{DOCUMENT_TYPE_LABEL[doc.type] || doc.type}</span>
                      {doc.equipment && <span>Equip. <b className="text-slate-700">{doc.equipment}</b></span>}
                      {doc.site && <span>Frente: {doc.site}</span>}
                      <span>{fmt(doc.documentDate) || fmt(doc.createdAt)}</span>
                      {doc.type === "LAUDO" && doc.validUntil && <span className="font-medium text-slate-700">Próxima inspeção: {fmt(doc.validUntil)}</span>}
                      <span>{formatBytes(doc.sizeBytes)}</span>
                    </div>
                  </div>
                  <a href={doc.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy" aria-label={`Abrir ${doc.originalName}`} title="Abrir"><Eye className="h-5 w-5" /></a>
                  <a href={downloadUrl(doc.url)} download={doc.originalName} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy" aria-label={`Baixar ${doc.originalName}`} title="Baixar"><Download className="h-5 w-5" /></a>
                </li>
              ))}
              {!filtered.length && <li className="py-8 text-center text-sm text-slate-500">Nenhum documento com esses filtros.</li>}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
