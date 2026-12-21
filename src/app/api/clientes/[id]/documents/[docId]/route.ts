import { NextRequest, NextResponse } from "next/server";
import { moveToTrash } from "@/lib/library-trash";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DOCUMENT_TYPE_VALUES, type DocumentTypeValue } from "@/lib/document-library";

type Params = { params: { id: string; docId: string } };

async function load(params: Params["params"]) {
  return prisma.clientDocument.findFirst({ where: { id: params.docId, clientId: params.id } });
}

/** Edita a classificação do documento (nome, tipo, vaso, frente, data, observação). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const doc = await load(params);
  if (!doc) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const data: Record<string, unknown> = {};

  if (typeof body.originalName === "string" && body.originalName.trim()) data.originalName = body.originalName.trim().slice(0, 250);
  if (body.type !== undefined) {
    if (!DOCUMENT_TYPE_VALUES.includes(body.type as DocumentTypeValue)) return NextResponse.json({ error: "Tipo inválido." }, { status: 400 });
    data.type = body.type;
  }
  if (body.siteId !== undefined) {
    const siteId = body.siteId || null;
    if (siteId && !(await prisma.clientSite.findFirst({ where: { id: siteId, clientId: params.id }, select: { id: true } }))) {
      return NextResponse.json({ error: "Frente inválida." }, { status: 400 });
    }
    data.siteId = siteId;
  }
  if (body.equipmentId !== undefined) {
    const equipmentId = body.equipmentId || null;
    if (equipmentId && !(await prisma.equipment.findFirst({ where: { id: equipmentId, clientId: params.id }, select: { id: true } }))) {
      return NextResponse.json({ error: "Equipamento inválido." }, { status: 400 });
    }
    data.equipmentId = equipmentId;
  }
  if (body.documentDate !== undefined) {
    data.documentDate = typeof body.documentDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.documentDate)
      ? new Date(`${body.documentDate}T12:00:00Z`)
      : null;
  }
  if (body.validUntil !== undefined) {
    data.validUntil = typeof body.validUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.validUntil)
      ? new Date(`${body.validUntil}T12:00:00Z`)
      : null;
  }
  if (Array.isArray(body.linkedEquipmentIds)) {
    const wanted = Array.from(new Set(body.linkedEquipmentIds.filter((v: unknown): v is string => typeof v === "string"))).slice(0, 500) as string[];
    const valid = wanted.length
      ? await prisma.equipment.findMany({ where: { id: { in: wanted }, clientId: params.id }, select: { id: true } })
      : [];
    data.linkedEquipmentIds = valid.map((e) => e.id);
  }
  if (body.visibleToClient !== undefined) data.visibleToClient = body.visibleToClient === true;
  if (body.notes !== undefined) data.notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null;
  if (body.folder !== undefined) data.folder = typeof body.folder === "string" && body.folder.trim() ? body.folder.trim().slice(0, 300) : null;

  const document = await prisma.clientDocument.update({
    where: { id: doc.id },
    data,
    include: { site: { select: { id: true, name: true } }, equipment: { select: { id: true, tag: true } }, uploadedBy: { select: { name: true } } },
  });
  return NextResponse.json({ document });
}

/** Move o documento para a lixeira. Gestor/admin ou quem enviou. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const doc = await load(params);
  if (!doc) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const allowed = session.role === "ADMIN_MASTER" || session.role === "GESTOR" || doc.uploadedById === session.userId;
  if (!allowed) return NextResponse.json({ error: "Só gestor, administrador ou quem enviou pode excluir." }, { status: 403 });
  // Vai para a lixeira (Configurações → Lixeira): dá para restaurar ou apagar de vez.
  await moveToTrash([doc.id], session);
  return NextResponse.json({ ok: true });
}
