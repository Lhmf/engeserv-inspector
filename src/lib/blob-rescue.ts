/**
 * Recupera arquivos que ficaram no Vercel Blob (armazenamento antigo, suspenso)
 * e copia para o Cloudflare R2, mantendo o mesmo caminho.
 *
 * O endereço público responde 403 enquanto o Blob está suspenso; tenta também
 * com a chave do Blob (BLOB_READ_WRITE_TOKEN) e pelo link de download da API.
 */
import { head } from "@vercel/blob";
import { r2Put } from "@/lib/r2";

export const BLOB_URL = /\.blob\.vercel-storage\.com\//;

function keyFromBlobUrl(url: string) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
}

async function tryFetch(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init, signal: AbortSignal.timeout(15000) }).catch((e) => ({ ok: false, status: `erro ${(e as Error).message}` }) as const);
  return res;
}

export async function rescueBlob(url: string): Promise<{ url: string; key: string; how: string } | { error: string }> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  const attempts: string[] = [];
  const candidates: Array<[string, () => Promise<Response | { ok: false; status: string }>]> = [
    ["público", () => tryFetch(url)],
  ];
  if (token) {
    candidates.push(["com a chave", () => tryFetch(url, { headers: { authorization: `Bearer ${token}` } })]);
    candidates.push([
      "link de download",
      async () => {
        const info = await head(url, { token }).catch((e) => ({ error: (e as Error).message }));
        if ("error" in info) return { ok: false, status: `head: ${info.error}` } as const;
        return tryFetch(info.downloadUrl, { headers: { authorization: `Bearer ${token}` } });
      },
    ]);
  }
  candidates.push(["download=1", () => tryFetch(`${url}${url.includes("?") ? "&" : "?"}download=1`)]);

  for (const [how, run] of candidates) {
    const res = await run();
    if (res.ok && "arrayBuffer" in res) {
      const body = await res.arrayBuffer();
      if (body.byteLength > 0) {
        const key = keyFromBlobUrl(url);
        const newUrl = await r2Put(key, body, res.headers.get("content-type") || "application/octet-stream");
        return { url: newUrl, key, how };
      }
      attempts.push(`${how}: vazio`);
    } else {
      attempts.push(`${how}: ${res.status}`);
    }
  }
  return { error: attempts.join(" · ") };
}

/**
 * Copia para o R2 tudo o que ainda está no Blob (documentos e fotos), dentro do
 * tempo dado. Roda na conferência diária e pode rodar de novo sem problema.
 */
export async function rescuePendingBlobs(budgetMs = 60_000) {
  const { prisma } = await import("@/lib/prisma");
  const where = { url: { contains: ".blob.vercel-storage.com/" } };
  const started = Date.now();
  const skip = new Set<string>();
  let copied = 0;
  let failed = 0;
  let lastError = "";
  while (Date.now() - started < budgetMs) {
    const docs = await prisma.clientDocument.findMany({ where: { ...where, id: { notIn: Array.from(skip) } }, select: { id: true, url: true }, take: 5 });
    const photos = docs.length ? [] : await prisma.inspectionPhoto.findMany({ where: { ...where, id: { notIn: Array.from(skip) } }, select: { id: true, url: true }, take: 10 });
    if (!docs.length && !photos.length) break;
    for (const item of [...docs.map((d) => ({ ...d, kind: "doc" as const })), ...photos.map((p) => ({ ...p, kind: "photo" as const }))]) {
      if (Date.now() - started > budgetMs) break;
      const r = await rescueBlob(item.url).catch((e) => ({ error: (e as Error).message }));
      if ("error" in r) { skip.add(item.id); failed++; lastError = r.error; continue; }
      if (item.kind === "doc") await prisma.clientDocument.update({ where: { id: item.id }, data: { url: r.url, storedName: r.key } });
      else await prisma.inspectionPhoto.update({ where: { id: item.id }, data: { url: r.url } });
      copied++;
    }
    // Se o Blob continua bloqueado, não adianta insistir neste lote.
    if (copied === 0 && failed >= 5) break;
  }
  const result = { copied, failed, lastError };
  console.log("[BLOB_RESGATE]", JSON.stringify(result));
  return result;
}
