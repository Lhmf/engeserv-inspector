import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildValidadeInfoFromLaudo, LIBRARY_LAUDOS_INCLUDE, resolveLaudoVigente } from "@/lib/validades";

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientFilter = searchParams.get("clientId");
  const statusFilter = searchParams.get("status");

  try {
    const equipments = await prisma.equipment.findMany({
      where: { active: true },
      include: {
        client: { select: { id: true, companyName: true, tradeName: true, cnpj: true } },
        inspections: {
          where: { status: "APROVADA" },
          orderBy: { approvedAt: "desc" },
          take: 1,
          select: {
            approvedAt: true,
            id: true,
            technicalReport: { select: { id: true, reportNumber: true } },
          },
        },
        documents: LIBRARY_LAUDOS_INCLUDE,
      },
    });

    let validades = equipments.map((eq) => {
      const lastInspection = eq.inspections[0];
      const periodicityMonths = 12; // TODO: Quando houver campo de periodicidade customizado no Equipment, utilizar eq.periodicityMonths
      const laudo = resolveLaudoVigente(lastInspection?.approvedAt, eq.documents, periodicityMonths);
      const info = buildValidadeInfoFromLaudo({
        equipmentId: eq.id,
        equipmentTag: eq.tag,
        equipmentType: eq.type,
        clientName: eq.client.companyName,
        clientId: eq.client.id,
      }, laudo, periodicityMonths);
      const fromApp = laudo.source === "APP";
      return {
        ...info,
        clientCnpj: eq.client.cnpj,
        clientTradeName: eq.client.tradeName,
        equipmentDescription: eq.description,
        reportId: fromApp ? lastInspection?.technicalReport?.id ?? null : null,
        reportNumber: fromApp ? lastInspection?.technicalReport?.reportNumber ?? null : null,
        laudoSource: laudo.source,
        libraryDocName: laudo.libraryLaudo?.originalName ?? null,
        libraryDocUrl: laudo.libraryLaudo?.url ?? null,
      };
    });

    if (clientFilter && clientFilter !== "all") {
      validades = validades.filter((v) => (v as any).clientId === clientFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      validades = validades.filter((v) => v.status === statusFilter);
    }

    const stats = {
      total: equipments.length,
      vencido: validades.filter((v) => v.status === "VENCIDO").length,
      proximo: validades.filter((v) => v.status === "PROXIMO").length,
      ok: validades.filter((v) => v.status === "OK").length,
      semData: validades.filter((v) => v.status === "SEM_DATA").length,
    };

    // Resumo por cliente: vasos, vencimento mais próximo e situação.
    // N/C (não conforme) quando algum vaso está vencido ou ainda sem laudo aprovado.
    const byClient = new Map<string, typeof validades>();
    for (const v of validades) {
      const key = v.clientId || "";
      if (!byClient.has(key)) byClient.set(key, []);
      byClient.get(key)!.push(v);
    }
    const clientes = Array.from(byClient.entries()).map(([clientId, items]) => {
      const dates = items
        .map((i) => i.nextDueDate)
        .filter((d): d is Date => !!d)
        .sort((a, b) => a.getTime() - b.getTime());
      const vencidos = items.filter((i) => i.status === "VENCIDO").length;
      const semLaudo = items.filter((i) => i.status === "SEM_DATA").length;
      const proximos = items.filter((i) => i.status === "PROXIMO").length;
      return {
        clientId,
        cnpj: items[0].clientCnpj,
        tradeName: items[0].clientTradeName,
        companyName: items[0].clientName,
        vessels: items.length,
        nextDueDate: dates[0] ?? null,
        vencidos,
        semLaudo,
        proximos,
        situacao: vencidos > 0 || semLaudo > 0 ? "NC" : "OK",
      };
    }).sort((a, b) => {
      if (a.situacao !== b.situacao) return a.situacao === "NC" ? -1 : 1;
      if (!a.nextDueDate) return 1;
      if (!b.nextDueDate) return -1;
      return a.nextDueDate.getTime() - b.nextDueDate.getTime();
    });

    return NextResponse.json({ validades, stats, clientes });

  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Erro ao carregar validades" }, { status: 500 });
  }
}
