/**
 * Cadastro automático de vasos a partir dos laudos importados na biblioteca.
 *
 * Para cada laudo/prontuário em PDF: lê o documento (leitura rápida e, se
 * houver IA configurada e a leitura rápida não bastar, leitura com IA), acha a
 * TAG e então
 * - cria o vaso, se a TAG ainda não existe no cliente; ou
 * - completa só os campos VAZIOS do vaso que já existe;
 * e liga o documento ao vaso com a data do laudo e a próxima inspeção.
 * Roda no navegador, depois que o arquivo foi enviado.
 */
import { pdfToText } from "@/lib/pdf-to-images";
import { parseLaudoText, type LaudoExtraction, type LaudoFieldKey } from "@/lib/laudo-extract";
import { extractIdentifiers, matchEquipment } from "@/lib/laudo-match";

export type AiInfo = { available: boolean; needsText: boolean };
export type AutoResult = { state: "ok" | "aviso"; message: string; document?: unknown; equipment?: { id: string; tag: string } };

export const compactTag = (tag: string) => tag.toUpperCase().replace(/[^A-Z0-9]/g, "");

const POSITIVE: LaudoFieldKey[] = [
  "designPressureBar", "mawpBar", "hydroTestPressureBar", "volumeLiters", "insideDiameterMm", "lengthMm", "totalLengthMm",
  "originalThicknessMm", "headNominalThicknessMm", "minThicknessMm",
];

/** Tira valores que a ficha recusaria (zero/negativo, ano fora de faixa...). */
function sanitize(fields: LaudoExtraction["fields"]) {
  const out: Record<string, unknown> = { ...fields };
  delete out.tag;
  for (const k of POSITIVE) if (typeof out[k] === "number" && !((out[k] as number) > 0)) delete out[k];
  const year = out.manufactureYear;
  if (typeof year === "number" && (year < 1900 || year > 2100)) delete out.manufactureYear;
  const group = out.riskGroup;
  if (typeof group === "number" && (group < 1 || group > 5)) delete out.riskGroup;
  for (const [k, v] of Object.entries(out)) if (typeof v === "string") out[k] = v.slice(0, 200);
  return out;
}

async function readWithAi(text: string, name: string, docId: string, ai: AiInfo): Promise<LaudoExtraction | null> {
  if (!ai.available) return null;
  if (ai.needsText && text.replace(/\s/g, "").length < 40) return null;
  const res = await fetch("/api/laudos/extrair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(ai.needsText ? { text, name } : { docId }),
  }).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json().catch(() => null)) as LaudoExtraction | null;
}

/** Lê o laudo: leitura rápida e, quando ela acha pouco (ou sem TAG), IA. */
export async function readLaudo(file: File, docId: string, ai: AiInfo): Promise<{ data: LaudoExtraction | null; usedAi: boolean; text: string }> {
  let text = "";
  try {
    text = (await pdfToText(await file.arrayBuffer())).text;
  } catch {
    text = "";
  }
  const quick = text.replace(/\s/g, "").length >= 40 ? parseLaudoText(text) : null;
  const quickCount = quick ? Object.keys(quick.fields).length : 0;
  if (quick?.fields.tag && quickCount >= 6) return { data: quick, usedAi: false, text };

  const smart = await readWithAi(text, file.name, docId, ai);
  if (smart && Object.keys(smart.fields || {}).length) {
    // IA por cima da leitura rápida (a IA costuma acertar mais).
    return {
      data: {
        fields: { ...(quick?.fields || {}), ...smart.fields },
        laudoDate: smart.laudoDate || quick?.laudoDate || null,
        nextInspectionDate: smart.nextInspectionDate || quick?.nextInspectionDate || null,
      },
      usedAi: true,
      text,
    };
  }
  return { data: quick, usedAi: false, text };
}

type Doc = { id: string; type: string; documentDate: string | null; validUntil?: string | null; equipment: { id: string; tag: string } | null };

export async function autoRegisterFromLaudo(params: {
  clientId: string;
  file: File;
  doc: Doc;
  ai: AiInfo;
  /** TAG compacta → vaso do cliente (atualizado aqui quando um vaso é criado). */
  tags: Map<string, { id: string; tag: string }>;
}): Promise<AutoResult> {
  const { clientId, file, doc, ai, tags } = params;
  const { data, usedAi, text } = await readLaudo(file, doc.id, ai);
  if (!data || !Object.keys(data.fields).length) {
    return { state: "aviso", message: ai.available ? "Não deu para ler os dados do laudo." : "Não deu para ler o laudo (PDF escaneado?). Cadastre o vaso pela biblioteca." };
  }
  const how = usedAi ? " (IA)" : "";
  const fields = sanitize(data.fields);
  const tagRaw = typeof data.fields.tag === "string" ? data.fields.tag.trim().toUpperCase() : "";
  let target = doc.equipment || (tagRaw ? tags.get(compactTag(tagRaw)) || null : null);
  if (!target && text) {
    // Analisa o conteúdo inteiro (todas as TAGs e séries do PDF) antes de criar um vaso novo.
    const m = matchEquipment(extractIdentifiers(text, file.name), Array.from(tags.values()), text);
    if (m.equipmentId && m.confident) target = { id: m.equipmentId, tag: m.tag! };
  }
  let message: string;

  if (target) {
    // Vaso já existe: completa só o que está vazio na ficha.
    const current = await fetch(`/api/equipamentos/${target.id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const eq = current?.equipamento || {};
    const patch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      if (eq[k] === null || eq[k] === undefined || eq[k] === "") patch[k] = v;
    }
    let filled = 0;
    if (Object.keys(patch).length) {
      const res = await fetch(`/api/equipamentos/${target.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      if (res.ok) filled = Object.keys(patch).length;
    }
    message = `Ligado ao vaso ${target.tag}${filled ? ` · ${filled} campo(s) completados` : ""}${how}`;
  } else if (tagRaw) {
    const create = (body: Record<string, unknown>) =>
      fetch("/api/equipamentos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, tag: tagRaw, type: "VASO_DE_PRESSAO", ...body }),
      });
    let res = await create({ ...fields, description: fields.description || "Vaso de pressão" });
    // Algum valor recusado: cadastra só a identificação e o usuário completa.
    if (res.status === 400) {
      res = await create({ description: fields.description || "Vaso de pressão", manufacturer: fields.manufacturer ?? null, serialNumber: fields.serialNumber ?? null });
    }
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return { state: "aviso", message: out.error || `Não foi possível cadastrar o vaso ${tagRaw}.` };
    target = { id: out.equipamento.id, tag: out.equipamento.tag };
    tags.set(compactTag(target.tag), target);
    message = `Vaso ${target.tag} cadastrado com ${Object.keys(fields).length} campo(s)${how}`;
  } else {
    return { state: "aviso", message: "O laudo não tem TAG legível. Use \"Cadastrar vaso\" na biblioteca." };
  }

  // Liga o documento ao vaso e grava as datas lidas (se o documento não tinha).
  const docPatch: Record<string, unknown> = {};
  if (!doc.equipment) docPatch.equipmentId = target.id;
  if (!doc.documentDate && data.laudoDate) docPatch.documentDate = data.laudoDate;
  if (doc.type === "LAUDO" && !doc.validUntil && data.nextInspectionDate) docPatch.validUntil = data.nextInspectionDate;
  let document: unknown;
  if (Object.keys(docPatch).length) {
    const res = await fetch(`/api/clientes/${clientId}/documents/${doc.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(docPatch) });
    if (res.ok) document = (await res.json().catch(() => ({}))).document;
  }
  return { state: "ok", message, document, equipment: target };
}
