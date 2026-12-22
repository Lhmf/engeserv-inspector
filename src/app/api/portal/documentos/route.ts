import { getPortalAccess } from "@/lib/subscription";
import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const session = await getPortalSession();

    if (!session?.clientId) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    // Assinatura em atraso (além da carência) ou cancelada: portal bloqueado.
    if (!(await getPortalAccess(session.clientId)).allowed) return NextResponse.json({ error: "Acesso bloqueado: assinatura pendente." }, { status: 402 });

    const documentos = await prisma.clientDocument.findMany({
      // Só o que a EngeServ marcou como visível (a logo do cliente nunca entra).
      where: { clientId: session.clientId, visibleToClient: true, NOT: { originalName: { startsWith: "[LOGO] " } } },
      include: {
        site: { select: { id: true, name: true } },
        equipment: { select: { id: true, tag: true } },
        uploadedBy: { select: { name: true } },
      },
      orderBy: [{ documentDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    });

    const formatted = documentos.map((d) => ({
      id: d.id,
      type: d.type,
      originalName: d.originalName,
      url: d.url,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      site: d.site?.name ?? null,
      equipment: d.equipment?.tag ?? null,
      documentDate: d.documentDate ? d.documentDate.toISOString().split("T")[0] : null,
      validUntil: d.validUntil ? d.validUntil.toISOString().split("T")[0] : null,
      uploadedBy: d.uploadedBy?.name,
      createdAt: d.createdAt.toISOString().split("T")[0],
    }));

    return NextResponse.json({ documentos: formatted });
  } catch (err: any) {
    console.error("[PORTAL_DOCUMENTOS_ERROR]", err?.message ?? err);
    return NextResponse.json(
      { error: "Erro interno: " + (err?.message ?? "desconhecido") },
      { status: 500 }
    );
  }
}