"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { PasswordConfirm } from "@/components/library/PasswordConfirm";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-library";

type Item = { id: string; clientName: string; type: string; originalName: string; sizeBytes: number; deletedAt: string; deletedByName: string };

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Lixeira da biblioteca: restaurar ou apagar de vez (com senha do administrador). */
export function LibraryTrash() {
  const [data, setData] = useState<{ items: Item[]; total: number; totalBytes: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirmEmpty, setConfirmEmpty] = useState<null | "all" | "selected">(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/biblioteca/lixeira", { cache: "no-store" });
    if (res.ok) setData(await res.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  async function post(body: object) {
    const res = await fetch("/api/biblioteca/lixeira", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: res.ok, data: await res.json().catch(() => ({})) };
  }

  async function restore(all: boolean) {
    setBusy("restaurar");
    setMessage("");
    const { ok, data: r } = await post({ action: "restaurar", ...(all ? { all: true } : { ids: Array.from(selected) }) });
    setBusy("");
    setMessage(ok ? `${r.restored} documento(s) restaurado(s) para a biblioteca.${r.skipped ? ` ${r.skipped} não voltaram porque o cliente foi excluído.` : ""}` : r.error || "Falha ao restaurar.");
    setSelected(new Set());
    load();
  }

  async function purge(password: string): Promise<string | null> {
    const target = confirmEmpty === "all" ? { all: true } : { ids: Array.from(selected) };
    let total = 0;
    // O servidor apaga em lotes; repete até acabar.
    for (let round = 0; round < 50; round++) {
      setBusy(`Apagando… ${total}`);
      const { ok, data: r } = await post({ action: "esvaziar", password, ...target });
      if (!ok) { setBusy(""); return r.error || "Falha ao apagar."; }
      total += r.purged;
      if (!r.remaining) break;
    }
    setBusy("");
    setConfirmEmpty(null);
    setSelected(new Set());
    setMessage(`${total} documento(s) apagado(s) de vez.`);
    load();
    return null;
  }

  const items = data?.items || [];
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-slate-800"><Trash2 className="h-5 w-5 text-rose-600" /> Lixeira da biblioteca</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {data ? (data.total ? `${data.total} documento(s) · ${formatBytes(data.totalBytes)}` : "A lixeira está vazia.") : "Carregando…"}
          </p>
        </div>
        {!!data?.total && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => restore(!selected.size)} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg border border-navy px-3 py-2 text-sm font-semibold text-navy hover:bg-navy/5 disabled:opacity-60">
              {busy === "restaurar" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
              {selected.size ? `Restaurar ${selected.size}` : "Restaurar tudo"}
            </button>
            <button onClick={() => setConfirmEmpty(selected.size ? "selected" : "all")} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              <Trash2 className="h-4 w-4" /> {selected.size ? `Apagar ${selected.size} de vez` : "Esvaziar lixeira"}
            </button>
          </div>
        )}
      </div>
      {busy && busy !== "restaurar" && <p className="mt-2 text-sm text-slate-500">{busy}</p>}
      {message && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{message}</p>}

      {items.length > 0 && (
        <div className="mt-3 max-h-80 overflow-y-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="w-8 px-3 py-2"><input type="checkbox" aria-label="Selecionar todos" checked={selected.size === items.length} onChange={(e) => setSelected(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())} /></th>
                <th className="px-2 py-2 text-left">Documento</th>
                <th className="px-2 py-2 text-left">Cliente</th>
                <th className="px-2 py-2 text-left">Excluído</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id} className={selected.has(i.id) ? "bg-rose-50/60" : ""}>
                  <td className="px-3 py-1.5"><input type="checkbox" checked={selected.has(i.id)} onChange={() => setSelected((c) => { const n = new Set(c); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} aria-label={`Selecionar ${i.originalName}`} /></td>
                  <td className="max-w-[260px] px-2 py-1.5"><p className="truncate font-medium text-slate-800" title={i.originalName}>{i.originalName}</p><p className="text-xs text-slate-500">{DOCUMENT_TYPE_LABEL[i.type] || i.type} · {formatBytes(i.sizeBytes)}</p></td>
                  <td className="max-w-[180px] truncate px-2 py-1.5 text-slate-600">{i.clientName}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-xs text-slate-500">{new Date(i.deletedAt).toLocaleString("pt-BR")}<br />{i.deletedByName}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && data.total > items.length && <p className="px-3 py-2 text-xs text-slate-500">Mostrando os {items.length} mais recentes de {data.total}. “Restaurar tudo” e “Esvaziar lixeira” valem para todos.</p>}
        </div>
      )}

      {confirmEmpty && (
        <PasswordConfirm
          title={confirmEmpty === "all" ? `Esvaziar a lixeira (${data?.total} documentos)?` : `Apagar ${selected.size} documento(s) de vez?`}
          message="Os arquivos e os registros serão apagados definitivamente. Esta ação não pode ser desfeita."
          confirmLabel="Apagar de vez"
          onConfirm={purge}
          onClose={() => !busy && setConfirmEmpty(null)}
        />
      )}
    </section>
  );
}
