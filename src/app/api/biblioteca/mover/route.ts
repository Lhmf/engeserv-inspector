import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const SLOT_TYPES = ["LAUDO", "ART", "PRONTUARIO"];

/**
 * Move documentos para um vaso (e opcionalmente para o lugar Laudo/ART/Prontuário).
 * Body: { ids, equipmentId (null = geral do cliente), type? }. Só documentos do mesmo cliente do vaso.
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.role !== "ADMIN_MASTER" && session.role !== "GESTOR") return NextResponse.json({ error: "Só gestor ou administrador." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((v: unknown): v is string => typeof v === "string").slice(0, 20_000) : [];
  if (!ids.length) return NextResponse.json({ error: "Nenhum documento escolhido." }, { status: 400 });
  const type = typeof body.type === "string" && SLOT_TYPES.includes(body.type) ? body.type : undefined;

  const data: Record<string, unknown> = {};
  let where: Record<string, unknown> = { id: { in: ids } };
  if (body.equipmentId) {
    const eq = await prisma.equipment.findUnique({ where: { id: String(body.equipmentId) }, select: { id: true, clientId: true } });
    if (!eq) return NextResponse.json({ error: "Equipamento não encontrado." }, { status: 404 });
    data.equipmentId = eq.id;
    // Escolha manual: a sugestão/aviso da análise do PDF deixa de valer.
    data.analysis = Prisma.DbNull;
    where = { ...where, clientId: eq.clientId };
  } else if (body.equipmentId === null) {
    data.equipmentId = null;
  }
  if (type) data.type = type;
  if (!Object.keys(data).length) return NextResponse.json({ error: "Escolha o vaso ou o lugar." }, { status: 400 });

  const { count } = await prisma.clientDocument.updateMany({ where, data });
  console.log("[BIBLIOTECA_MOVER]", session.email, count, data);
  return NextResponse.json({ updated: count, skipped: ids.length - count });
}
