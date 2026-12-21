"use client";

import { useEffect, useState } from "react";
import { CloudUpload, Loader2 } from "lucide-react";

type Status = { r2: boolean; problem?: string | null; blob: boolean; pending: { documents: number; photos: number; total: number } };

/** Botão para copiar os arquivos antigos do Vercel Blob para o Cloudflare R2. */
export function StorageMigration() {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [checks, setChecks] = useState<Array<{ step: string; ok: boolean; detail: string }> | null>(null);
  const [testing, setTesting] = useState(false);

  async function test() {
    setTesting(true);
    setChecks(null);
    try {
      const res = await fetch("/api/admin/storage?teste=1");
      const data = await res.json().catch(() => ({}));
      setChecks(data.checks || [{ step: "Teste", ok: false, detail: data.error || "falhou" }]);
    } finally {
      setTesting(false);
    }
  }

  const load = () => fetch("/api/admin/storage").then((r) => (r.ok ? r.json() : null)).then(setStatus).catch(() => setStatus(null));
  useEffect(() => { load(); }, []);

  async function run() {
    setBusy(true);
    setLog([]);
    try {
      // Vários lotes seguidos até acabar ou só sobrar o que falhou.
      for (let round = 0; round < 50; round++) {
        const res = await fetch("/api/admin/storage", { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) { setLog((l) => [...l, data.error || "Falha na cópia."]); break; }
        setLog((l) => [...l, `Lote ${round + 1}: ${data.copied} copiado(s), ${data.failed} com falha, faltam ${data.pending.total}.`, ...(data.failures || []).slice(0, 5)]);
        setStatus((s) => (s ? { ...s, pending: data.pending } : s));
        if (!data.copied || !data.pending.total) break;
      }
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold text-slate-800">Armazenamento de arquivos</h2>
      <p className="mt-1 text-sm text-slate-500">
        {status.r2 ? "Os arquivos novos vão para o Cloudflare R2." : "Cloudflare R2 ainda não configurado: os arquivos novos vão para o Vercel Blob."}
      </p>
      {status.problem && <p className="mt-2 rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">{status.problem}</p>}
      <p className="mt-2 text-sm text-slate-700">
        Arquivos antigos ainda no Vercel Blob: <b>{status.pending.total}</b> ({status.pending.documents} documento(s), {status.pending.photos} foto(s)).
      </p>
      {status.r2 && (
        <button type="button" onClick={test} disabled={testing} className="mt-3 mr-2 inline-flex items-center gap-2 rounded-md border border-navy/30 px-4 py-2 text-sm font-semibold text-navy disabled:opacity-60">
          {testing && <Loader2 className="h-4 w-4 animate-spin" />}
          {testing ? "Testando..." : "Testar conexão com o R2"}
        </button>
      )}
      {checks && (
        <ul className="mt-3 space-y-1 rounded-md bg-slate-50 p-3 text-sm">
          {checks.map((c) => (
            <li key={c.step} className={c.ok ? "text-emerald-700" : "text-rose-700"}>
              {c.ok ? "✔" : "✖"} <b>{c.step}:</b> {c.detail}
            </li>
          ))}
        </ul>
      )}
      {status.r2 && status.pending.total > 0 && (
        <button type="button" onClick={run} disabled={busy} className="mt-3 inline-flex items-center gap-2 rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudUpload className="h-4 w-4" />}
          {busy ? "Copiando..." : "Copiar arquivos antigos para o R2"}
        </button>
      )}
      {log.length > 0 && <ul className="mt-3 space-y-0.5 text-xs text-slate-600">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>}
    </div>
  );
}
