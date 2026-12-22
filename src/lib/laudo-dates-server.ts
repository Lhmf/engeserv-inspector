/**
 * Análise no SERVIDOR dos PDFs de vaso (laudo, ART, prontuário) da biblioteca:
 * - lê o conteúdo (não só o título) e descobre o vaso pelas TAGs e nº de série
 *   que aparecem no documento → liga sozinho quando a correspondência é clara;
 *   senão guarda a sugestão para a EngeServ confirmar;
 * - nos laudos, grava a data do laudo e o vencimento (próxima inspeção).
 * Cada documento é analisado uma vez (datesCheckedAt).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseLaudoDates } from "@/lib/laudo-extract";
import { compact, extractIdentifiers, matchEquipment, type MatchEquipment } from "@/lib/laudo-match";
import { r2KeyFromUrl, r2PresignDownload } from "@/lib/r2";

const MAX_BYTES = 30 * 1024 * 1024;

export type DocAnalysis = {
  tags: string[];
  serials: string[];
  suggestion: { equipmentId: string; tag: string; reason: string; score: number } | null;
  /** O documento está ligado a um vaso, mas o PDF indica outro. */
  mismatch?: boolean;
  unreadable?: boolean;
  dismissed?: boolean;
  at: string;
};

const PDF = [{ mimeType: "application/pdf" }, { originalName: { endsWith: ".pdf", mode: "insensitive" as const } }];

/** PDFs de vaso ainda não analisados pelo servidor. */
export function undatedLaudosWhere(clientId?: string): Prisma.ClientDocumentWhereInput {
  return {
    ...(clientId ? { clientId } : {}),
    datesCheckedAt: null,
    OR: PDF,
    AND: [
      {
        OR: [
          { type: { in: ["LAUDO", "ART", "PRONTUARIO"] } },
          // Laudo importado como "Outro": vira laudo se o texto for de laudo e tiver vencimento.
          { type: "OUTRO", documentDate: null },
        ],
      },
    ],
  };
}

async function download(url: string, name: string): Promise<Uint8Array | null> {
  const key = r2KeyFromUrl(url);
  const target = key ? await r2PresignDownload(key, name).catch(() => url) : url;
  const res = await fetch(target, { cache: "no-store" }).catch(() => null);
  if (!res?.ok) return null;
  if (Number(res.headers.get("content-length") || 0) > MAX_BYTES) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength > MAX_BYTES ? null : buf;
}

async function pdfText(data: Uint8Array): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data });
  try {
    // Identificação e datas ficam nas primeiras páginas; a tabela de prazos às vezes mais adiante.
    const r = await parser.getText({ first: 14 });
    return r.text || "";
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

export type DatesRunResult = { processed: number; updated: number; linked: number; suggested: number; unreadable: number; remaining: number };

export async function readUndatedLaudos(opts: { clientId?: string; budgetMs?: number; max?: number } = {}): Promise<DatesRunResult> {
  const started = Date.now();
  const budget = opts.budgetMs ?? 45_000;
  const where = undatedLaudosWhere(opts.clientId);
  const docs = await prisma.clientDocument.findMany({
    where,
    orderBy: { createdAt: "asc" },
    take: opts.max ?? 200,
    select: { id: true, clientId: true, type: true, url: true, originalName: true, equipmentId: true, documentDate: true, validUntil: true },
  });
  const eqByClient = new Map<string, MatchEquipment[]>();
  const out: DatesRunResult = { processed: 0, updated: 0, linked: 0, suggested: 0, unreadable: 0, remaining: 0 };

  for (const d of docs) {
    if (Date.now() - started > budget) break;
    const data: Prisma.ClientDocumentUpdateInput = { datesCheckedAt: new Date() };
    try {
      const file = await download(d.url, d.originalName);
      const text = file ? await pdfText(file) : "";
      if (text.replace(/\s/g, "").length < 40) {
        out.unreadable++;
        console.log("[LAUDO_ANALISE_DOC]", JSON.stringify({ doc: d.originalName.slice(0, 80), type: d.type, baixou: !!file, bytes: file?.byteLength ?? 0, chars: text.length, semTexto: true }));
        if (!d.equipmentId) data.analysis = { tags: [], serials: [], suggestion: null, unreadable: true, at: new Date().toISOString() } satisfies DocAnalysis;
      } else {
        // 1) Datas (laudos).
        const dates = parseLaudoDates(text);
        const isLaudo = d.type === "LAUDO" || (d.type === "OUTRO" && /LA[UÚ]DO\s+T[EÉ]CNICO|LAUDO\s+DE\s+INSPE/i.test(text.slice(0, 6000)));
        const becomesLaudo = d.type === "OUTRO" && isLaudo && !!dates.nextInspectionDate;
        if (becomesLaudo) data.type = "LAUDO";
        if (d.type === "LAUDO" || becomesLaudo) {
          if (!d.documentDate && dates.laudoDate) data.documentDate = new Date(`${dates.laudoDate}T12:00:00Z`);
          if (!d.validUntil && dates.nextInspectionDate) data.validUntil = new Date(`${dates.nextInspectionDate}T12:00:00Z`);
        }
        if (data.documentDate || data.validUntil) out.updated++;

        // 2) A que vaso o documento se refere (pelo conteúdo).
        if (!eqByClient.has(d.clientId)) {
          eqByClient.set(d.clientId, await prisma.equipment.findMany({ where: { clientId: d.clientId, active: true }, select: { id: true, tag: true, serialNumber: true } }));
        }
        const eqs = eqByClient.get(d.clientId)!;
        const ids = extractIdentifiers(text, d.originalName);
        const match = matchEquipment(ids, eqs, text);
        console.log(
          "[LAUDO_ANALISE_DOC]",
          JSON.stringify({
            doc: d.originalName.slice(0, 80), type: d.type, ligadoA: eqs.find((e) => e.id === d.equipmentId)?.tag || null, chars: text.length,
            tags: ids.tags.slice(0, 6), series: ids.serials.slice(0, 4), datas: dates,
            vaso: match.tag, pontos: match.score, certeza: match.confident, motivo: match.reason,
          }),
        );
        const suggestion = match.equipmentId ? { equipmentId: match.equipmentId, tag: match.tag!, reason: match.reason, score: match.score } : null;
        if (!d.equipmentId) {
          if (match.equipmentId && match.confident) {
            data.equipment = { connect: { id: match.equipmentId } };
            data.analysis = { tags: ids.tags, serials: ids.serials, suggestion, at: new Date().toISOString() } satisfies DocAnalysis;
            out.linked++;
          } else {
            data.analysis = { tags: ids.tags, serials: ids.serials, suggestion, at: new Date().toISOString() } satisfies DocAnalysis;
            if (suggestion) out.suggested++;
          }
        } else {
          // Já ligado: só avisa se o PDF aponta claramente para OUTRO vaso
          // e não menciona o vaso atual (não troca sozinho).
          const current = eqs.find((e) => e.id === d.equipmentId);
          const currentMentioned = current ? matchEquipment(ids, [current], text).score >= 50 : false;
          const mismatch = !!(match.equipmentId && match.confident && match.equipmentId !== d.equipmentId && !currentMentioned);
          data.analysis = { tags: ids.tags, serials: ids.serials, suggestion: mismatch ? suggestion : null, mismatch, at: new Date().toISOString() } satisfies DocAnalysis;
          if (mismatch) out.suggested++;
        }
      }
    } catch (e) {
      out.unreadable++;
      console.warn("[LAUDO_ANALISE] falha", d.id, (e as Error).message);
    }
    await prisma.clientDocument.update({ where: { id: d.id }, data });
    out.processed++;
  }
  out.remaining = await prisma.clientDocument.count({ where });
  console.log("[LAUDO_ANALISE]", opts.clientId || "todos", out);
  return out;
}

/** Documentos que pedem conferência: sem vaso, ou ligados a um vaso diferente do que o PDF indica. */
export async function documentsToReview(clientId: string) {
  const docs = await prisma.clientDocument.findMany({
    where: {
      clientId,
      type: { in: ["LAUDO", "ART", "PRONTUARIO"] },
      OR: [{ equipmentId: null }, { analysis: { path: ["mismatch"], equals: true } }],
    },
    orderBy: { originalName: "asc" },
    take: 300,
    select: { id: true, type: true, originalName: true, url: true, analysis: true, equipment: { select: { id: true, tag: true } } },
  });
  return docs
    .map((d) => ({ ...d, analysis: (d.analysis as DocAnalysis | null) || null }))
    .filter((d) => !d.analysis?.dismissed);
}

export { compact };

/** Resumo (no log) de como estão os documentos e vasos de um cliente. */
export async function logClientDiagnostic(clientId: string) {
  const [docs, eqs] = await Promise.all([
    prisma.clientDocument.findMany({
      where: { clientId, NOT: { originalName: { startsWith: "__" } } },
      select: { type: true, equipmentId: true, documentDate: true, validUntil: true, mimeType: true, originalName: true, visibleToClient: true },
    }),
    prisma.equipment.findMany({ where: { clientId, active: true }, select: { id: true, tag: true, serialNumber: true } }),
  ]);
  const byType: Record<string, { total: number; semVaso: number; comVencimento: number; pdf: number; noPortal: number }> = {};
  for (const d of docs) {
    const t = (byType[d.type] ||= { total: 0, semVaso: 0, comVencimento: 0, pdf: 0, noPortal: 0 });
    t.total++;
    if (!d.equipmentId) t.semVaso++;
    if (d.validUntil) t.comVencimento++;
    if (d.mimeType === "application/pdf" || /\.pdf$/i.test(d.originalName)) t.pdf++;
    if (d.visibleToClient) t.noPortal++;
  }
  const laudoEq = new Set(docs.filter((d) => d.type === "LAUDO" && d.equipmentId).map((d) => d.equipmentId));
  console.log("[LAUDO_DIAG]", JSON.stringify({ clientId, vasos: eqs.length, vasosComLaudo: laudoEq.size, vasosComSerie: eqs.filter((e) => e.serialNumber).length, porTipo: byType }));
  console.log("[LAUDO_DIAG_VASOS]", JSON.stringify(eqs.map((e) => (e.serialNumber ? `${e.tag} (série ${e.serialNumber})` : e.tag))));
  console.log("[LAUDO_DIAG_ARQUIVOS]", JSON.stringify(docs.filter((d) => !d.equipmentId).slice(0, 60).map((d) => `${d.type}: ${d.originalName}`)));
}
