import { getPortalAccess } from "@/lib/subscription";
import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { r2Configured, r2KeyFromUrl, r2PresignDownload } from "@/lib/r2";

/** Baixa um documento liberado para o cliente (força o download com o nome original). */
export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  const session = await getPortalSession();
  if (!session?.clientId) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  // Assinatura em atraso (além da carência) ou cancelada: portal bloqueado.
  if (!(await getPortalAccess(session.clientId)).allowed) return NextResponse.json({ error: "Acesso bloqueado: assinatura pendente." }, { status: 402 });
  const doc = await prisma.clientDocument.findFirst({
    where: { id: params.id, clientId: session.clientId, visibleToClient: true },
    select: { url: true, originalName: true },
  });
  if (!doc) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const key = r2Configured() ? r2KeyFromUrl(doc.url) : null;
  if (key) return NextResponse.redirect(await r2PresignDownload(key, doc.originalName), 302);
  if (/\.blob\.vercel-storage\.com\//.test(doc.url)) return NextResponse.redirect(`${doc.url}${doc.url.includes("?") ? "&" : "?"}download=1`, 302);
  return NextResponse.redirect(doc.url, 302);
}
