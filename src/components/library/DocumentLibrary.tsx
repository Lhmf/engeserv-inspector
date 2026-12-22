"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FilePlus2,
  FileSearch,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { autoRegisterFromLaudo, compactTag, type AiInfo } from "@/lib/laudo-auto-register";
import { cn } from "@/lib/utils";
import {
  DOCUMENT_TYPE_COLOR,
  DOCUMENT_TYPE_LABEL,
  DOCUMENT_TYPES,
  extensionOf,
  formatBytes,
  isImageName,
  isPdfName,
} from "@/lib/document-library";
import { DocumentImporter } from "./DocumentImporter";
import { PasswordConfirm } from "./PasswordConfirm";
import { PortalReleaseButton } from "./PortalReleaseButton";
import type { LibraryDocument, LibraryOption } from "./types";

type GroupBy = "tipo" | "equipamento" | "pasta" | "cliente" | "ano" | "nenhum";
type View = "arquivos" | "quadro";

const inputClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-navy focus:outline-none";
const OFFICE = ["doc", "docx", "xls", "xlsx", "xlsm", "ppt", "pptx"];
/** Tipos que aparecem como colunas no quadro (o que cada vaso/cliente tem). */
const MATRIX_TYPES = ["PRONTUARIO", "LAUDO", "ART", "CERTIFICADO", "PROJETO", "INSPECAO", "FOTO"];

function docDate(d: LibraryDocument) {
  return d.documentDate || d.createdAt;
}

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

/** Vencimento de um laudo da biblioteca (informado ou data + 12 meses). */
function laudoDue(d: LibraryDocument): { label: string; cls: string } {
  let due: Date | null = d.validUntil ? new Date(d.validUntil) : null;
  if (!due && d.documentDate) {
    due = new Date(d.documentDate);
    due.setMonth(due.getMonth() + 12);
  }
  if (!d.equipment || !due) return { label: "fora de Validades", cls: "bg-slate-100 text-slate-500" };
  const days = Math.ceil((due.getTime() - Date.now()) / 86400000);
  const label = `vence ${due.toLocaleDateString("pt-BR", { timeZone: "UTC" })}`;
  if (days < 0) return { label: `venceu ${due.toLocaleDateString("pt-BR", { timeZone: "UTC" })}`, cls: "bg-rose-100 text-rose-700" };
  if (days <= 30) return { label, cls: "bg-amber-100 text-amber-700" };
  return { label, cls: "bg-emerald-50 text-emerald-700" };
}

function downloadUrl(url: string) {
  return /\.blob\.vercel-storage\.com\//.test(url) ? `${url}${url.includes("?") ? "&" : "?"}download=1` : url;
}

function FileIcon({ name, className }: { name: string; className?: string }) {
  const ext = extensionOf(name);
  if (isImageName(name)) return <FileImage className={className} />;
  if (["xls", "xlsx", "xlsm", "csv", "ods"].includes(ext)) return <FileSpreadsheet className={className} />;
  if (["pdf", "doc", "docx", "txt", "rtf", "odt"].includes(ext)) return <FileText className={className} />;
  return <File className={className} />;
}

export function DocumentLibrary({
  documents: initialDocuments,
  clientId,
  clients,
  equipmentsByClient,
  sitesByClient,
  canDeleteAny,
  currentUserId,
  initialEquipmentId,
  initialClientId,
  title = "Biblioteca de documentos",
  onChanged,
  initialType,
  isAdmin = false,
}: {
  documents: LibraryDocument[];
  clientId?: string;
  clients?: LibraryOption[];
  equipmentsByClient: Record<string, Array<{ id: string; tag: string }>>;
  sitesByClient: Record<string, Array<{ id: string; name: string }>>;
  canDeleteAny: boolean;
  currentUserId: string;
  initialEquipmentId?: string;
  initialClientId?: string;
  title?: string;
  /** Chamado depois de importar/alterar em lote (quem carrega sob demanda recarrega a lista). */
  onChanged?: () => void;
  /** Tipo mostrado ao abrir (a busca procura em todos). */
  initialType?: string;
  /** Administrador: pode selecionar vários e mandar para a lixeira (com senha). */
  isAdmin?: boolean;
}) {
  const routerNav = useRouter();
  const router = { refresh: () => { routerNav.refresh(); onChanged?.(); } };
  const global = !clientId;
  const [documents, setDocuments] = useState(initialDocuments);
  useEffect(() => setDocuments(initialDocuments), [initialDocuments]);

  const [view, setView] = useState<View>("arquivos");
  const [query, setQuery] = useState("");
  // Com initialType (ex.: LAUDO na página do cliente) a lista abre só com esse tipo;
  // ao buscar, procura em todos os tipos até o usuário escolher um tipo.
  const [typeFilterRaw, setTypeFilterRaw] = useState(initialType || "");
  const [typeTouched, setTypeTouched] = useState(false);
  const setTypeFilter = (v: string) => { setTypeTouched(true); setTypeFilterRaw(v); };
  const defaultTypeActive = !!initialType && !typeTouched && typeFilterRaw === initialType;
  const typeFilter = defaultTypeActive && query.trim() ? "" : typeFilterRaw;
  const [clientFilter, setClientFilter] = useState(initialClientId || "");
  const [equipmentFilter, setEquipmentFilter] = useState(initialEquipmentId || "");
  const [siteFilter, setSiteFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [groupBy, setGroupBy] = useState<GroupBy>(global ? "cliente" : "tipo");
  const [limit, setLimit] = useState(80);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [importing, setImporting] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editing, setEditing] = useState<LibraryDocument | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmTrash, setConfirmTrash] = useState(false);
  const toggleSelected = (id: string) => setSelected((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const scopeClient = clientId || clientFilter;
  const equipmentOptions = scopeClient
    ? equipmentsByClient[scopeClient] || []
    : Object.values(equipmentsByClient).flat();
  const siteOptions = scopeClient ? sitesByClient[scopeClient] || [] : [];
  const clientName = useCallback(
    (id: string) => clients?.find((c) => c.id === id)?.name || "",
    [clients],
  );

  const years = useMemo(
    () => Array.from(new Set(documents.map((d) => new Date(docDate(d)).getUTCFullYear()))).filter(Number.isFinite).sort((a, b) => b - a),
    [documents],
  );

  // Documentos no escopo (cliente) antes dos demais filtros: base dos contadores.
  const scoped = useMemo(
    () => documents.filter((d) => (!scopeClient || d.clientId === scopeClient)),
    [documents, scopeClient],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return scoped
      .filter((d) => !typeFilter || d.type === typeFilter)
      .filter((d) => !equipmentFilter || (equipmentFilter === "-" ? !d.equipment : d.equipment?.id === equipmentFilter))
      .filter((d) => !siteFilter || d.site?.id === siteFilter)
      .filter((d) => !yearFilter || String(new Date(docDate(d)).getUTCFullYear()) === yearFilter)
      .filter((d) => {
        if (!term) return true;
        return [d.originalName, d.folder, d.notes, d.equipment?.tag, d.site?.name, DOCUMENT_TYPE_LABEL[d.type], clientName(d.clientId), d.client?.companyName]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(term));
      })
      .sort((a, b) => new Date(docDate(b)).getTime() - new Date(docDate(a)).getTime());
  }, [scoped, typeFilter, equipmentFilter, siteFilter, yearFilter, query, clientName]);

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    scoped.forEach((d) => (counts[d.type] = (counts[d.type] || 0) + 1));
    return counts;
  }, [scoped]);

  const groups = useMemo(() => {
    const map = new Map<string, LibraryDocument[]>();
    const label = (d: LibraryDocument) => {
      switch (groupBy) {
        case "tipo": return DOCUMENT_TYPE_LABEL[d.type] || d.type;
        case "equipamento": return d.equipment ? `Equipamento ${d.equipment.tag}` : "Geral do cliente (sem equipamento)";
        case "pasta": return d.folder || "Sem pasta";
        case "cliente": return d.client?.companyName || clientName(d.clientId) || "Cliente";
        case "ano": return String(new Date(docDate(d)).getUTCFullYear());
        default: return "Todos os documentos";
      }
    };
    filtered.slice(0, limit).forEach((d) => {
      const key = label(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    });
    const entries = Array.from(map.entries());
    if (groupBy === "ano") entries.sort((a, b) => b[0].localeCompare(a[0]));
    else if (groupBy !== "nenhum") entries.sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
    return entries;
  }, [filtered, groupBy, limit, clientName]);

  const totalBytes = scoped.reduce((sum, d) => sum + (d.sizeBytes || 0), 0);
  const activeFilters = [typeFilter, equipmentFilter, siteFilter, yearFilter, query, global ? clientFilter : ""].filter(Boolean).length;

  const previewIndex = previewId ? filtered.findIndex((d) => d.id === previewId) : -1;
  const preview = previewIndex >= 0 ? filtered[previewIndex] : null;

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewId(null);
      if (e.key === "ArrowRight" && previewIndex < filtered.length - 1) setPreviewId(filtered[previewIndex + 1].id);
      if (e.key === "ArrowLeft" && previewIndex > 0) setPreviewId(filtered[previewIndex - 1].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, previewIndex, filtered]);

  const [moveTo, setMoveTo] = useState({ equipmentId: "", type: "" });
  async function moveSelected() {
    const ids = Array.from(selected);
    const equipmentId = moveTo.equipmentId === "-" ? null : moveTo.equipmentId || undefined;
    const res = await fetch("/api/biblioteca/mover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, equipmentId, type: moveTo.type || undefined }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return window.alert(data.error || "Não foi possível mover.");
    const eq = equipmentId ? (equipmentsByClient[scopeClient] || []).find((e) => e.id === equipmentId) || null : null;
    const set = new Set(ids);
    setDocuments((c) => c.map((d) => (set.has(d.id) && (!eq || d.clientId === scopeClient)
      ? { ...d, ...(equipmentId !== undefined ? { equipment: eq } : {}), ...(moveTo.type ? { type: moveTo.type } : {}) }
      : d)));
    setSelected(new Set());
    window.alert(`${data.updated} documento(s) movido(s)${eq ? ` para ${eq.tag}` : ""}.${data.skipped ? ` ${data.skipped} de outro cliente ficaram de fora.` : ""}`);
  }

  async function setPortal(visible: boolean) {
    const ids = Array.from(selected);
    const res = await fetch("/api/biblioteca/portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids, visible }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return window.alert(data.error || "Não foi possível alterar.");
    const set = new Set(ids);
    setDocuments((c) => c.map((d) => (set.has(d.id) ? { ...d, visibleToClient: visible } : d)));
    window.alert(`${data.updated} documento(s) ${visible ? "liberado(s) no" : "tirado(s) do"} portal.`);
  }

  async function trashSelected(password: string): Promise<string | null> {
    const ids = Array.from(selected);
    const res = await fetch("/api/biblioteca/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "mover", ids, password }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.error || "Não foi possível mover para a lixeira.";
    const gone = new Set(ids);
    setDocuments((c) => c.filter((d) => !gone.has(d.id)));
    setSelected(new Set());
    setSelecting(false);
    setConfirmTrash(false);
    router.refresh();
    return null;
  }

  async function remove(doc: LibraryDocument) {
    if (!window.confirm(`Mover "${doc.originalName}" para a lixeira? O administrador pode restaurar em Configurações → Lixeira.`)) return;
    const res = await fetch(`/api/clientes/${doc.clientId}/documents/${doc.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      window.alert(data.error || "Não foi possível excluir.");
      return;
    }
    setDocuments((c) => c.filter((d) => d.id !== doc.id));
    if (previewId === doc.id) setPreviewId(null);
    router.refresh();
  }

  async function toggleVisible(doc: LibraryDocument) {
    const visibleToClient = !doc.visibleToClient;
    setDocuments((c) => c.map((d) => (d.id === doc.id ? { ...d, visibleToClient } : d)));
    const res = await fetch(`/api/clientes/${doc.clientId}/documents/${doc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visibleToClient }),
    });
    if (!res.ok) {
      setDocuments((c) => c.map((d) => (d.id === doc.id ? { ...d, visibleToClient: doc.visibleToClient } : d)));
      window.alert("Não foi possível mudar a visibilidade.");
    }
  }

  // Laudos/prontuários em PDF que ainda não estão ligados a um vaso.
  const pendingLaudos = useMemo(
    () =>
      scoped.filter(
        (d) =>
          (d.mimeType === "application/pdf" || /\.pdf$/i.test(d.originalName)) &&
          // sem vaso (laudo/prontuário) ou laudo sem data e sem vencimento (fica "Sem laudo" no portal)
          ((!d.equipment && ["LAUDO", "PRONTUARIO"].includes(d.type)) || (d.type === "LAUDO" && !d.documentDate && !d.validUntil)),
      ),
    [scoped],
  );
  const [bulk, setBulk] = useState<{ done: number; total: number; created: number; linked: number; failed: number; running: boolean } | null>(null);

  async function registerFromExisting() {
    const list = pendingLaudos;
    if (!list.length) return;
    if (!window.confirm(`Ler ${list.length} laudo(s): liga/cadastra o vaso pela TAG e grava a data do laudo e o vencimento lidos no PDF. Continuar?`)) return;
    const info = await fetch("/api/laudos/extrair").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const ai: AiInfo = { available: Boolean(info?.ai), needsText: Boolean(info?.needsText) };
    const tagsByClient = new Map<string, Map<string, { id: string; tag: string }>>();
    const stats = { done: 0, total: list.length, created: 0, linked: 0, failed: 0, running: true };
    setBulk({ ...stats });
    for (const d of list) {
      try {
        if (!tagsByClient.has(d.clientId)) {
          tagsByClient.set(d.clientId, new Map((equipmentsByClient[d.clientId] || []).map((e) => [compactTag(e.tag), e])));
        }
        const blob = await fetch(d.url).then((r) => {
          if (!r.ok) throw new Error("download");
          return r.blob();
        });
        const file = new globalThis.File([blob], d.originalName, { type: "application/pdf" });
        const res = await autoRegisterFromLaudo({ clientId: d.clientId, file, doc: d, ai, tags: tagsByClient.get(d.clientId)! });
        if (res.state === "ok" && res.equipment) {
          if (res.message.startsWith("Vaso ")) stats.created++;
          else stats.linked++;
          const patched = (res.document || {}) as { documentDate?: string | null; validUntil?: string | null };
          setDocuments((c) =>
            c.map((x) =>
              x.id === d.id
                ? {
                    ...x,
                    equipment: res.equipment!,
                    documentDate: patched.documentDate ? String(patched.documentDate) : x.documentDate,
                    validUntil: patched.validUntil ? String(patched.validUntil) : x.validUntil,
                  }
                : x,
            ),
          );
        } else {
          stats.failed++;
        }
      } catch {
        stats.failed++;
      }
      stats.done++;
      setBulk({ ...stats });
    }
    setBulk({ ...stats, running: false });
    router.refresh();
  }

  function clearFilters() {
    setQuery("");
    setTypeFilter("");
    setEquipmentFilter("");
    setSiteFilter("");
    setYearFilter("");
    if (global) setClientFilter("");
  }

  // Quadro: o que existe por equipamento (no cliente) ou por cliente (geral).
  const matrix = useMemo(() => {
    if (!global || scopeClient) {
      const eqs = equipmentsByClient[scopeClient] || [];
      const rows = [
        ...eqs.map((eq) => ({ id: eq.id, label: eq.tag, docs: scoped.filter((d) => d.equipment?.id === eq.id) })),
        { id: "-", label: "Geral do cliente", docs: scoped.filter((d) => !d.equipment) },
      ];
      return { kind: "equipamento" as const, rows };
    }
    const rows = (clients || [])
      .map((c) => ({ id: c.id, label: c.name, docs: documents.filter((d) => d.clientId === c.id) }))
      .sort((a, b) => b.docs.length - a.docs.length);
    return { kind: "cliente" as const, rows };
  }, [global, scopeClient, equipmentsByClient, scoped, clients, documents]);

  function openMatrixCell(rowId: string, type: string) {
    if (matrix.kind === "equipamento") {
      setEquipmentFilter(rowId);
    } else {
      setClientFilter(rowId);
      setEquipmentFilter("");
    }
    setTypeFilter(type);
    setView("arquivos");
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-800">
            <FolderOpen className="h-5 w-5 text-navy" /> {title}
          </h2>
          <p className="text-sm text-slate-500">
            {scoped.length} arquivo(s) · {formatBytes(totalBytes)}
            {global && !scopeClient ? ` · ${new Set(documents.map((d) => d.clientId)).size} cliente(s)` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="tablist" aria-label="Visualização">
            <button role="tab" aria-selected={view === "arquivos"} onClick={() => setView("arquivos")} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium", view === "arquivos" ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100")}>
              <List className="h-4 w-4" /> Arquivos
            </button>
            <button role="tab" aria-selected={view === "quadro"} onClick={() => setView("quadro")} className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium", view === "quadro" ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100")}>
              <LayoutGrid className="h-4 w-4" /> Quadro
            </button>
          </div>
          {(pendingLaudos.length > 0 || bulk?.running) && (
            <button
              onClick={registerFromExisting}
              disabled={bulk?.running}
              title="Lê os PDFs de laudo/prontuário sem vaso ou sem data: liga ou cadastra o vaso pela TAG e grava data do laudo e vencimento"
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-navy px-4 py-2 text-sm font-semibold text-navy hover:bg-navy/5 disabled:opacity-60"
            >
              {bulk?.running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {bulk?.running ? `Lendo laudos ${bulk.done}/${bulk.total}…` : `Ler laudos: vasos e vencimentos (${pendingLaudos.length})`}
            </button>
          )}
          {canDeleteAny && scoped.length > 0 && (
            <button
              onClick={() => { setSelecting((v) => !v); setSelected(new Set()); setView("arquivos"); }}
              className={cn("inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold", selecting ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-300 text-slate-700 hover:bg-slate-50")}
            >
              <CheckSquare className="h-4 w-4" /> {selecting ? "Cancelar seleção" : "Selecionar"}
            </button>
          )}
          <button onClick={() => setImporting(true)} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90">
            <Upload className="h-4 w-4" /> Importar documentos
          </button>
        </div>
      </div>
      {bulk && !bulk.running && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50 px-5 py-2.5 text-sm text-emerald-800">
          <span>
            Laudos lidos: {bulk.total} · {bulk.created} vaso(s) cadastrado(s) · {bulk.linked} ligado(s) a vasos existentes
            {bulk.failed ? ` · ${bulk.failed} sem TAG legível (use "Cadastrar vaso com este documento")` : ""}
          </span>
          <button onClick={() => setBulk(null)} className="rounded p-1 hover:bg-emerald-100" aria-label="Fechar resumo"><X className="h-4 w-4" /></button>
        </div>
      )}

      {canDeleteAny && (
        <div className="mx-5 mt-4">
          <PortalReleaseButton
            hidden={scoped.filter((d) => !d.visibleToClient && ["LAUDO", "ART", "PRONTUARIO"].includes(d.type)).map((d) => d.id)}
            onDone={() => { setDocuments((c) => c.map((d) => (["LAUDO", "ART", "PRONTUARIO"].includes(d.type) && (!scopeClient || d.clientId === scopeClient) ? { ...d, visibleToClient: true } : d))); router.refresh(); }}
          />
        </div>
      )}
      {defaultTypeActive && !query.trim() && (
        <p className="mx-5 mt-4 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Mostrando só os laudos. Use a busca para encontrar os demais arquivos, ou toque em um tipo abaixo.
        </p>
      )}
      {/* Contadores por tipo (filtro rápido) */}
      <div className="flex flex-wrap gap-2 px-5 pt-4">
        {DOCUMENT_TYPES.filter((t) => typeCounts[t.value]).map((t) => (
          <button
            key={t.value}
            onClick={() => { setTypeFilter(typeFilter === t.value ? "" : t.value); setView("arquivos"); }}
            className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition", t.color, typeFilter === t.value ? "ring-navy" : "ring-transparent hover:ring-slate-300")}
          >
            {t.label} <span className="rounded-full bg-white/70 px-1.5">{typeCounts[t.value]}</span>
          </button>
        ))}
      </div>

      {view === "quadro" ? (
        <div className="p-5">
          <p className="mb-3 text-sm text-slate-500">
            {matrix.kind === "equipamento"
              ? "O que já está na biblioteca para cada equipamento. Clique num número para ver os arquivos; ✗ mostra o que falta."
              : "Quantidade de arquivos de cada cliente por tipo. Clique num número para ver os arquivos."}
          </p>
          {global && (
            <div className="mb-3 max-w-sm">
              <select value={clientFilter} onChange={(e) => { setClientFilter(e.target.value); setEquipmentFilter(""); setSiteFilter(""); }} className={inputClass} aria-label="Cliente do quadro">
                <option value="">Todos os clientes</option>
                {(clients || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-left">{matrix.kind === "equipamento" ? "Equipamento" : "Cliente"}</th>
                  {MATRIX_TYPES.map((t) => <th key={t} className="px-2 py-2 text-center">{DOCUMENT_TYPE_LABEL[t].split(" /")[0]}</th>)}
                  <th className="px-2 py-2 text-center">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50">
                    <td className="max-w-[260px] truncate px-3 py-2 font-medium text-slate-700">{row.label}</td>
                    {MATRIX_TYPES.map((t) => {
                      const n = row.docs.filter((d) => d.type === t).length;
                      const essential = matrix.kind === "equipamento" && row.id !== "-" && ["PRONTUARIO", "LAUDO", "ART", "CERTIFICADO"].includes(t);
                      return (
                        <td key={t} className="px-2 py-2 text-center">
                          {n ? (
                            <button onClick={() => openMatrixCell(row.id, t)} className="min-w-8 rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 hover:bg-emerald-100">{n}</button>
                          ) : essential ? (
                            <span className="font-semibold text-rose-400" title="Nenhum arquivo deste tipo">✗</span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-2 py-2 text-center">
                      <button onClick={() => openMatrixCell(row.id, "")} className="font-semibold text-slate-700 hover:text-navy hover:underline" disabled={!row.docs.length}>{row.docs.length}</button>
                    </td>
                  </tr>
                ))}
                {!matrix.rows.length && (
                  <tr><td colSpan={MATRIX_TYPES.length + 2} className="px-3 py-6 text-center text-slate-500">Nada para mostrar.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Filtros */}
          <div className="grid gap-2 p-5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <label className="relative sm:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar por nome, pasta, TAG, observação..." className={cn(inputClass, "pl-9")} aria-label="Procurar documentos" />
            </label>
            {global && (
              <select value={clientFilter} onChange={(e) => { setClientFilter(e.target.value); setEquipmentFilter(""); setSiteFilter(""); }} className={inputClass} aria-label="Cliente">
                <option value="">Todos os clientes</option>
                {(clients || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputClass} aria-label="Tipo">
              <option value="">Todos os tipos</option>
              {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <select value={equipmentFilter} onChange={(e) => setEquipmentFilter(e.target.value)} className={inputClass} aria-label="Equipamento" disabled={global && !scopeClient}>
              <option value="">{global && !scopeClient ? "Equipamento (escolha o cliente)" : "Todos os equipamentos"}</option>
              <option value="-">Geral do cliente</option>
              {equipmentOptions.map((eq) => <option key={eq.id} value={eq.id}>{eq.tag}</option>)}
            </select>
            {siteOptions.length > 0 && (
              <select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className={inputClass} aria-label="Frente">
                <option value="">Todas as frentes</option>
                {siteOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            )}
            <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className={inputClass} aria-label="Ano">
              <option value="">Todos os anos</option>
              {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
            </select>
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)} className={inputClass} aria-label="Agrupar por">
              {global && <option value="cliente">Agrupar por cliente</option>}
              <option value="tipo">Agrupar por tipo</option>
              <option value="equipamento">Agrupar por equipamento</option>
              <option value="pasta">Agrupar por pasta de origem</option>
              <option value="ano">Agrupar por ano</option>
              <option value="nenhum">Sem agrupar</option>
            </select>
          </div>
          {activeFilters > 0 && (
            <div className="-mt-2 flex items-center gap-3 px-5 pb-3 text-sm text-slate-500">
              {filtered.length} de {scoped.length} arquivo(s)
              <button onClick={clearFilters} className="font-medium text-navy hover:underline">Limpar filtros</button>
            </div>
          )}

          {selecting && (
            <div className="sticky top-0 z-20 mx-5 mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm">
              <span className="font-semibold text-rose-800">{selected.size} selecionado(s)</span>
              {filtered.length !== scoped.length && (
                <button onClick={() => setSelected(new Set(filtered.map((d) => d.id)))} className="font-medium text-navy hover:underline">
                  Selecionar os {filtered.length} mostrados
                </button>
              )}
              <button onClick={() => setSelected(new Set(scoped.map((d) => d.id)))} className="font-medium text-navy hover:underline">
                Selecionar toda a biblioteca ({scoped.length})
              </button>
              {selected.size > 0 && <button onClick={() => setSelected(new Set())} className="font-medium text-slate-600 hover:underline">Limpar</button>}
              <button onClick={() => setPortal(true)} disabled={!selected.size} className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-navy px-3 py-1.5 text-sm font-semibold text-navy hover:bg-navy/5 disabled:opacity-50">
                <Globe className="h-4 w-4" /> Liberar no portal
              </button>
              <button onClick={() => setPortal(false)} disabled={!selected.size} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                Tirar do portal
              </button>
              {isAdmin && <button
                onClick={() => setConfirmTrash(true)}
                disabled={!selected.size}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> Mover para a lixeira
              </button>}
              <div className="flex w-full flex-wrap items-center gap-2 border-t border-rose-100 pt-2">
                <span className="text-sm font-medium text-slate-700">Mover para</span>
                <select value={moveTo.equipmentId} onChange={(e) => setMoveTo((m) => ({ ...m, equipmentId: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Vaso de destino">
                  <option value="">Vaso…</option>
                  <option value="-">Geral do cliente (sem vaso)</option>
                  {(scopeClient ? equipmentsByClient[scopeClient] || [] : []).map((e) => <option key={e.id} value={e.id}>{e.tag}</option>)}
                </select>
                <select value={moveTo.type} onChange={(e) => setMoveTo((m) => ({ ...m, type: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" aria-label="Lugar">
                  <option value="">manter o tipo</option>
                  <option value="LAUDO">como Laudo técnico</option>
                  <option value="ART">como ART</option>
                  <option value="PRONTUARIO">como Prontuário</option>
                </select>
                <button onClick={moveSelected} disabled={!selected.size || (!moveTo.equipmentId && !moveTo.type)} className="rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
                  Mover {selected.size || ""}
                </button>
                {!scopeClient && <span className="text-xs text-slate-500">Escolha um cliente no filtro para listar os vasos.</span>}
              </div>
            </div>
          )}

          {/* Lista */}
          <div className="space-y-4 px-5 pb-5">
            {groups.map(([group, docs]) => {
              const isCollapsed = collapsed[group];
              return (
                <div key={group} className="rounded-lg border border-slate-200">
                  {groupBy !== "nenhum" && (
                    <button onClick={() => setCollapsed((c) => ({ ...c, [group]: !c[group] }))} className="flex w-full items-center justify-between gap-2 bg-slate-50 px-3 py-2 text-left text-sm font-semibold text-slate-700 hover:bg-slate-100" aria-expanded={!isCollapsed}>
                      <span className="truncate">{group}</span>
                      <span className="flex items-center gap-2 text-xs font-medium text-slate-500">
                        {docs.length}
                        <ChevronDown className={cn("h-4 w-4 transition-transform", isCollapsed && "-rotate-90")} />
                      </span>
                    </button>
                  )}
                  {!isCollapsed && (
                    <ul className="divide-y divide-slate-100">
                      {docs.map((d) => {
                        const canDelete = canDeleteAny || d.uploadedById === currentUserId;
                        return (
                          <li key={d.id} className={cn("flex items-center gap-3 px-3 py-2.5", selecting && selected.has(d.id) && "bg-rose-50/60")}>
                            {selecting && (
                              <input type="checkbox" checked={selected.has(d.id)} onChange={() => toggleSelected(d.id)} className="h-4 w-4 shrink-0 accent-rose-600" aria-label={`Selecionar ${d.originalName}`} />
                            )}
                            <button onClick={() => setPreviewId(d.id)} className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-slate-200 bg-slate-50 text-slate-400" aria-label={`Ver ${d.originalName}`}>
                              {isImageName(d.originalName) || d.mimeType.startsWith("image/") ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={d.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                              ) : (
                                <FileIcon name={d.originalName} className={cn("h-5 w-5", isPdfName(d.originalName) && "text-rose-500")} />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <button onClick={() => setPreviewId(d.id)} className="block max-w-full truncate text-left font-medium text-slate-800 hover:text-navy hover:underline" title={d.originalName}>
                                {d.originalName}
                              </button>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                                <span className={cn("rounded px-1.5 py-0.5 font-medium", DOCUMENT_TYPE_COLOR[d.type])}>{DOCUMENT_TYPE_LABEL[d.type] || d.type}</span>
                                {global && groupBy !== "cliente" && <span className="font-medium text-slate-600">{d.client?.companyName || clientName(d.clientId)}</span>}
                                {d.equipment && <span>Equip. <b className="text-slate-700">{d.equipment.tag}</b></span>}
                                {(d.linkedEquipmentIds?.length || 0) > 0 && (
                                  <span className="rounded bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700" title="ART de frota: cobre vários vasos">
                                    ART de frota · {(d.linkedEquipmentIds?.length || 0) + (d.equipment ? 1 : 0)} vasos
                                  </span>
                                )}
                                {d.site && <span>{d.site.name}</span>}
                                <span title={d.documentDate ? "Data do documento" : "Data do envio"}>{d.documentDate ? fmtDate(d.documentDate) : `enviado ${fmtDate(d.createdAt)}`}</span>
                                {d.type === "LAUDO" && (
                                  <span className={cn("rounded px-1.5 py-0.5 font-medium", laudoDue(d).cls)} title="Vencimento usado em Validades">{laudoDue(d).label}</span>
                                )}
                                {d.visibleToClient && <span className="inline-flex items-center gap-1 rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700"><Globe className="h-3 w-3" /> No portal</span>}
                                <span>{formatBytes(d.sizeBytes)}</span>
                                <span className="hidden sm:inline">por {d.uploadedBy?.name}</span>
                                {d.folder && groupBy !== "pasta" && <span className="hidden truncate md:inline" title={d.folder}>📁 {d.folder}</span>}
                              </div>
                              {d.notes && <p className="mt-0.5 line-clamp-1 text-xs italic text-slate-500">{d.notes}</p>}
                            </div>
                            <div className="flex shrink-0 items-center">
                              <button onClick={() => setPreviewId(d.id)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy" title="Visualizar" aria-label="Visualizar"><Eye className="h-4 w-4" /></button>
                              <a href={downloadUrl(d.url)} download={d.originalName} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy" title="Baixar" aria-label="Baixar"><Download className="h-4 w-4" /></a>
                              {["LAUDO", "PRONTUARIO"].includes(d.type) && (isPdfName(d.originalName) || isImageName(d.originalName)) && (
                                <Link
                                  href={d.equipment ? `/equipamentos/${d.equipment.id}/editar?doc=${d.id}` : `/equipamentos/novo?cliente=${d.clientId}&doc=${d.id}`}
                                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy"
                                  title={d.equipment ? `Completar a ficha do ${d.equipment.tag} com os dados deste documento` : "Cadastrar um vaso com os dados deste documento"}
                                  aria-label={d.equipment ? "Completar ficha do vaso com este documento" : "Cadastrar vaso com este documento"}
                                >
                                  {d.equipment ? <FileSearch className="h-4 w-4" /> : <FilePlus2 className="h-4 w-4" />}
                                </Link>
                              )}
                              <button onClick={() => toggleVisible(d)} className={cn("inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg hover:bg-slate-100", d.visibleToClient ? "text-sky-600" : "text-slate-300 hover:text-slate-500")} title={d.visibleToClient ? "Visível no portal do cliente (clique para ocultar)" : "Oculto no portal do cliente (clique para mostrar)"} aria-label={d.visibleToClient ? "Ocultar do portal do cliente" : "Mostrar no portal do cliente"} aria-pressed={d.visibleToClient}><Globe className="h-4 w-4" /></button>
                              <button onClick={() => setEditing(d)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy" title="Editar classificação" aria-label="Editar"><Pencil className="h-4 w-4" /></button>
                              {canDelete && (
                                <button onClick={() => remove(d)} className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Excluir" aria-label="Excluir"><Trash2 className="h-4 w-4" /></button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
            {filtered.length > limit && (
              <button onClick={() => setLimit((l) => l + 150)} className="w-full rounded-lg border border-slate-200 py-2 text-sm font-medium text-navy hover:bg-slate-50">
                Mostrar mais ({filtered.length - limit} restantes)
              </button>
            )}
            {!filtered.length && (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
                {scoped.length ? "Nenhum arquivo com esses filtros." : "Nenhum documento na biblioteca ainda. Use \"Importar documentos\" para trazer os arquivos que já existem (pode ser a pasta inteira)."}
              </div>
            )}
          </div>
        </>
      )}

      {confirmTrash && (
        <PasswordConfirm
          title={`Mover ${selected.size} documento(s) para a lixeira?`}
          message={"Eles saem da biblioteca, do portal e de Validades.\nFicam guardados na lixeira (Configurações → Lixeira), onde dá para restaurar ou apagar de vez."}
          confirmLabel="Mover para a lixeira"
          onConfirm={trashSelected}
          onClose={() => setConfirmTrash(false)}
        />
      )}
      {importing && (
        <DocumentImporter
          clientId={clientId}
          clients={clients}
          equipmentsByClient={equipmentsByClient}
          sitesByClient={sitesByClient}
          existing={documents}
          onClose={() => { setImporting(false); router.refresh(); }}
          onUploaded={(doc) =>
            setDocuments((c) => [{ ...doc, createdAt: String(doc.createdAt), documentDate: doc.documentDate ? String(doc.documentDate) : null, validUntil: doc.validUntil ? String(doc.validUntil) : null, client: doc.client ?? (clients ? { id: doc.clientId, companyName: clientName(doc.clientId) } : null) }, ...c])
          }
        />
      )}

      {preview && (
        <PreviewModal
          doc={preview}
          position={`${previewIndex + 1} de ${filtered.length}`}
          onClose={() => setPreviewId(null)}
          onPrev={previewIndex > 0 ? () => setPreviewId(filtered[previewIndex - 1].id) : undefined}
          onNext={previewIndex < filtered.length - 1 ? () => setPreviewId(filtered[previewIndex + 1].id) : undefined}
          onEdit={() => setEditing(preview)}
          clientLabel={global ? preview.client?.companyName || clientName(preview.clientId) : undefined}
        />
      )}

      {editing && (
        <EditModal
          doc={editing}
          equipments={equipmentsByClient[editing.clientId] || []}
          sites={sitesByClient[editing.clientId] || []}
          onClose={() => setEditing(null)}
          onSaved={(doc) => {
            setDocuments((c) => c.map((d) => (d.id === doc.id ? { ...d, ...doc, createdAt: String(doc.createdAt), documentDate: doc.documentDate ? String(doc.documentDate) : null, validUntil: doc.validUntil ? String(doc.validUntil) : null, client: d.client } : d)));
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

function PreviewModal({
  doc,
  position,
  onClose,
  onPrev,
  onNext,
  onEdit,
  clientLabel,
}: {
  doc: LibraryDocument;
  position: string;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onEdit: () => void;
  clientLabel?: string;
}) {
  const ext = extensionOf(doc.originalName);
  const isImage = isImageName(doc.originalName) || doc.mimeType.startsWith("image/");
  const isPdf = isPdfName(doc.originalName) || doc.mimeType === "application/pdf";
  const isOffice = OFFICE.includes(ext) && /^https:\/\//.test(doc.url);
  const isText = ["txt", "csv", "xml"].includes(ext);
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/80" role="dialog" aria-modal="true" aria-label={`Visualizar ${doc.originalName}`}>
      <div className="flex flex-wrap items-center gap-2 bg-white px-3 py-2 shadow">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-800" title={doc.originalName}>{doc.originalName}</p>
          <p className="truncate text-xs text-slate-500">
            {[clientLabel, DOCUMENT_TYPE_LABEL[doc.type], doc.equipment ? `Equip. ${doc.equipment.tag}` : null, doc.site?.name, doc.documentDate ? fmtDate(doc.documentDate) : null, formatBytes(doc.sizeBytes), position].filter(Boolean).join(" · ")}
          </p>
        </div>
        <button onClick={onPrev} disabled={!onPrev} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Anterior" title="Anterior (←)"><ChevronLeft className="h-5 w-5" /></button>
        <button onClick={onNext} disabled={!onNext} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30" aria-label="Próximo" title="Próximo (→)"><ChevronRight className="h-5 w-5" /></button>
        <button onClick={onEdit} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100"><Pencil className="h-4 w-4" /> Editar</button>
        <a href={downloadUrl(doc.url)} download={doc.originalName} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy px-3 text-sm font-semibold text-white hover:bg-navy/90"><Download className="h-4 w-4" /> Baixar</a>
        <button onClick={onClose} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Fechar" title="Fechar (Esc)"><X className="h-5 w-5" /></button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-2 sm:p-4" onClick={onClose}>
        <div className="flex h-full w-full items-center justify-center" onClick={(e) => e.stopPropagation()}>
          {isImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={doc.url} alt={doc.originalName} className="max-h-full max-w-full rounded bg-white object-contain shadow-lg" />
          ) : isPdf ? (
            <iframe key={doc.id} src={doc.url} title={doc.originalName} className="h-full w-full max-w-5xl rounded bg-white shadow-lg" />
          ) : isOffice ? (
            <iframe key={doc.id} src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(doc.url)}`} title={doc.originalName} className="h-full w-full max-w-6xl rounded bg-white shadow-lg" />
          ) : isText ? (
            <iframe key={doc.id} src={doc.url} title={doc.originalName} className="h-full w-full max-w-5xl rounded bg-white shadow-lg" />
          ) : (
            <div className="rounded-xl bg-white p-8 text-center shadow-lg">
              <FileIcon name={doc.originalName} className="mx-auto h-12 w-12 text-slate-400" />
              <p className="mt-3 font-medium text-slate-800">Este tipo de arquivo ({ext.toUpperCase() || "?"}) não tem prévia no navegador.</p>
              <a href={downloadUrl(doc.url)} download={doc.originalName} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white"><Download className="h-4 w-4" /> Baixar arquivo</a>
            </div>
          )}
        </div>
      </div>
      {doc.notes && <p className="bg-white px-4 py-2 text-sm text-slate-600"><b>Observação:</b> {doc.notes}</p>}
    </div>
  );
}

function EditModal({
  doc,
  equipments,
  sites,
  onClose,
  onSaved,
}: {
  doc: LibraryDocument;
  equipments: Array<{ id: string; tag: string }>;
  sites: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: (doc: LibraryDocument) => void;
}) {
  const [form, setForm] = useState({
    originalName: doc.originalName,
    type: doc.type,
    equipmentId: doc.equipment?.id || "",
    siteId: doc.site?.id || "",
    documentDate: doc.documentDate ? doc.documentDate.slice(0, 10) : "",
    validUntil: doc.validUntil ? doc.validUntil.slice(0, 10) : "",
    notes: doc.notes || "",
  });
  const [visibleToClient, setVisibleToClient] = useState(doc.visibleToClient);
  const [linked, setLinked] = useState<string[]>(doc.linkedEquipmentIds || []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await fetch(`/api/clientes/${doc.clientId}/documents/${doc.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        validUntil: form.type === "LAUDO" ? form.validUntil : "",
        visibleToClient,
        linkedEquipmentIds: form.type === "ART" ? linked.filter((id) => id !== form.equipmentId) : [],
      }),
    });
    const data = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Não foi possível salvar.");
      return;
    }
    onSaved(data.document);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="Editar documento">
      <form onSubmit={save} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-800">Editar documento</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>
        <label className="block text-sm font-medium text-slate-700">Nome<input value={form.originalName} onChange={(e) => set("originalName", e.target.value)} className={cn(inputClass, "mt-1")} required /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">Tipo
            <select value={form.type} onChange={(e) => set("type", e.target.value)} className={cn(inputClass, "mt-1")}>
              {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">Equipamento
            <select value={form.equipmentId} onChange={(e) => set("equipmentId", e.target.value)} className={cn(inputClass, "mt-1")}>
              <option value="">Geral do cliente</option>
              {equipments.map((eq) => <option key={eq.id} value={eq.id}>{eq.tag}</option>)}
            </select>
          </label>
          {sites.length > 0 && (
            <label className="block text-sm font-medium text-slate-700">Frente
              <select value={form.siteId} onChange={(e) => set("siteId", e.target.value)} className={cn(inputClass, "mt-1")}>
                <option value="">Sem frente</option>
                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium text-slate-700">{form.type === "LAUDO" ? "Data do laudo" : "Data do documento"}<input type="date" value={form.documentDate} onChange={(e) => set("documentDate", e.target.value)} className={cn(inputClass, "mt-1")} /></label>
          {form.type === "LAUDO" && (
            <label className="block text-sm font-medium text-slate-700">Vence em (próxima inspeção)<input type="date" value={form.validUntil} onChange={(e) => set("validUntil", e.target.value)} className={cn(inputClass, "mt-1")} /></label>
          )}
        </div>
        {form.type === "LAUDO" && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
            {form.equipmentId && (form.documentDate || form.validUntil)
              ? `Este laudo entra em Validades do vaso. Vencimento: ${form.validUntil ? "a data informada" : "data do laudo + 12 meses"} (vale o laudo mais recente do vaso).`
              : "Para entrar em Validades, escolha o equipamento e informe a data do laudo ou o vencimento."}
          </p>
        )}
        {form.type === "ART" && equipments.length > 1 && (
          <fieldset className="rounded-lg border border-violet-200 bg-violet-50/50 p-3">
            <legend className="px-1 text-sm font-medium text-violet-800">ART de frota: outros vasos cobertos por esta ART</legend>
            <p className="mb-2 text-xs text-violet-700">Marque os vasos do mesmo comboio. A ART aparece no portal junto com o laudo de cada um.</p>
            <div className="grid max-h-40 grid-cols-2 gap-1 overflow-y-auto sm:grid-cols-3">
              {equipments.filter((eq) => eq.id !== form.equipmentId).map((eq) => (
                <label key={eq.id} className="flex items-center gap-1.5 text-sm text-slate-700">
                  <input type="checkbox" checked={linked.includes(eq.id)} onChange={(e) => setLinked((cur) => (e.target.checked ? [...cur, eq.id] : cur.filter((id) => id !== eq.id)))} />
                  {eq.tag}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={visibleToClient} onChange={(e) => setVisibleToClient(e.target.checked)} />
          Visível no portal do cliente
        </label>
        <label className="block text-sm font-medium text-slate-700">Observação<textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className={cn(inputClass, "mt-1")} placeholder="Ex.: laudo antigo feito por outra empresa; validade até..." /></label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="min-h-10 rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Cancelar</button>
          <button disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar
          </button>
        </div>
      </form>
    </div>
  );
}
