"use client";

import Link from "next/link";
import { useState } from "react";
import { ExternalLink, FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { PortalReleaseButton } from "@/components/library/PortalReleaseButton";

export type LaudoSummaryRow = {
  id: string;
  tag: string | null;
  equipmentId: string | null;
  name: string;
  url: string;
  date: string;
  validUntil: string | null;
  count: number;
  visible: boolean;
};

export type GeneratedReportRow = { id: string; reportNumber: string; tag: string; date: string };

const INITIAL = 8;
const DAY = 86_400_000;

function fmt(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

function validity(validUntil: string | null) {
  if (!validUntil) return { label: "Sem vencimento", cls: "bg-slate-100 text-slate-600" };
  const days = Math.ceil((new Date(validUntil).getTime() - Date.now()) / DAY);
  if (days < 0) return { label: `Vencido ${fmt(validUntil)}`, cls: "bg-rose-100 text-rose-700" };
  if (days <= 60) return { label: `Vence ${fmt(validUntil)}`, cls: "bg-amber-100 text-amber-800" };
  return { label: `Válido até ${fmt(validUntil)}`, cls: "bg-emerald-100 text-emerald-700" };
}

/** Resumo enxuto: um laudo (o mais recente) por equipamento; cada arquivo só abre quando clicado. */
export function ClientLaudosSummary({
  clientId,
  rows,
  totalLaudos,
  generated,
  hiddenOnPortal = 0,
}: {
  clientId: string;
  rows: LaudoSummaryRow[];
  totalLaudos: number;
  generated: GeneratedReportRow[];
  hiddenOnPortal?: number;
}) {
  const router = useRouter();
  const [showRelease] = useState(hiddenOnPortal > 0);
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? rows : rows.slice(0, INITIAL);
  const expired = rows.filter((r) => r.validUntil && new Date(r.validUntil).getTime() < Date.now()).length;
  const soon = rows.filter((r) => {
    if (!r.validUntil) return false;
    const d = (new Date(r.validUntil).getTime() - Date.now()) / DAY;
    return d >= 0 && d <= 60;
  }).length;

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold text-slate-800">Laudos</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {totalLaudos} laudo(s) enviado(s) · {rows.filter((r) => r.tag).length} equipamento(s) com laudo
            {generated.length ? ` · ${generated.length} gerado(s) no sistema` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-medium">
          {expired > 0 && <span className="rounded-full bg-rose-100 px-2.5 py-1 text-rose-700">{expired} vencido(s)</span>}
          {soon > 0 && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-800">{soon} vencendo em 60 dias</span>}
        </div>
      </div>

      {rows.some((r) => !r.validUntil) && (
        <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
          {rows.filter((r) => !r.validUntil).length} equipamento(s) com laudo sem vencimento aparecem como “Sem laudo” no portal. Abra a biblioteca abaixo e clique em
          <b> “Ler laudos: vasos e vencimentos”</b> para o app ler a data e a próxima inspeção dentro de cada PDF.
        </p>
      )}
      {showRelease && (
        <div className="mt-3">
          <PortalReleaseButton clientId={clientId} hidden={hiddenOnPortal} onDone={() => router.refresh()} />
        </div>
      )}
      {rows.length === 0 && generated.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Nenhum laudo para este cliente. Envie os laudos pela biblioteca (tipo “Laudo”).</p>
      ) : (
        <>
          {rows.length > 0 && (
            <ul className="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {visible.map((r) => {
                const v = validity(r.validUntil);
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <FileText className="h-4 w-4 shrink-0 text-rose-500" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-slate-800" title={r.name}>
                        {r.tag ? (
                          <Link href={`/equipamentos/${r.equipmentId}`} className="hover:text-navy hover:underline">{r.tag}</Link>
                        ) : (
                          r.name
                        )}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {r.tag ? `${r.name} · ` : "Sem equipamento · "}
                        {fmt(r.date)}
                        {r.count > 1 ? ` · ${r.count} laudos` : ""}
                      </p>
                    </div>
                    {!r.visible && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500" title="Não aparece no portal do cliente">Fora do portal</span>}
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", v.cls)}>{v.label}</span>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-navy hover:underline">
                      Abrir <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            {rows.length > INITIAL ? (
              <button onClick={() => setShowAll((s) => !s)} className="font-medium text-navy hover:underline">
                {showAll ? "Mostrar menos" : `Ver todos (${rows.length})`}
              </button>
            ) : <span />}
            <Link href={`/documentos?cliente=${clientId}`} className="font-medium text-navy hover:underline">Ver laudos na biblioteca →</Link>
          </div>

          {generated.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-slate-700">Gerados no sistema</h3>
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
                {generated.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-800">{g.reportNumber}</p>
                      <p className="text-xs text-slate-500">{g.tag} · {fmt(g.date)}</p>
                    </div>
                    <Link href={`/reports/${g.id}`} className="text-sm font-medium text-navy hover:underline">Abrir laudo</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
