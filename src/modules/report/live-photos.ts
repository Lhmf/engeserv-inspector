import { r2Configured, r2KeyFromUrl, r2PresignView } from "@/lib/r2";
import { BLOB_URL, rescueBlob } from "@/lib/blob-rescue";
import { prisma } from "@/lib/prisma";

/**
 * Fotos ATUAIS da inspeção para o laudo.
 *
 * O laudo guarda uma cópia (snapshot) das fotos de quando foi gerado. Essa cópia
 * não recebe fotos enviadas depois e pode apontar para o armazenamento antigo
 * (Vercel Blob suspenso, fotos já migradas para o R2). Por isso o laudo usa a
 * lista atual da inspeção sempre que ela existir.
 */
/** Arquivo no armazenamento antigo (Vercel Blob), que foi suspenso: não abre mais. */
export function isLostBlobUrl(url: string) {
  return r2Configured() && /\.blob\.vercel-storage\.com\//.test(url);
}

export const LIVE_PHOTOS_ORDER = [{ order: 'asc' as const }, { createdAt: 'asc' as const }];

type DbPhoto = { id: string; inspectionId: string; url: string; category: string; caption: string | null; order: number; createdAt: Date; uploadedById: string };

export function livePhotos(dbPhotos: DbPhoto[] | undefined | null) {
  return (dbPhotos || []).map((photo) => ({
    id: photo.id,
    inspectionId: photo.inspectionId,
    // Foto que ficou no Vercel Blob suspenso não abre mais (403): o laudo mostra o
    // espaço "adicionar imagem" no lugar de uma imagem quebrada.
    url: isLostBlobUrl(photo.url) ? '' : photo.url,
    category: photo.category,
    caption: photo.caption ?? undefined,
    order: photo.order,
    takenAt: photo.createdAt,
    takenBy: photo.uploadedById,
  }));
}

/**
 * Troca o endereço público das fotos do R2 por um link assinado (vale 1 h):
 * a foto aparece no laudo mesmo se o endereço público do bucket não responder.
 * Também registra no log um diagnóstico das fotos do laudo.
 */
export async function signInspectionPhotos(dbPhotos: DbPhoto[] | undefined | null, reportId: string, snapshot?: unknown) {
  const list = dbPhotos || [];
  const hosts: Record<string, number> = {};
  const categories: Record<string, number> = {};
  for (const p of list) {
    let host = "?";
    try { host = new URL(p.url).host; } catch { host = p.url.slice(0, 30); }
    hosts[host] = (hosts[host] || 0) + 1;
    categories[p.category] = (categories[p.category] || 0) + 1;
  }
  // Confere se o endereço guardado responde (até 3 fotos).
  const probes = await Promise.all(
    list.slice(0, 3).map(async (p) => {
      const res = await fetch(p.url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000) }).catch((e) => ({ status: `erro ${(e as Error).message}` }));
      return `${p.category}: ${(res as { status: number | string }).status}`;
    }),
  );
  // Fotos presas no armazenamento antigo: tenta recuperar e copiar para o R2 agora.
  const rescued: string[] = [];
  if (r2Configured()) {
    const started = Date.now();
    for (const p of list.filter((x) => BLOB_URL.test(x.url))) {
      if (Date.now() - started > 25_000) { rescued.push(`${p.category}: sem tempo, fica para a próxima`); break; }
      const r = await rescueBlob(p.url).catch((e) => ({ error: (e as Error).message }));
      if ("error" in r) { rescued.push(`${p.category}: falhou (${r.error})`); continue; }
      await prisma.inspectionPhoto.update({ where: { id: p.id }, data: { url: r.url } });
      p.url = r.url;
      rescued.push(`${p.category}: recuperada (${r.how})`);
    }
  }
  if (r2Configured()) {
    for (const p of list) {
      const key = r2KeyFromUrl(p.url);
      if (key) p.url = await r2PresignView(key).catch(() => p.url);
    }
  }
  const snap = Array.isArray((snapshot as { photos?: unknown[] } | null)?.photos) ? (snapshot as { photos: unknown[] }).photos.length : 0;
  console.log("[LAUDO_FOTOS]", JSON.stringify({ reportId, fotosDaInspecao: list.length, copiaDoLaudo: snap, categorias: categories, enderecos: hosts, teste: probes, recuperacao: rescued }));
}
