"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { upload as blobUpload } from "@vercel/blob/client";
import { CheckCircle2, ChevronDown, Filter, FolderUp, Loader2, RotateCcw, Trash2, Upload, X, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DOCUMENT_TYPES,
  formatBytes,
  guessDocumentDate,
  guessDocumentType,
  guessEquipmentId,
  guessSiteId,
  isAllowedLibraryFile,
  isJunkFile,
  isPdfName,
  LIBRARY_MAX_BYTES,
  safeStorageName,
} from "@/lib/document-library";
import type { LibraryDocument, LibraryOption } from "./types";
import { autoRegisterFromLaudo, compactTag, type AiInfo } from "@/lib/laudo-auto-register";

type Row = {
  key: string;
  file: File;
  path: string; // caminho relativo (pasta/arquivo) quando veio de uma pasta
  type: string;
  equipmentId: string;
  siteId: string;
  documentDate: string;
  validUntil: string;
  include: boolean;
  duplicate: boolean;
  status: "pendente" | "enviando" | "ok" | "erro";
  progress: number;
  error?: string;
  /** Cadastro automático do vaso a partir do laudo. */
  auto?: { state: "lendo" | "ok" | "aviso"; message: string };
};


/** Envio direto ao Cloudflare R2: pede a URL assinada ao app e envia o arquivo com progresso. */
/**
 * Alguns arquivos chegam ao navegador com tamanho 0 (ex.: arquivos do OneDrive/Google Drive
 * que estão só na nuvem). Tenta ler o conteúdo; se vier vazio, explica o que fazer.
 */
async function realFile(file: File): Promise<File> {
  if (file.size > 0) return file;
  const buf = await file.arrayBuffer().catch(() => null);
  if (buf && buf.byteLength > 0) return new File([buf], file.name, { type: file.type, lastModified: file.lastModified });
  throw new Error("O arquivo chegou vazio do computador. Se ele está no OneDrive/Google Drive, deixe-o disponível offline (baixe a pasta) e envie de novo.");
}

async function r2Upload(clientId: string, pathname: string, file: File, onProgress: (percentage: number) => void): Promise<{ url: string }> {
  const res = await fetch(`/api/clientes/${clientId}/documents/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pathname, size: file.size }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.uploadUrl) throw new Error(data.error || "Falha ao autorizar o envio.");
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", data.uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`O armazenamento recusou o arquivo (${xhr.status}).`)));
    xhr.onerror = () => reject(new Error("Falha de rede no envio (confira o CORS do bucket R2)."));
    xhr.send(file);
  });
  return { url: data.url };
}

const inputClass = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-navy focus:outline-none";

/** Lê os arquivos de uma pasta arrastada (inclui subpastas). */
async function filesFromDrop(items: DataTransferItemList): Promise<Array<{ file: File; path: string }>> {
  const out: Array<{ file: File; path: string }> = [];
  const walk = async (entry: any, prefix: string): Promise<void> => {
    if (!entry) return;
    if (entry.isFile) {
      const file: File = await new Promise((resolve, reject) => entry.file(resolve, reject));
      out.push({ file, path: prefix + file.name });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      const readAll = async (): Promise<any[]> => {
        const batch: any[] = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
        return batch.length ? batch.concat(await readAll()) : [];
      };
      for (const child of await readAll()) await walk(child, `${prefix}${entry.name}/`);
    }
  };
  const entries = Array.from(items)
    .map((item) => (typeof item.webkitGetAsEntry === "function" ? item.webkitGetAsEntry() : null))
    .filter(Boolean);
  if (!entries.length) return out;
  for (const entry of entries) await walk(entry, "");
  return out;
}

export function DocumentImporter({
  clientId: fixedClientId,
  clients,
  equipmentsByClient,
  sitesByClient,
  existing,
  onClose,
  onUploaded,
}: {
  clientId?: string;
  clients?: LibraryOption[];
  equipmentsByClient: Record<string, Array<{ id: string; tag: string }>>;
  sitesByClient: Record<string, Array<{ id: string; name: string }>>;
  existing: LibraryDocument[];
  onClose: () => void;
  onUploaded: (doc: LibraryDocument) => void;
}) {
  const [clientId, setClientId] = useState(fixedClientId || "");
  const [rows, setRows] = useState<Row[]>([]);
  const [dragging, setDragging] = useState(false);
  const [visibleToClient, setVisibleToClient] = useState(true);
  const [autoRegister, setAutoRegister] = useState(true);
  const [ai, setAi] = useState<AiInfo>({ available: false, needsText: false });
  // TAG → vaso do cliente; uma fila garante que dois laudos do mesmo vaso não criem dois vasos.
  const tagsRef = useRef(new Map<string, { id: string; tag: string }>());
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const [running, setRunning] = useState(false);
  const [typeMenu, setTypeMenu] = useState(false);
  const typeMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!typeMenu) return;
    const close = (e: MouseEvent) => { if (!typeMenuRef.current?.contains(e.target as Node)) setTypeMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setTypeMenu(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [typeMenu]);
  const [direct, setDirect] = useState<boolean | null>(null);
  const [storageMode, setStorageMode] = useState<"r2" | "blob">("blob");
  const filesRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  const equipments = useMemo(() => equipmentsByClient[clientId] || [], [equipmentsByClient, clientId]);
  const sites = useMemo(() => sitesByClient[clientId] || [], [sitesByClient, clientId]);

  useEffect(() => {
    tagsRef.current = new Map(equipments.map((e) => [compactTag(e.tag), e]));
  }, [equipments]);

  useEffect(() => {
    fetch("/api/laudos/extrair")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setAi({ available: Boolean(d.ai), needsText: Boolean(d.needsText) }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!clientId) return;
    fetch(`/api/clientes/${clientId}/documents/upload`)
      .then((r) => r.json())
      .then((d) => { setDirect(!!d.direct); setStorageMode(d.mode === "r2" ? "r2" : "blob"); })
      .catch(() => setDirect(false));
  }, [clientId]);

  // Ao trocar de cliente, refaz a classificação de vaso/frente.
  useEffect(() => {
    setRows((current) =>
      current.map((r) => ({
        ...r,
        equipmentId: guessEquipmentId(r.path, equipments),
        siteId: guessSiteId(r.path, sites),
        duplicate: isDuplicate(r.file, r.path),
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  function isDuplicate(file: File, path: string) {
    const name = path.split("/").pop() || file.name;
    return existing.some((d) => d.clientId === clientId && d.originalName === name && d.sizeBytes === file.size);
  }

  function addFiles(list: Array<{ file: File; path: string }>) {
    const skipped: string[] = [];
    const next: Row[] = [];
    for (const { file, path } of list) {
      if (isJunkFile(path)) continue;
      if (!isAllowedLibraryFile(file.name)) {
        skipped.push(file.name);
        continue;
      }
      if (file.size > LIBRARY_MAX_BYTES) {
        skipped.push(`${file.name} (maior que ${formatBytes(LIBRARY_MAX_BYTES)})`);
        continue;
      }
      const duplicate = isDuplicate(file, path);
      next.push({
        key: `${path}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        path,
        type: guessDocumentType(path),
        equipmentId: guessEquipmentId(path, equipments),
        siteId: guessSiteId(path, sites),
        documentDate: guessDocumentDate(path),
        validUntil: "",
        include: !duplicate,
        duplicate,
        status: "pendente",
        progress: 0,
      });
    }
    setRows((current) => {
      const seen = new Set(current.map((r) => `${r.path}|${r.file.size}`));
      return [...current, ...next.filter((r) => !seen.has(`${r.path}|${r.file.size}`))];
    });
    if (skipped.length) {
      window.alert(`Arquivos ignorados (tipo não aceito ou grande demais):\n${skipped.slice(0, 15).join("\n")}${skipped.length > 15 ? `\n... e mais ${skipped.length - 15}` : ""}`);
    }
  }

  function update(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  /** Marca para envio só os arquivos dos tipos escolhidos (null = todos). Já existentes ficam de fora. */
  function onlyTypes(types: string[] | null) {
    setRows((current) => current.map((r) => (r.status === "ok" || r.status === "enviando" ? r : { ...r, include: (types === null || types.includes(r.type)) && !r.duplicate })));
  }
  const isPdfRow = (r: Row) => /\.pdf$/i.test(r.file.name) || r.file.type === "application/pdf";
  /** Só PDFs: todos os PDFs (all=true) ou tira os não-PDF do que já está marcado. */
  function onlyPdf(all: boolean) {
    setRows((current) => current.map((r) => (r.status === "ok" || r.status === "enviando" ? r : { ...r, include: (all ? true : r.include) && isPdfRow(r) && !r.duplicate })));
  }
  function toggleType(type: string) {
    const on = rows.some((r) => r.type === type && r.include && r.status !== "ok");
    setRows((current) => current.map((r) => (r.type !== type || r.status === "ok" || r.status === "enviando" ? r : { ...r, include: !on && !r.duplicate })));
  }

  function applyAll(patch: Partial<Row>) {
    setRows((current) => current.map((r) => (r.include && r.status !== "ok" ? { ...r, ...patch } : r)));
  }

  async function uploadOne(original: Row) {
    update(original.key, { status: "enviando", progress: 0, error: undefined });
    let row = original;
    try {
      row = { ...original, file: await realFile(original.file) };
    } catch (error) {
      update(original.key, { status: "erro", error: (error as Error).message });
      return;
    }
    const folderPath = row.path.includes("/") ? row.path.split("/").slice(0, -1).join("/") : "";
    const meta = {
      type: row.type,
      siteId: row.siteId,
      equipmentId: row.equipmentId,
      documentDate: row.documentDate,
      validUntil: row.type === "LAUDO" ? row.validUntil : "",
      visibleToClient: visibleToClient ? "true" : "false",
      folder: folderPath,
    };
    try {
      let res: Response;
      if (direct) {
        const pathname = `engeserv/clients/${clientId}/library/${safeStorageName(row.file.name)}`;
        const blob =
          storageMode === "r2"
            ? await r2Upload(clientId, pathname, row.file, (percentage) => update(row.key, { progress: percentage }))
            : await blobUpload(pathname, row.file, {
                access: "public",
                handleUploadUrl: `/api/clientes/${clientId}/documents/upload`,
                multipart: row.file.size > 8 * 1024 * 1024,
                contentType: row.file.type || undefined,
                onUploadProgress: ({ percentage }) => update(row.key, { progress: Math.round(percentage) }),
              });
        res = await fetch(`/api/clientes/${clientId}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...meta,
            url: blob.url,
            originalName: row.file.name,
            sizeBytes: row.file.size,
            mimeType: row.file.type,
          }),
        });
      } else {
        const form = new FormData();
        form.append("file", row.file);
        Object.entries(meta).forEach(([k, v]) => form.append(k, String(v)));
        res = await fetch(`/api/clientes/${clientId}/documents`, { method: "POST", body: form });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha ao registrar o documento.");
      update(row.key, { status: "ok", progress: 100 });
      let document = data.document;
      if (autoRegister && ["LAUDO", "PRONTUARIO"].includes(row.type) && isPdfName(row.file.name)) {
        update(row.key, { auto: { state: "lendo", message: "Lendo o laudo..." } });
        const run = queueRef.current.then(() =>
          autoRegisterFromLaudo({ clientId, file: row.file, doc: data.document, ai, tags: tagsRef.current }),
        );
        queueRef.current = run.catch(() => undefined);
        try {
          // Não deixa um laudo difícil travar a fila: depois de 90 s segue em frente
          // (a leitura no servidor completa os dados depois).
          const result = await Promise.race([
            run,
            new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 90_000)),
          ]);
          if (result.document) document = result.document;
          update(row.key, { auto: { state: result.state, message: result.message } });
        } catch {
          update(row.key, { auto: { state: "aviso", message: "Leitura demorou ou falhou no navegador; o servidor vai ler as datas e ligar ao vaso na página do cliente." } });
        }
      }
      onUploaded(document);
    } catch (error) {
      const message = (error as Error)?.message || "Falha no envio.";
      update(row.key, { status: "erro", error: message.replace(/^Vercel Blob: /, "") });
    }
  }

  async function start() {
    if (!clientId || direct === null) return;
    const queue = rows.filter((r) => r.include && r.status !== "ok");
    setRunning(true);
    let index = 0;
    const worker = async () => {
      while (index < queue.length) {
        const row = queue[index++];
        await uploadOne(row);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setRunning(false);
  }

  const selected = rows.filter((r) => r.include && r.status !== "ok");
  const done = rows.filter((r) => r.status === "ok").length;
  const failed = rows.filter((r) => r.status === "erro").length;
  const totalBytes = selected.reduce((sum, r) => sum + r.file.size, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Importar documentos">
      <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-800">Importar documentos</h2>
            <p className="text-sm text-slate-500">
              Arraste arquivos ou uma pasta inteira. O app sugere o tipo, o vaso (pela TAG no nome) e a data; confira antes de enviar. Laudos técnicos ligados a um vaso e com data entram em Validades.
            </p>
          </div>
          <button onClick={onClose} disabled={running} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {!fixedClientId && (
            <label className="block max-w-md text-sm font-medium text-slate-700">
              Cliente
              <select value={clientId} onChange={(e) => setClientId(e.target.value)} disabled={running} className={cn(inputClass, "mt-1")}>
                <option value="">Selecione o cliente</option>
                {(clients || []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          )}

          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={async (e) => {
              e.preventDefault();
              setDragging(false);
              const fromEntries = await filesFromDrop(e.dataTransfer.items);
              addFiles(fromEntries.length ? fromEntries : Array.from(e.dataTransfer.files).map((file) => ({ file, path: file.name })));
            }}
            className={cn(
              "flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
              dragging ? "border-navy bg-navy/5" : "border-slate-300 bg-slate-50",
            )}
          >
            <Upload className="h-8 w-8 text-slate-400" />
            <p className="text-sm text-slate-600">
              Solte aqui os arquivos ou pastas (PDF, fotos, Word, Excel, DWG, ZIP... até {formatBytes(LIBRARY_MAX_BYTES)} cada)
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" onClick={() => filesRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90">
                <Upload className="h-4 w-4" /> Escolher arquivos
              </button>
              <button type="button" onClick={() => folderRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                <FolderUp className="h-4 w-4" /> Escolher pasta inteira
              </button>
            </div>
            <input ref={filesRef} type="file" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files || []).map((file) => ({ file, path: file.name }))); e.target.value = ""; }} />
            <input
              ref={folderRef}
              type="file"
              multiple
              className="hidden"
              {...({ webkitdirectory: "", directory: "" } as any)}
              onChange={(e) => { addFiles(Array.from(e.target.files || []).map((file) => ({ file, path: (file as any).webkitRelativePath || file.name }))); e.target.value = ""; }}
            />
          </div>

          {rows.length > 0 && (
            <>
              <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                <div className="relative" ref={typeMenuRef}>
                  <button
                    type="button"
                    onClick={() => setTypeMenu((v) => !v)}
                    disabled={running}
                    aria-expanded={typeMenu}
                    className="inline-flex items-center gap-2 rounded-md border border-navy/30 bg-white px-3 py-1.5 text-sm font-medium text-navy shadow-sm hover:bg-navy/5 disabled:opacity-50"
                  >
                    <Filter className="h-4 w-4" /> Enviar apenas...
                    <ChevronDown className={cn("h-4 w-4 transition", typeMenu && "rotate-180")} />
                  </button>
                  {typeMenu && (
                    <div className="absolute left-0 top-full z-30 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-2 shadow-2xl ring-1 ring-black/5" role="menu">
                      <p className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Quais tipos enviar</p>
                      <div className="mb-1 flex gap-1.5 px-1">
                        <button type="button" onClick={() => onlyTypes(null)} className="flex-1 rounded-md bg-navy px-2 py-1.5 text-xs font-semibold text-white hover:bg-navy/90">Tudo</button>
                        <button type="button" onClick={() => onlyTypes(["LAUDO"])} className="flex-1 rounded-md bg-blue-50 px-2 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100">Só laudos</button>
                        <button type="button" onClick={() => onlyPdf(true)} className="flex-1 rounded-md bg-rose-50 px-2 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100">Só PDF</button>
                        <button type="button" onClick={() => onlyTypes([])} className="flex-1 rounded-md bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200">Nenhum</button>
                      </div>
                      <button type="button" onClick={() => onlyPdf(false)} className="mb-1 w-full rounded-md px-2 py-1 text-left text-xs font-medium text-rose-700 hover:bg-rose-50">
                        Tirar os que não são PDF ({rows.filter((r) => r.include && r.status !== "ok" && !isPdfRow(r)).length}) dos marcados
                      </button>
                      <ul className="max-h-64 overflow-y-auto">
                        {DOCUMENT_TYPES.map((t) => {
                          const pending = rows.filter((r) => r.type === t.value && r.status !== "ok");
                          if (!pending.length) return null;
                          const marked = pending.filter((r) => r.include).length;
                          const bytes = pending.filter((r) => r.include).reduce((sum, r) => sum + r.file.size, 0);
                          return (
                            <li key={t.value}>
                              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                                <input type="checkbox" checked={marked > 0} ref={(el) => { if (el) el.indeterminate = marked > 0 && marked < pending.filter((r) => !r.duplicate).length; }} onChange={() => toggleType(t.value)} />
                                <span className={cn("rounded px-1.5 py-0.5 text-xs font-semibold", t.color)}>{t.label}</span>
                                <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-slate-500">
                                  {marked > 0 && <span className="text-slate-400">{formatBytes(bytes)} · </span>}
                                  {marked}/{pending.length}
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="border-t border-slate-100 px-2 pt-2 text-[11px] leading-snug text-slate-500">Arquivos que já estão na biblioteca ficam de fora. Você ainda pode marcar ou desmarcar um a um na lista.</p>
                    </div>
                  )}
                </div>
                <span className="font-medium text-slate-700">Aplicar aos selecionados:</span>
                <select className={cn(inputClass, "w-auto")} defaultValue="" onChange={(e) => { if (e.target.value) applyAll({ type: e.target.value }); e.target.value = ""; }} disabled={running}>
                  <option value="">Tipo...</option>
                  {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <select className={cn(inputClass, "w-auto")} defaultValue="" onChange={(e) => { if (e.target.value) applyAll({ equipmentId: e.target.value === "-" ? "" : e.target.value }); e.target.value = ""; }} disabled={running || !clientId}>
                  <option value="">Equipamento...</option>
                  <option value="-">Nenhum (documento geral)</option>
                  {equipments.map((eq) => <option key={eq.id} value={eq.id}>{eq.tag}</option>)}
                </select>
                {sites.length > 0 && (
                  <select className={cn(inputClass, "w-auto")} defaultValue="" onChange={(e) => { if (e.target.value) applyAll({ siteId: e.target.value === "-" ? "" : e.target.value }); e.target.value = ""; }} disabled={running}>
                    <option value="">Frente...</option>
                    <option value="-">Sem frente</option>
                    {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                )}
                <button type="button" onClick={() => setRows((c) => c.filter((r) => r.status === "enviando"))} disabled={running} className="ml-auto text-sm font-medium text-rose-600 hover:underline">
                  Limpar lista
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                    <tr>
                      <th className="w-8 px-2 py-2"><input type="checkbox" aria-label="Selecionar todos" checked={rows.every((r) => r.include || r.status === "ok")} onChange={(e) => setRows((c) => c.map((r) => (r.status === "ok" ? r : { ...r, include: e.target.checked })))} disabled={running} /></th>
                      <th className="px-2 py-2">Arquivo</th>
                      <th className="px-2 py-2">Tipo</th>
                      <th className="px-2 py-2">Equipamento</th>
                      {sites.length > 0 && <th className="px-2 py-2">Frente</th>}
                      <th className="px-2 py-2">Data do documento / vencimento</th>
                      <th className="w-28 px-2 py-2">Situação</th>
                      <th className="w-8 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => {
                      const locked = running || r.status === "ok" || r.status === "enviando";
                      return (
                        <tr key={r.key} className={cn(!r.include && r.status !== "ok" && "opacity-50")}>
                          <td className="px-2 py-2"><input type="checkbox" checked={r.include || r.status === "ok"} disabled={locked} onChange={(e) => update(r.key, { include: e.target.checked })} aria-label={`Enviar ${r.file.name}`} /></td>
                          <td className="max-w-[260px] px-2 py-2">
                            <p className="truncate font-medium text-slate-800" title={r.path}>{r.file.name}</p>
                            <p className="truncate text-xs text-slate-400" title={r.path}>
                              {r.path.includes("/") ? `${r.path.split("/").slice(0, -1).join(" / ")} · ` : ""}{formatBytes(r.file.size)}
                              {r.duplicate && <span className="ml-1 font-medium text-amber-600">· já está na biblioteca</span>}
                            </p>
                          </td>
                          <td className="px-2 py-2">
                            <select className={inputClass} value={r.type} disabled={locked} onChange={(e) => update(r.key, { type: e.target.value })}>
                              {DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                            </select>
                          </td>
                          <td className="px-2 py-2">
                            <select className={inputClass} value={r.equipmentId} disabled={locked || !clientId} onChange={(e) => update(r.key, { equipmentId: e.target.value })}>
                              <option value="">Geral do cliente</option>
                              {equipments.map((eq) => <option key={eq.id} value={eq.id}>{eq.tag}</option>)}
                            </select>
                          </td>
                          {sites.length > 0 && (
                            <td className="px-2 py-2">
                              <select className={inputClass} value={r.siteId} disabled={locked} onChange={(e) => update(r.key, { siteId: e.target.value })}>
                                <option value="">Sem frente</option>
                                {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                              </select>
                            </td>
                          )}
                          <td className="px-2 py-2">
                            <input type="date" className={inputClass} value={r.documentDate} disabled={locked} onChange={(e) => update(r.key, { documentDate: e.target.value })} aria-label={`Data de ${r.file.name}`} />
                            {r.type === "LAUDO" && (
                              <label className="mt-1 block text-[11px] font-medium text-slate-500">
                                Vence em (próxima inspeção)
                                <input type="date" className={inputClass} value={r.validUntil} disabled={locked} onChange={(e) => update(r.key, { validUntil: e.target.value })} aria-label={`Vencimento de ${r.file.name}`} />
                              </label>
                            )}
                          </td>
                          <td className="min-w-[200px] px-2 py-2 text-xs">
                            {r.status === "ok" && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Enviado</span>}
                            {r.auto && (
                              <span className={cn("mt-1 flex items-start gap-1", r.auto.state === "ok" ? "text-emerald-700" : r.auto.state === "aviso" ? "text-amber-700" : "text-navy")} title={r.auto.message}>
                                {r.auto.state === "lendo" && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
                                <span className="line-clamp-3">{r.auto.message}</span>
                              </span>
                            )}
                            {r.status === "enviando" && <span className="inline-flex items-center gap-1 text-navy"><Loader2 className="h-4 w-4 animate-spin" /> {r.progress}%</span>}
                            {r.status === "pendente" && <span className="text-slate-400">{r.include ? "Na fila" : "Não enviar"}</span>}
                            {r.status === "erro" && (
                              <span className="inline-flex items-center gap-1 text-rose-700" title={r.error}>
                                <XCircle className="h-4 w-4 shrink-0" /> <span className="line-clamp-2">{r.error}</span>
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2">
                            {r.status === "erro" ? (
                              <button type="button" onClick={() => uploadOne(r)} disabled={running} className="rounded p-1 text-navy hover:bg-slate-100" aria-label="Tentar de novo" title="Tentar de novo"><RotateCcw className="h-4 w-4" /></button>
                            ) : (
                              <button type="button" onClick={() => setRows((c) => c.filter((x) => x.key !== r.key))} disabled={locked} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-30" aria-label="Tirar da lista" title="Tirar da lista"><Trash2 className="h-4 w-4" /></button>
                            )}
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700" title="Para cada laudo ou prontuário em PDF: lê a TAG e os dados, cadastra o vaso (ou completa os campos vazios do vaso que já existe) e liga o documento a ele.">
            <input type="checkbox" checked={autoRegister} onChange={(e) => setAutoRegister(e.target.checked)} disabled={running} />
            Cadastrar vasos pelos laudos{ai.available ? " (com IA)" : ""}
          </label>
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={visibleToClient} onChange={(e) => setVisibleToClient(e.target.checked)} disabled={running} />
            Deixar visível no portal do cliente
          </label>
          <p className="text-sm text-slate-500">
            {rows.length ? `${selected.length} para enviar (${formatBytes(totalBytes)}) · ${done} enviado(s)${failed ? ` · ${failed} com erro` : ""}` : "Nenhum arquivo escolhido."}
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={running} className="min-h-10 rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50">
              {done && !selected.length ? "Concluir" : "Fechar"}
            </button>
            <button
              type="button"
              onClick={start}
              disabled={running || !selected.length || !clientId || direct === null}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
            >
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              {running ? "Enviando..." : `Enviar ${selected.length || ""} arquivo(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
