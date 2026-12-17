import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession, canApproveInspection } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Central de aprovações: tudo o que está esperando alguém agir.
 *  - inspeções enviadas para aprovação (Gestor/Admin aprovam);
 *  - inspeções aprovadas que ainda não têm laudo;
 *  - laudos em revisão ou aprovados esperando publicação;
 *  - inspeções rejeitadas (o inspetor corrige e reenvia).
 * Funcionário vê só as próprias inspeções.
 */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const approver = canApproveInspection(session.role);
  const own = approver ? {} : { inspectorId: session.userId };

  const inspectionSelect = {
    id: true,
    status: true,
    type: true,
    startedAt: true,
    completedAt: true,
    approvedAt: true,
    rejectionReason: true,
    equipment: { select: { id: true, tag: true, description: true, client: { select: { id: true, companyName: true, tradeName: true } } } },
    inspector: { select: { id: true, name: true } },
    technicalReport: { select: { id: true, reportNumber: true, status: true } },
    _count: { select: { photos: true, measurements: true } },
  } as const;

  const [waiting, ready, rejected, reports] = await Promise.all([
    prisma.inspection.findMany({ where: { status: "AGUARDANDO_APROVACAO", ...own }, select: inspectionSelect, orderBy: { completedAt: "asc" } }),
    prisma.inspection.findMany({ where: { status: "APROVADA", technicalReport: null, ...own }, select: inspectionSelect, orderBy: { approvedAt: "desc" } }),
    prisma.inspection.findMany({ where: { status: "REJEITADA", ...own, NOT: { rejectionReason: "Cancelada pelo usuário" } }, select: inspectionSelect, orderBy: { updatedAt: "desc" }, take: 20 }),
    prisma.technicalReport.findMany({
      where: { status: { in: ["DRAFT", "UNDER_REVIEW", "APPROVED"] }, inspection: { status: "APROVADA", ...own } },
      select: {
        id: true,
        reportNumber: true,
        status: true,
        updatedAt: true,
        inspectionId: true,
        inspection: { select: { equipment: { select: { tag: true, client: { select: { companyName: true, tradeName: true } } } } } },
      },
      orderBy: { updatedAt: "desc" },
    }),
  ]);

  const mapInspection = (i: (typeof waiting)[number]) => ({
    id: i.id,
    status: i.status,
    type: i.type,
    startedAt: i.startedAt,
    completedAt: i.completedAt,
    approvedAt: i.approvedAt,
    rejectionReason: i.rejectionReason,
    equipmentId: i.equipment.id,
    tag: i.equipment.tag,
    description: i.equipment.description,
    clientName: i.equipment.client.tradeName || i.equipment.client.companyName,
    inspectorName: i.inspector.name,
    photos: i._count.photos,
    measurements: i._count.measurements,
    reportId: i.technicalReport?.id ?? null,
  });

  const counts = {
    waiting: waiting.length,
    ready: ready.length,
    reports: reports.length,
    rejected: rejected.length,
  };

  return NextResponse.json({
    canApprove: approver,
    counts: {
      ...counts,
      // O que pede ação de quem está logado (badge do menu e do sino).
      action: approver ? counts.waiting + counts.ready + counts.reports : counts.rejected,
    },
    waiting: waiting.map(mapInspection),
    ready: ready.map(mapInspection),
    rejected: rejected.map(mapInspection),
    reports: reports.map((r) => ({
      id: r.id,
      reportNumber: r.reportNumber,
      status: r.status,
      updatedAt: r.updatedAt,
      inspectionId: r.inspectionId,
      tag: r.inspection.equipment.tag,
      clientName: r.inspection.equipment.client.tradeName || r.inspection.equipment.client.companyName,
    })),
  });
}
