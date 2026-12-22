import { getPortalAccess } from "@/lib/subscription";
import { NextRequest, NextResponse } from "next/server";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { buildValidadeInfoFromLaudo, LIBRARY_LAUDOS_INCLUDE, ordenarPorVencimento, resolveLaudoVigente } from "@/lib/validades";

export async function GET(req: NextRequest) {
  try {
    const session = await getPortalSession();

    if (!session?.clientId) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }
    // Assinatura em atraso (além da carência) ou cancelada: portal bloqueado.
    if (!(await getPortalAccess(session.clientId)).allowed) return NextResponse.json({ error: "Acesso bloqueado: assinatura pendente." }, { status: 402 });

    const equipments = await prisma.equipment.findMany({
      where: { clientId: session.clientId, active: true },
      include: {
        site: { select: { id: true, name: true } },
        inspections: {
          where: { status: "APROVADA" },
          orderBy: { approvedAt: "desc" },
          take: 1,
          select: { approvedAt: true, id: true },
        },
        documents: LIBRARY_LAUDOS_INCLUDE,
      },
    });

    let validades = equipments.map((eq) => {
      const lastInspection = eq.inspections[0];
      const periodicityMonths = 12; // padrão 12 meses
      return buildValidadeInfoFromLaudo({
        equipmentId: eq.id,
        equipmentTag: eq.tag,
        equipmentType: eq.type,
        clientName: session.name,
        clientId: session.clientId,
      }, resolveLaudoVigente(lastInspection?.approvedAt, eq.documents, periodicityMonths), periodicityMonths);
    });

    // Ordenar por vencimento mais próximo
    validades = ordenarPorVencimento(validades);

    const stats = {
      total: equipments.length,
      vencido: validades.filter((v) => v.status === "VENCIDO").length,
      proximo: validades.filter((v) => v.status === "PROXIMO").length,
      ok: validades.filter((v) => v.status === "OK").length,
      semData: validades.filter((v) => v.status === "SEM_DATA").length,
    };

    return NextResponse.json({ validades, stats });
  } catch (error: any) {
    console.error("[PORTAL_CALENDARIO_ERROR]", error?.message ?? error);
    return NextResponse.json(
      { error: "Erro interno: " + (error?.message ?? "desconhecido") },
      { status: 500 }
    );
  }
}