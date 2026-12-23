import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const clientSchema = z.object({
  companyName: z.string().min(2, "Razão social é obrigatória.").optional().or(z.literal("")),
  name: z.string().min(2, "Razão social é obrigatória.").optional().or(z.literal("")),
  cnpj: z.string().optional(),
  tradeName: z.string().max(120).optional(),
  address: z.string().optional(),
  addressNumber: z.string().max(20).optional().nullable(),
  neighborhood: z.string().max(120).optional().nullable(),
  zipCode: z.string().max(12).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  state: z.string().max(2).optional().nullable(),
  contactName: z.string().optional(),
  contactPhone: z.string().optional(),
  contactEmail: z.string().email("Email inválido.").optional().or(z.literal("")),
  responsibleId: z.string().cuid("Responsável inválido.").optional(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
}).refine((data) => (data.companyName && data.companyName.length >= 2) || (data.name && data.name.length >= 2), {
  message: "Razão social é obrigatória.",
  path: ["companyName"],
});

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const clientes = await prisma.client.findMany({
    where: { active: true },
    include: {
      responsible: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ clientes });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const parsed = clientSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 }
    );
  }

  const { addressNumber, neighborhood, zipCode, city, state } = parsed.data;
  const { companyName, name, cnpj, tradeName, address, contactName, contactPhone, contactEmail, responsibleId, latitude, longitude } = parsed.data;
  const finalCompanyName = companyName || name || "";

  // Verifica CNPJ duplicado
  if (cnpj) {
    const existing = await prisma.client.findFirst({ where: { cnpj } });
    if (existing) {
      return NextResponse.json({ error: "Já existe cliente com este CNPJ." }, { status: 409 });
    }
  }

  // Verifica responsável válido (deve ser GESTOR ativo)
  if (responsibleId) {
    const responsible = await prisma.user.findUnique({
      where: { id: responsibleId },
      select: { id: true, role: true, active: true },
    });
    if (!responsible || responsible.role !== "GESTOR" || !responsible.active) {
      return NextResponse.json({ error: "Responsável deve ser um Gestor ativo." }, { status: 400 });
    }
  }

  const cliente = await prisma.client.create({
    data: {
      companyName: finalCompanyName,
      cnpj,
      tradeName: tradeName?.trim() || null,
      address,
      addressNumber: addressNumber?.trim() || null,
      neighborhood: neighborhood?.trim() || null,
      zipCode: zipCode?.trim() || null,
      city: city?.trim() || null,
      state: state?.trim().toUpperCase() || null,
      contactName,
      contactPhone,
      contactEmail,
      responsibleId,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
    },
    include: {
      responsible: { select: { id: true, name: true, email: true } },
    },
  });

  return NextResponse.json({ cliente }, { status: 201 });
}