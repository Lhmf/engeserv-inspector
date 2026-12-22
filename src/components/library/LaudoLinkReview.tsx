"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Link2, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

type Analysis = { tags: string[]; serials: string[]; suggestion: { equipmentId: string; tag: string; reason: string } | null; mismatch?: boolean; unreadable?: boolean } | null;
type Doc = { id: string; type: string; originalName: string; url: string; analysis: Analysis; equipment: { id: string; tag: string } | null };
type Eq = { id: string; tag: string; serialNumber: string | null };

const TYPE: Record<string, string> = { LAUDO: "Laudo", ART: "ART", PRONTUARIO: "Prontuário" };

/** Conferência dos documentos que não deu para ligar sozinho ao vaso (ou que o PDF indica outro vaso). */
export function LaudoLinkReview({ clientId, reloadKey }: { clientId: string; reloadKey: number }) {
  const router = useRouter();
  const [data, setData] = useState<{ docs: Doc[]; equipments: Eq[] } | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/biblioteca/vinculos?clientId=${clientId}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const d = await res.json();
    setData(d);
    setChoice(Object.fromEntries(d.docs.map((x: Doc) => [x.id, x.analysis?.suggestion?.equipmentId || ""])));
  }, [clientId]);
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const withSuggestion = useMemo(() => (data?.docs || []).filter((d) => choice[d.id]), [data, choice]);
  if (!data || !data.docs.length) return null;

  async function link(ids: string[]) {
    setBusy(ids.length > 1 ? "all" : ids[0]);
    // Agrupa por vaso escolhido.
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const eq = choice[id];
      if (!eq) continue;
      groups.set(eq, [...(groups.get(eq) || []), id]);
    }
    for (const [equipmentId, list] of Array.from(groups.entries())) {
      await fetch("/api/biblioteca/mover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: list, equipmentId }) }).catch(() => null);
    }
    setBusy("");
    await load();
    router.refresh();
  }

  async function keep(id: string) {
    setBusy(id);
    await fetch("/api/biblioteca/vinculos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [id] }) }).catch(() => null);
    setBusy("");
    await load();
  }

  const mismatches = data.docs.filter((d) => d.analysis?.mismatch).length;
  const unlinked = data.docs.length - mismatches;

  return (
    <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-950">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <AlertTriangle className="h-4 w-4 text-amber-600" />
        <p className="flex-1">
          {unlinked > 0 && <><b>{unlinked}</b> documento(s) sem vaso</>}
          {unlinked > 0 && mismatches > 0 && " · "}
          {mismatches > 0 && <><b>{mismatches}</b> ligado(s) a um vaso diferente do que o PDF indica</>}
          . O app analisou o conteúdo de cada PDF e sugere o vaso.
        </p>
        {withSuggestion.length > 0 && (
          <button onClick={() => link(withSuggestion.map((d) => d.id))} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
            {busy === "all" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />} Vincular os {withSuggestion.length} sugeridos
          </button>
        )}
        <button onClick={() => setOpen((v) => !v)} className="text-xs font-semibold underline">{open ? "Fechar" : "Conferir um a um"}</button>
      </div>
      {open && (
        <ul className="max-h-[420px] divide-y divide-amber-100 overflow-y-auto border-t border-amber-200 bg-white">
          {data.docs.map((d) => {
            const a = d.analysis;
            const found = [...(a?.tags || []).map((t) => `TAG ${t}`), ...(a?.serials || []).map((s) => `série ${s}`)].slice(0, 6).join(" · ");
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <a href={d.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate font-medium text-slate-800 hover:underline">
                    <span className="truncate">{d.originalName}</span> <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  <p className="text-xs text-slate-500">
                    {TYPE[d.type] || d.type}
                    {a?.mismatch && d.equipment ? ` · ligado a ${d.equipment.tag}` : ""}
                    {a?.unreadable ? " · PDF sem texto (escaneado): escolha o vaso" : found ? ` · no PDF: ${found}` : a ? " · nenhuma TAG/série no PDF" : " · ainda não analisado"}
                    {a?.suggestion ? ` · sugestão: ${a.suggestion.tag} (${a.suggestion.reason})` : ""}
                  </p>
                </div>
                <select value={choice[d.id] || ""} onChange={(e) => setChoice((c) => ({ ...c, [d.id]: e.target.value }))} className="max-w-[200px] rounded-lg border border-slate-300 px-2 py-1 text-xs" aria-label={`Vaso de ${d.originalName}`}>
                  <option value="">Escolha o vaso…</option>
                  {data.equipments.map((e) => (
                    <option key={e.id} value={e.id}>{e.tag}{e.serialNumber ? ` (série ${e.serialNumber})` : ""}</option>
                  ))}
                </select>
                <button onClick={() => link([d.id])} disabled={!choice[d.id] || !!busy} className="rounded-lg bg-navy px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40">
                  {busy === d.id ? "…" : "Vincular"}
                </button>
                {a?.mismatch && (
                  <button onClick={() => keep(d.id)} disabled={!!busy} className="text-xs font-medium text-slate-600 underline">Manter em {d.equipment?.tag}</button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
