/**
 * Leitura no SERVIDOR da data do laudo e do vencimento (próxima inspeção)
 * dos PDFs da biblioteca que ainda estão sem data — sem precisar abrir o
 * navegador. Também liga o laudo ao vaso quando a TAG lida bate com um vaso
 * do cliente. Cada documento é tentado uma vez (datesCheckedAt).
 */
import { prisma } from "@/lib/prisma";
import { parseLaudoDates, parseLaudoText } from "@/lib/laudo-extract";
import { r2KeyFromUrl, r2PresignDownload } from "@/lib/r2";

const MAX_BYTES = 30 * 1024 * 1024;
const compactTag = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Laudos em PDF sem data/vencimento que ainda não foram lidos pelo servidor. */
export function undatedLaudosWhere(clientId?: string) {
  return {
    ...(clientId ? { clientId } : {}),
    datesCheckedAt: null,
    OR: [{ mimeType: "application/pdf" }, { originalName: { endsWith: ".pdf", mode: "insensitive" as const } }],
    AND: [
      {
        OR: [
          { type: "LAUDO" as const, validUntil: null },
          // Laudo importado como "Outro": vira laudo se o texto for de laudo e tiver vencimento.
          { type: "OUTRO" as const, equipmentId: { not: null }, documentDate: null },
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
  const len = Number(res.headers.get("content-length") || 0);
  if (len > MAX_BYTES) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.byteLength > MAX_BYTES ? null : buf;
}

async function pdfText(data: Uint8Array): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data });
  try {
    // As datas ficam no cabeçalho/primeiras páginas; a tabela de prazos às vezes mais adiante.
    const r = await parser.getText({ first: 14 });
    return r.text || "";
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

export type DatesRunResult = { processed: number; updated: number; linked: number; unreadable: number; remaining: number };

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
  const tagsByClient = new Map<string, Map<string, string>>();
  const out: DatesRunResult = { processed: 0, updated: 0, linked: 0, unreadable: 0, remaining: 0 };

  for (const d of docs) {
    if (Date.now() - started > budget) break;
    const data: Record<string, unknown> = { datesCheckedAt: new Date() };
    try {
      const file = await download(d.url, d.originalName);
      const text = file ? await pdfText(file) : "";
      if (text.replace(/\s/g, "").length < 40) {
        out.unreadable++;
      } else {
        const dates = parseLaudoDates(text);
        const isLaudo = d.type === "LAUDO" || /LA[UÚ]DO\s+T[EÉ]CNICO|LAUDO\s+DE\s+INSPE/i.test(text.slice(0, 6000));
        if (d.type === "OUTRO" && isLaudo && dates.nextInspectionDate) data.type = "LAUDO";
        if (isLaudo) {
          if (!d.documentDate && dates.laudoDate) data.documentDate = new Date(`${dates.laudoDate}T12:00:00Z`);
          if (!d.validUntil && dates.nextInspectionDate && (d.type === "LAUDO" || data.type === "LAUDO")) data.validUntil = new Date(`${dates.nextInspectionDate}T12:00:00Z`);
        }
        if (data.documentDate || data.validUntil) out.updated++;
        if (!d.equipmentId) {
          if (!tagsByClient.has(d.clientId)) {
            const eqs = await prisma.equipment.findMany({ where: { clientId: d.clientId }, select: { id: true, tag: true } });
            tagsByClient.set(d.clientId, new Map(eqs.map((e) => [compactTag(e.tag), e.id])));
          }
          const tag = parseLaudoText(text).fields.tag;
          const eqId = typeof tag === "string" ? tagsByClient.get(d.clientId)!.get(compactTag(tag)) : undefined;
          if (eqId) {
            data.equipmentId = eqId;
            out.linked++;
          }
        }
      }
    } catch (e) {
      out.unreadable++;
      console.warn("[LAUDO_DATAS] falha", d.id, (e as Error).message);
    }
    await prisma.clientDocument.update({ where: { id: d.id }, data });
    out.processed++;
  }
  out.remaining = await prisma.clientDocument.count({ where });
  console.log("[LAUDO_DATAS]", opts.clientId || "todos", out);
  return out;
}
