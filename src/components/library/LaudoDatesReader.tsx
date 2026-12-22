"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { LaudoLinkReview } from "./LaudoLinkReview";

/**
 * Lê no servidor a data e o vencimento dos laudos em PDF que estão sem data.
 * Começa sozinho quando há pendências (auto) e mostra o andamento.
 */
export function LaudoDatesReader({ clientId, pending, withoutValidity, auto = true }: { clientId?: string; pending: number; withoutValidity: number; auto?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<{ running: boolean; updated: number; linked: number; suggested: number; unreadable: number; processed: number; remaining: number; error?: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const started = useRef(false);

  const run = useCallback(
    async (retry = false) => {
      const acc = { running: true, updated: 0, linked: 0, suggested: 0, unreadable: 0, processed: 0, remaining: pending };
      setState({ ...acc });
      for (let i = 0; i < 60; i++) {
        const res = await fetch("/api/biblioteca/ler-datas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientId, retry: retry && i === 0 }) }).catch(() => null);
        const d = res?.ok ? await res.json().catch(() => null) : null;
        if (!d) {
          setState({ ...acc, running: false, error: "Não foi possível ler agora. Tente de novo." });
          return;
        }
        acc.updated += d.updated;
        acc.linked += d.linked;
        acc.suggested += d.suggested || 0;
        acc.unreadable += d.unreadable;
        acc.processed += d.processed;
        acc.remaining = d.remaining;
        setState({ ...acc });
        if (!d.remaining || !d.processed) break;
      }
      setState({ ...acc, running: false });
      setReloadKey((k) => k + 1);
      router.refresh();
    },
    [clientId, pending, router],
  );

  useEffect(() => {
    if (auto && pending > 0 && !started.current) {
      started.current = true;
      run();
    }
  }, [auto, pending, run]);

  const review = clientId ? <LaudoLinkReview clientId={clientId} reloadKey={reloadKey} /> : null;
  const again = (
    <button onClick={() => run(true)} className="inline-flex items-center gap-1 font-semibold text-blue-800 underline">
      <RefreshCw className="h-3 w-3" /> Analisar os PDFs de novo
    </button>
  );
  if (!state && pending === 0 && withoutValidity === 0) {
    return (
      <>
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">Vasos e vencimentos lidos dos PDFs. {again}</p>
        {review}
      </>
    );
  }

  return (
    <>
    <div className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
      {state?.running ? (
        <p className="flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analisando os PDFs (vaso, data e vencimento)… {state.processed} analisado(s), {state.linked} ligado(s) ao vaso, {state.updated} com vencimento
          {state.remaining ? ` · faltam ${state.remaining}` : ""}
        </p>
      ) : state ? (
        <p className="flex flex-wrap items-center gap-2">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          Análise concluída: {state.linked} documento(s) ligado(s) ao vaso pelo conteúdo do PDF, {state.updated} laudo(s) com data/vencimento gravados
          {state.unreadable ? ` · ${state.unreadable} sem texto (PDF escaneado: informe o vencimento pela biblioteca, em Editar)` : ""}.
          {state.error && <span className="text-rose-700">{state.error}</span>}
          {again}
        </p>
      ) : (
        <p className="flex flex-wrap items-center gap-2">
          {withoutValidity} laudo(s) sem vencimento aparecem como “Sem laudo” no portal.
          <button onClick={() => run(true)} className="inline-flex items-center gap-1 font-semibold text-blue-800 underline">
            <RefreshCw className="h-3 w-3" /> Analisar os PDFs de novo
          </button>
        </p>
      )}
    </div>
    {review}
    </>
  );
}
