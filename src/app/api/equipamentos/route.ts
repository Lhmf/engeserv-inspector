import { NextRequest, NextResponse } from "next/server";
import { createEquipmentSchema } from "@/lib/equipment-schema";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const equipamentos = await prisma.equipment.findMany({
    where: { active: true },
    include: {
      client: { select: { id: true, companyName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ equipamentos });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createEquipmentSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const { clientId, tag, type, ...data } = parsed.data;

  // Verifica se cliente existe e está ativo
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, active: true },
  });
  if (!client || !client.active) {
    return NextResponse.json({ error: "Cliente inválido ou inativo." }, { status: 400 });
  }

  // Verifica TAG única no mesmo cliente
  const existing = await prisma.equipment.findUnique({
    where: { clientId_tag: { clientId, tag } },
  });
  if (existing) {
    return NextResponse.json(
      { error: existing.active ? "Já existe equipamento com esta TAG neste cliente." : "Existe um equipamento excluído com esta TAG neste cliente (as inspeções dele estão no histórico). Use outra TAG." },
      { status: 409 }
    );
  }

  const equipamento = await prisma.equipment.create({
    data: {
      clientId,
      tag,
      type,
      ...data,
    },
    include: {
      client: { select: { id: true, companyName: true } },
    },
  });

  return NextResponse.json({ equipamento }, { status: 201 });
}