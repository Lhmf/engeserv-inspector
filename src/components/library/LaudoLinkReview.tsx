"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Link2, Loader2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

type Analysis = {
  tags: string[];
  serials: string[];
  suggestion: { equipmentId: string; tag: string; reason: string } | null;
  newVessel?: { tag: string; serial: string | null } | null;
  mismatch?: boolean;
  unreadable?: boolean;
} | null;
type Doc = { id: string; type: string; originalName: string; url: string; analysis: Analysis; equipment: { id: string; tag: string } | null };
type Eq = { id: string; tag: string; serialNumber: string | null };

const TYPE: Record<string, string> = { LAUDO: "Laudo", ART: "ART", PRONTUARIO: "Prontuário" };
const NEW = "__novo__";

async function post(url: string, body: unknown) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
}

/** Conferência dos documentos que não deu para ligar sozinho ao vaso certo. */
export function LaudoLinkReview({ clientId, reloadKey }: { clientId: string; reloadKey: number }) {
  const router = useRouter();
  const [data, setData] = useState<{ docs: Doc[]; equipments: Eq[]; emptyVessels: { id: string; tag: string }[] } | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/biblioteca/vinculos?clientId=${clientId}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const d = await res.json();
    setData(d);
    setChoice(Object.fromEntries(d.docs.map((x: Doc) => [x.id, x.analysis?.suggestion?.equipmentId || (x.analysis?.newVessel ? NEW : "")])));
  }, [clientId]);
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const toLink = useMemo(() => (data?.docs || []).filter((d) => choice[d.id] && choice[d.id] !== NEW), [data, choice]);
  const toCreate = useMemo(() => (data?.docs || []).filter((d) => choice[d.id] === NEW && d.analysis?.newVessel), [data, choice]);
  const newTags = useMemo(() => Array.from(new Set(toCreate.map((d) => d.analysis!.newVessel!.tag))), [toCreate]);
  if (!data || (!data.docs.length && !data.emptyVessels.length)) return null;

  async function apply(ids: string[], key: string) {
    setBusy(key);
    const create = ids.filter((id) => choice[id] === NEW);
    if (create.length) await post("/api/biblioteca/vinculos", { action: "criar", ids: create });
    const groups = new Map<string, string[]>();
    for (const id of ids) {
      const eq = choice[id];
      if (!eq || eq === NEW) continue;
      groups.set(eq, [...(groups.get(eq) || []), id]);
    }
    for (const [equipmentId, list] of Array.from(groups.entries())) await post("/api/biblioteca/mover", { ids: list, equipmentId });
    setBusy("");
    await load();
    router.refresh();
  }

  async function act(action: string, ids: string[], key: string, extra: Record<string, unknown> = {}) {
    setBusy(key);
    await post("/api/biblioteca/vinculos", { action, ids, ...extra });
    setBusy("");
    await load();
    router.refresh();
  }

  const mismatches = data.docs.filter((d) => d.analysis?.mismatch).length;
  const unlinked = data.docs.length - mismatches;

  return (
    <div className="mt-3 space-y-2">
      {data.docs.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-950">
          <div className="flex flex-wrap items-center gap-2 px-3 py-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <p className="flex-1">
              {unlinked > 0 && <><b>{unlinked}</b> documento(s) sem vaso</>}
              {unlinked > 0 && mismatches > 0 && " · "}
              {mismatches > 0 && <><b>{mismatches}</b> ligado(s) a um vaso que não aparece no PDF</>}. O app leu o conteúdo de cada PDF e sugere o vaso certo.
            </p>
            {(toLink.length > 0 || toCreate.length > 0) && (
              <button onClick={() => apply([...toLink, ...toCreate].map((d) => d.id), "all")} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
                {busy === "all" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                Aplicar sugestões ({toLink.length} vincular{newTags.length ? ` · ${newTags.length} vaso(s) novo(s)` : ""})
              </button>
            )}
            <button onClick={() => setOpen((v) => !v)} className="text-xs font-semibold underline">{open ? "Fechar" : "Conferir um a um"}</button>
          </div>
          {open && (
            <ul className="max-h-[480px] divide-y divide-amber-100 overflow-y-auto border-t border-amber-200 bg-white">
              {data.docs.map((d) => {
                const a = d.analysis;
                const found = [...(a?.tags || []).map((t) => `TAG ${t}`), ...(a?.serials || []).map((s) => `série ${s}`)].slice(0, 5).join(" · ");
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <a href={d.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate font-medium text-slate-800 hover:underline">
                        <span className="truncate">{d.originalName}</span> <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                      <p className="text-xs text-slate-500">
                        {TYPE[d.type] || d.type}
                        {a?.mismatch && d.equipment ? ` · hoje ligado a ${d.equipment.tag}` : ""}
                        {a?.unreadable ? " · PDF sem texto (escaneado ou foto)" : found ? ` · no PDF: ${found}` : a ? " · nenhuma TAG/série no PDF" : " · ainda não analisado"}
                        {a?.suggestion ? ` · sugestão: ${a.suggestion.tag} (${a.suggestion.reason})` : ""}
                        {a?.newVessel ? ` · sugestão: criar vaso ${a.newVessel.tag}${a.newVessel.serial ? ` (série ${a.newVessel.serial})` : ""}` : ""}
                      </p>
                    </div>
                    <select value={choice[d.id] || ""} onChange={(e) => setChoice((c) => ({ ...c, [d.id]: e.target.value }))} className="max-w-[220px] rounded-lg border border-slate-300 px-2 py-1 text-xs" aria-label={`Vaso de ${d.originalName}`}>
                      <option value="">Escolha o vaso…</option>
                      {a?.newVessel && <option value={NEW}>Criar vaso {a.newVessel.tag}</option>}
                      {data.equipments.map((e) => (
                        <option key={e.id} value={e.id}>{e.tag}{e.serialNumber ? ` (série ${e.serialNumber})` : ""}</option>
                      ))}
                    </select>
                    <button onClick={() => apply([d.id], d.id)} disabled={!choice[d.id] || !!busy} className="rounded-lg bg-navy px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-40">
                      {busy === d.id ? "…" : choice[d.id] === NEW ? "Criar e vincular" : "Vincular"}
                    </button>
                    {a?.mismatch && (
                      <button onClick={() => act("manter", [d.id], d.id)} disabled={!!busy} className="text-xs font-medium text-slate-600 underline">Manter em {d.equipment?.tag}</button>
                    )}
                    {d.type === "LAUDO" && (a?.unreadable || !found) && (
                      <button onClick={() => act("foto", [d.id], d.id)} disabled={!!busy} className="text-xs font-medium text-slate-600 underline">Não é laudo (foto/QR)</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {data.emptyVessels.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <p className="flex-1">
            <b>{data.emptyVessels.length}</b> vaso(s) sem nenhum documento nem inspeção, provavelmente criados por uma leitura cortada da TAG:{" "}
            <span className="text-slate-500">{data.emptyVessels.slice(0, 15).map((e) => e.tag).join(", ")}{data.emptyVessels.length > 15 ? "…" : ""}</span>
          </p>
          <button
            onClick={() => {
              if (window.confirm(`Desativar ${data.emptyVessels.length} vaso(s) vazio(s)? Eles saem das listas e do portal (o histórico fica guardado).`)) {
                act("limpar-vasos", [], "empty", { clientId, equipmentIds: data.emptyVessels.map((e) => e.id) });
              }
            }}
            disabled={!!busy}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-100"
          >
            {busy === "empty" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Desativar vasos vazios
          </button>
        </div>
      )}
    </div>
  );
}
