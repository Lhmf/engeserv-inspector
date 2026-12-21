import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { r2ConfigProblem, r2Configured, r2Diagnose, r2Put } from "@/lib/r2";

/**
 * Cópia dos arquivos antigos (Vercel Blob) para o Cloudflare R2.
 * GET: quantos faltam. POST: copia um lote e atualiza os endereços no banco.
 * Só o administrador.
 */
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const BLOB = { contains: ".blob.vercel-storage.com/" };

async function counts() {
  const [documents, photos] = await Promise.all([
    prisma.clientDocument.count({ where: { url: BLOB } }),
    prisma.inspectionPhoto.count({ where: { url: BLOB } }),
  ]);
  return { documents, photos, total: documents + photos };
}

async function guard() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.role !== "ADMIN_MASTER") return NextResponse.json({ error: "Só o administrador." }, { status: 403 });
  return null;
}

export async function GET(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  if (new URL(req.url).searchParams.get("teste") === "1") {
    if (!r2Configured()) return NextResponse.json({ checks: [{ step: "Variáveis R2_* na Vercel", ok: false, detail: "faltam variáveis R2_*" }] });
    const origin = req.headers.get("origin") || new URL(req.url).origin;
    const checks = await r2Diagnose(origin);
    console.log("[R2_TESTE]", JSON.stringify(checks));
    return NextResponse.json({ checks });
  }
  return NextResponse.json({ r2: r2Configured(), problem: r2ConfigProblem(), blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN), pending: await counts() });
}

/** Chave no R2 = mesmo caminho que o arquivo tinha no Blob. */
function keyFromBlobUrl(url: string) {
  return decodeURIComponent(new URL(url).pathname.replace(/^\/+/, ""));
}

async function copy(url: string): Promise<{ url: string; key: string } | { error: string }> {
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return { error: res ? `Blob respondeu ${res.status}` : "Blob fora do ar" };
  const key = keyFromBlobUrl(url);
  const body = await res.arrayBuffer();
  return { url: await r2Put(key, body, res.headers.get("content-type") || "application/octet-stream"), key };
}

export async function POST() {
  const denied = await guard();
  if (denied) return denied;
  if (!r2Configured()) return NextResponse.json({ error: "Cloudflare R2 ainda não está configurado na Vercel." }, { status: 503 });
  const problem = r2ConfigProblem();
  if (problem) return NextResponse.json({ error: problem }, { status: 503 });

  const started = Date.now();
  const failures: string[] = [];
  let copied = 0;
  // Os que falharam neste lote não são tentados de novo nele.
  const skip = new Set<string>();
  while (Date.now() - started < 240_000) {
    const docs = await prisma.clientDocument.findMany({ where: { url: BLOB, id: { notIn: [...skip] } }, select: { id: true, url: true, originalName: true }, take: 5 });
    const photos = docs.length ? [] : await prisma.inspectionPhoto.findMany({ where: { url: BLOB, id: { notIn: [...skip] } }, select: { id: true, url: true }, take: 10 });
    if (!docs.length && !photos.length) break;
    for (const d of docs) {
      const r = await copy(d.url).catch((e) => ({ error: (e as Error).message }));
      if ("error" in r) { skip.add(d.id); failures.push(`${d.originalName}: ${r.error}`); continue; }
      await prisma.clientDocument.update({ where: { id: d.id }, data: { url: r.url, storedName: r.key } });
      copied++;
    }
    for (const p of photos) {
      const r = await copy(p.url).catch((e) => ({ error: (e as Error).message }));
      if ("error" in r) { skip.add(p.id); failures.push(`foto ${p.id}: ${r.error}`); continue; }
      await prisma.inspectionPhoto.update({ where: { id: p.id }, data: { url: r.url } });
      copied++;
    }
  }
  if (failures.length) console.warn("[STORAGE_MIGRATE_FAIL]", failures.length, failures.slice(0, 5));
  return NextResponse.json({ copied, failed: failures.length, failures: failures.slice(0, 20), pending: await counts() });
}
