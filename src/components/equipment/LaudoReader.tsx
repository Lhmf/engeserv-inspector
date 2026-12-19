"use client";

/**
 * "Preencher a partir de um laudo": lê um laudo/prontuário antigo (da
 * biblioteca do cliente ou enviado agora) e sugere os dados da ficha do vaso.
 * Duas leituras: rápida (texto do PDF, no navegador) e com IA (servidor).
 * O usuário escolhe o que aplicar; nada é salvo até ele salvar a ficha.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FileSearch, Loader2, Sparkles, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { isImageName, isPdfName } from "@/lib/document-library";
import { LAUDO_FIELD_KEYS, LAUDO_FIELD_LABELS, parseLaudoText, type LaudoExtraction, type LaudoFieldKey } from "@/lib/laudo-extract";
import { pdfToText } from "@/lib/pdf-to-images";

type SourceDoc = {
  id: string;
  type: string;
  originalName: string;
  url: string;
  mimeType: string;
  documentDate: string | null;
  validUntil?: string | null;
  equipment: { id: string; tag: string } | null;
};

export type LaudoSource = {
  docId: string | null;
  laudoDate: string | null;
  nextInspectionDate: string | null;
  /** O documento ainda não está ligado a um vaso (ligar ao salvar a ficha). */
  linkEquipment: boolean;
  /** O documento não tem data/vencimento: gravar os lidos no laudo. */
  fillDate: boolean;
  fillValidUntil: boolean;
};

const UPLOAD = "__upload__";

export function LaudoReader({
  clientId,
  equipmentId,
  initialDocId,
  values,
  toFormValue,
  onApply,
  onSource,
}: {
  clientId: string;
  equipmentId?: string;
  initialDocId?: string;
  values: Record<string, string>;
  toFormValue: (key: string, value: unknown) => string;
  onApply: (patch: Record<string, string>) => void;
  onSource: (source: LaudoSource | null) => void;
}) {
  const [open, setOpen] = useState(Boolean(initialDocId));
  const [docs, setDocs] = useState<SourceDoc[]>([]);
  const [selected, setSelected] = useState(initialDocId || "");
  const [file, setFile] = useState<File | null>(null);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [aiNeedsText, setAiNeedsText] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"rapida" | "ia" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ mode: "rapida" | "ia"; data: LaudoExtraction } | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [applied, setApplied] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/laudos/extrair")
      .then((r) => (r.ok ? r.json() : { ai: false }))
      .then((d) => {
        setAiAvailable(Boolean(d.ai));
        setAiNeedsText(Boolean(d.needsText));
      })
      .catch(() => setAiAvailable(false));
  }, []);

  useEffect(() => {
    if (!clientId) {
      setDocs([]);
      return;
    }
    fetch(`/api/clientes/${clientId}/documents`)
      .then((r) => (r.ok ? r.json() : { documents: [] }))
      .then((d) => {
        const list: SourceDoc[] = (d.documents || []).filter(
          (doc: SourceDoc) => ["LAUDO", "PRONTUARIO", "INSPECAO"].includes(doc.type) && (isPdfName(doc.originalName) || isImageName(doc.originalName)),
        );
        // Primeiro os do próprio vaso, depois os sem vaso, depois os demais.
        const rank = (doc: SourceDoc) => (equipmentId && doc.equipment?.id === equipmentId ? 0 : !doc.equipment ? 1 : 2);
        list.sort((a, b) => rank(a) - rank(b) || (b.documentDate || "").localeCompare(a.documentDate || ""));
        setDocs(list);
        setSelected((cur) => cur || (list[0] && rank(list[0]) === 0 ? list[0].id : ""));
      })
      .catch(() => setDocs([]));
  }, [clientId, equipmentId]);

  const doc = docs.find((d) => d.id === selected) || null;
  const sourceName = selected === UPLOAD ? file?.name || "" : doc?.originalName || "";
  const canRead = selected === UPLOAD ? Boolean(file) : Boolean(doc);
  const quickPossible = selected === UPLOAD ? Boolean(file && isPdfName(file.name)) : Boolean(doc && isPdfName(doc.originalName));

  function showResult(mode: "rapida" | "ia", data: LaudoExtraction) {
    setResult({ mode, data });
    const next: Record<string, boolean> = {};
    for (const key of LAUDO_FIELD_KEYS) {
      const v = data.fields[key];
      if (v === undefined) continue;
      const current = (values[key] || "").trim();
      next[key] = !current; // campos vazios já vêm marcados; os preenchidos, não
    }
    setChecked(next);
    setApplied(0);
    const d = selected === UPLOAD ? null : doc;
    onSource({
      docId: d?.id || null,
      laudoDate: data.laudoDate || null,
      nextInspectionDate: data.nextInspectionDate || null,
      linkEquipment: Boolean(d && !d.equipment),
      fillDate: Boolean(d && !d.documentDate && data.laudoDate),
      fillValidUntil: Boolean(d && d.type === "LAUDO" && !d.validUntil && data.nextInspectionDate),
    });
  }

  /** Texto do PDF escolhido (lido no navegador). */
  async function readText() {
    const buffer = selected === UPLOAD ? await file!.arrayBuffer() : await fetch(doc!.url).then((r) => {
      if (!r.ok) throw new Error("Não foi possível abrir o arquivo.");
      return r.arrayBuffer();
    });
    const { text } = await pdfToText(buffer);
    return text;
  }

  async function quickRead() {
    setBusy("rapida");
    setError("");
    setNotice("");
    try {
      const text = await readText();
      if (text.replace(/\s/g, "").length < 40) {
        throw new Error(aiNeedsText ? "Este PDF não tem texto (provavelmente é escaneado). Não dá para ler automaticamente: preencha a ficha à mão." : "Este PDF não tem texto (provavelmente é escaneado). Use a leitura com IA.");
      }
      const data = parseLaudoText(text);
      if (!Object.keys(data.fields).length) throw new Error("A leitura rápida não reconheceu nenhum campo neste documento. Tente a leitura com IA.");
      showResult("rapida", data);
    } catch (e) {
      setError((e as Error).message || "Falha na leitura.");
    } finally {
      setBusy(null);
    }
  }

  async function aiRead() {
    setBusy("ia");
    setError("");
    setNotice("");
    try {
      let res: Response;
      if (aiNeedsText) {
        // IA configurada recebe só o texto: o navegador extrai e envia.
        const text = await readText();
        if (text.replace(/\s/g, "").length < 40) throw new Error("Este PDF não tem texto (provavelmente é escaneado). A IA configurada só lê PDF com texto.");
        res = await fetch("/api/laudos/extrair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, name: sourceName }) });
      } else if (selected === UPLOAD) {
        const form = new FormData();
        form.append("file", file!);
        res = await fetch("/api/laudos/extrair", { method: "POST", body: form });
      } else {
        res = await fetch("/api/laudos/extrair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docId: selected }) });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha na leitura com IA.");
      if (!Object.keys(data.fields || {}).length) throw new Error("A IA não encontrou dados do vaso neste documento.");
      if (data.truncated) setNotice("O documento é muito longo: a IA leu só a primeira parte do texto. Confira os campos que faltarem.");
      showResult("ia", data as LaudoExtraction);
    } catch (e) {
      setError((e as Error).message || "Falha na leitura com IA.");
    } finally {
      setBusy(null);
    }
  }

  const rows = useMemo(() => {
    if (!result) return [];
    return LAUDO_FIELD_KEYS.filter((k) => result.data.fields[k] !== undefined).map((key) => {
      const found = toFormValue(key, result.data.fields[key]);
      const current = (values[key] || "").trim();
      return { key, found, current, same: current.toLowerCase() === found.trim().toLowerCase() };
    });
  }, [result, values, toFormValue]);

  function apply() {
    const patch: Record<string, string> = {};
    for (const r of rows) if (checked[r.key] && !r.same) patch[r.key] = r.found;
    onApply(patch);
    setApplied(Object.keys(patch).length);
  }

  const toApply = rows.filter((r) => checked[r.key] && !r.same).length;

  return (
    <section className="rounded-xl border border-blue-200 bg-blue-50/40 shadow-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-3 p-4 text-left" aria-expanded={open}>
        <span>
          <span className="flex items-center gap-2 text-base font-semibold text-slate-800">
            <FileSearch className="h-5 w-5 text-navy" /> Preencher a partir de um laudo ou prontuário
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">O app lê o PDF e sugere os dados da ficha. Você confere antes de aplicar.</span>
        </span>
        <ChevronDown className={cn("h-5 w-5 shrink-0 text-slate-500 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="space-y-4 border-t border-blue-100 p-4">
          {!clientId ? (
            <p className="text-sm text-slate-600">Escolha o cliente primeiro para ver os laudos da biblioteca dele, ou envie um arquivo do computador.</p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <label className="flex-1 text-sm font-medium text-slate-700">
              Documento
              <select
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value);
                  setResult(null);
                  setError("");
                  if (e.target.value === UPLOAD) fileRef.current?.click();
                }}
                className="mt-1 w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">— Escolha um laudo da biblioteca —</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {[d.equipment?.tag || "sem vaso", d.originalName, d.documentDate ? new Date(d.documentDate).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : null].filter(Boolean).join(" · ")}
                  </option>
                ))}
                <option value={UPLOAD}>{file ? `Arquivo do computador: ${file.name}` : "Enviar um arquivo do computador..."}</option>
              </select>
            </label>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFile(f);
                if (f) setSelected(UPLOAD);
                e.target.value = "";
              }}
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={quickRead}
                disabled={!canRead || !quickPossible || busy !== null}
                title={quickPossible ? "Lê o texto do PDF e procura os campos. Grátis e instantânea; não funciona em PDF escaneado." : "A leitura rápida só funciona em PDF com texto."}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {busy === "rapida" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />} Leitura rápida
              </button>
              <button
                type="button"
                onClick={aiRead}
                disabled={!canRead || busy !== null || aiAvailable === false || (aiNeedsText && !quickPossible)}
                title={aiAvailable === false ? "Leitura com IA ainda não configurada no servidor." : aiNeedsText ? "A IA lê o texto do PDF (não lê PDF escaneado nem imagem). Leva alguns segundos." : "A IA lê o documento inteiro, inclusive PDF escaneado. Leva de 20 s a 1 min."}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
              >
                {busy === "ia" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Leitura com IA
              </button>
            </div>
          </div>
          {busy === "ia" && <p className="text-sm text-slate-600">Lendo {sourceName} com IA... isso pode levar até 1 minuto.</p>}
          {aiAvailable === false && <p className="text-xs text-slate-500">Leitura com IA indisponível: falta configurar a chave da IA no servidor.</p>}
          {notice && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{notice}</p>}
          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">{error}</p>}

          {result && (
            <div className="rounded-lg border border-slate-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-sm">
                <span className="font-medium text-slate-700">
                  {rows.length} campo(s) encontrados pela {result.mode === "ia" ? "leitura com IA" : "leitura rápida"}
                  {result.data.laudoDate || result.data.nextInspectionDate ? (
                    <span className="ml-2 font-normal text-slate-500">
                      {result.data.laudoDate && `laudo de ${result.data.laudoDate.split("-").reverse().join("/")}`}
                      {result.data.nextInspectionDate && ` · próxima inspeção ${result.data.nextInspectionDate.split("-").reverse().join("/")}`}
                    </span>
                  ) : null}
                </span>
                <span className="text-xs text-slate-500">Marcados = vão para a ficha. Confira os valores.</span>
              </div>
              <div className="max-h-[420px] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="w-10 px-3 py-2" />
                      <th className="px-3 py-2 text-left">Campo</th>
                      <th className="px-3 py-2 text-left">Lido no documento</th>
                      <th className="px-3 py-2 text-left">Na ficha hoje</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.key} className={cn(r.same && "text-slate-400")}>
                        <td className="px-3 py-2">
                          <input
                            type="checkbox"
                            aria-label={`Aplicar ${LAUDO_FIELD_LABELS[r.key as LaudoFieldKey]}`}
                            checked={!r.same && Boolean(checked[r.key])}
                            disabled={r.same}
                            onChange={(e) => setChecked((c) => ({ ...c, [r.key]: e.target.checked }))}
                          />
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-700">{LAUDO_FIELD_LABELS[r.key as LaudoFieldKey]}</td>
                        <td className="px-3 py-2">{r.found}</td>
                        <td className="px-3 py-2 text-slate-500">{r.same ? "igual" : r.current || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 px-3 py-2">
                {applied > 0 && <span className="text-sm text-emerald-700">{applied} campo(s) aplicados. Confira e salve a ficha.</span>}
                <button type="button" onClick={apply} disabled={!toApply} className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">
                  Aplicar {toApply} campo(s) na ficha
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
