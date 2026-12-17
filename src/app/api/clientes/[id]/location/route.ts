import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const schema = z.object({
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
});

// PUT /api/clientes/[id]/location -> grava (ou limpa) a localização do cliente no mapa
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Coordenadas inválidas." }, { status: 400 });
  const { latitude, longitude } = parsed.data;
  if ((latitude === null) !== (longitude === null)) {
    return NextResponse.json({ error: "Informe latitude e longitude." }, { status: 400 });
  }

  const exists = await prisma.client.findUnique({ where: { id }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });

  const cliente = await prisma.client.update({
    where: { id },
    data: { latitude, longitude },
    select: { id: true, latitude: true, longitude: true },
  });
  return NextResponse.json({ cliente });
}
