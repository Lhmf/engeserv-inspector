import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildValidadeInfoFromLaudo, diasRestantesAte, LIBRARY_LAUDOS_INCLUDE, resolveLaudoVigente } from "@/lib/validades";
import { DashboardClient, type DashboardData, type DueItem, type MapClient } from "./DashboardClient";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const PERIODICITY_MONTHS = 12; // mesma regra da tela de Validades

export default async function DashboardPage() {
  const session = await getSession();
  const now = new Date();
  const since = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  const [clients, statusGroups, monthlyRaw, recent, readyWithoutReport, openReports, publishedReports, thicknessRaw] = await Promise.all([
    prisma.client.findMany({
      where: { active: true },
      select: {
        id: true,
        companyName: true,
        tradeName: true,
        city: true,
        state: true,
        address: true,
        latitude: true,
        longitude: true,
        contactName: true,
        contactPhone: true,
        equipments: {
          where: { active: true },
          select: {
            id: true,
            tag: true,
            description: true,
            inspections: {
              where: { status: "APROVADA" },
              orderBy: { approvedAt: "desc" },
              take: 1,
              select: { approvedAt: true, technicalReport: { select: { id: true, reportNumber: true } } },
            },
            documents: LIBRARY_LAUDOS_INCLUDE,
          },
        },
      },
    }),
    prisma.inspection.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.inspection.findMany({ where: { startedAt: { gte: since } }, select: { startedAt: true, status: true } }),
    prisma.inspection.findMany({
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: {
        id: true,
        status: true,
        startedAt: true,
        updatedAt: true,
        equipment: { select: { tag: true, client: { select: { companyName: true, tradeName: true } } } },
        inspector: { select: { name: true } },
      },
    }),
    prisma.inspection.count({ where: { status: "APROVADA", technicalReport: null } }),
    prisma.technicalReport.count({ where: { status: { in: ["DRAFT", "UNDER_REVIEW", "APPROVED"] } } }),
    prisma.technicalReport.count({ where: { status: "PUBLISHED" } }),
    prisma.equipment.findMany({
      where: { active: true, minThicknessMm: { not: null } },
      select: {
        id: true,
        tag: true,
        minThicknessMm: true,
        client: { select: { companyName: true, tradeName: true } },
        inspections: {
          where: { status: { in: ["APROVADA", "AGUARDANDO_APROVACAO"] } },
          orderBy: { startedAt: "desc" },
          take: 1,
          select: { measurements: { select: { thicknessMm: true } } },
        },
      },
    }),
  ]);

  // ---------------- Vencimentos (por vaso) ----------------
  const due: DueItem[] = [];
  const mapClients: MapClient[] = [];
  for (const c of clients) {
    const name = c.tradeName || c.companyName;
    const items = c.equipments.map((eq) => {
      const last = eq.inspections[0];
      const laudo = resolveLaudoVigente(last?.approvedAt, eq.documents, PERIODICITY_MONTHS);
      const info = buildValidadeInfoFromLaudo({
        equipmentId: eq.id,
        equipmentTag: eq.tag,
        equipmentType: "VASO_DE_PRESSAO",
        clientId: c.id,
        clientName: name,
      }, laudo, PERIODICITY_MONTHS);
      const fromApp = laudo.source === "APP";
      const item: DueItem = {
        equipmentId: eq.id,
        tag: eq.tag,
        description: eq.description,
        clientId: c.id,
        clientName: name,
        contactName: c.contactName,
        contactPhone: c.contactPhone,
        status: info.status,
        nextDueDate: info.nextDueDate?.toISOString() ?? null,
        daysLeft: diasRestantesAte(info.nextDueDate),
        reportId: fromApp ? last?.technicalReport?.id ?? null : null,
        reportNumber: fromApp ? last?.technicalReport?.reportNumber ?? null : laudo.libraryLaudo ? "Biblioteca" : null,
      };
      return item;
    });
    due.push(...items);

    if (c.latitude !== null && c.longitude !== null) {
      const dated = items.filter((i) => i.nextDueDate).sort((a, b) => a.nextDueDate!.localeCompare(b.nextDueDate!));
      mapClients.push({
        id: c.id,
        name,
        city: [c.city, c.state].filter(Boolean).join(" - ") || null,
        lat: c.latitude,
        lng: c.longitude,
        vessels: items.length,
        vencidos: items.filter((i) => i.status === "VENCIDO").length,
        proximos: items.filter((i) => i.status === "PROXIMO").length,
        semLaudo: items.filter((i) => i.status === "SEM_DATA").length,
        nextDueDate: dated[0]?.nextDueDate ?? null,
      });
    }
  }
  const dated = due.filter((d) => d.nextDueDate).sort((a, b) => a.nextDueDate!.localeCompare(b.nextDueDate!));

  // ---------------- Inspeções ----------------
  const byStatus = Object.fromEntries(statusGroups.map((g) => [g.status, g._count._all])) as Record<string, number>;
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    const rows = monthlyRaw.filter((r) => r.startedAt.getMonth() === d.getMonth() && r.startedAt.getFullYear() === d.getFullYear());
    return {
      name: `${MONTHS[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`,
      iniciadas: rows.length,
      aprovadas: rows.filter((r) => r.status === "APROVADA").length,
    };
  });

  // ---------------- Espessura crítica ----------------
  const critical = thicknessRaw
    .map((eq) => {
      const values = eq.inspections[0]?.measurements.map((m) => m.thicknessMm).filter((v) => v > 0) ?? [];
      if (!values.length || !eq.minThicknessMm) return null;
      const minMeasured = Math.min(...values);
      const margin = ((minMeasured - eq.minThicknessMm) / eq.minThicknessMm) * 100;
      return { id: eq.id, tag: eq.tag, clientName: eq.client.tradeName || eq.client.companyName, minMeasured, minAllowed: eq.minThicknessMm, margin };
    })
    .filter((x): x is NonNullable<typeof x> => !!x && x.margin < 20)
    .sort((a, b) => a.margin - b.margin);

  const data: DashboardData = {
    userName: session?.name?.split(" ")[0] || "",
    generatedAt: now.toISOString(),
    kpis: {
      clients: clients.length,
      clientsOnMap: mapClients.length,
      vessels: due.length,
      vesselsValid: due.filter((d) => d.status === "OK" || d.status === "PROXIMO").length,
      vencidos: due.filter((d) => d.status === "VENCIDO").length,
      proximos: due.filter((d) => d.status === "PROXIMO").length,
      semLaudo: due.filter((d) => d.status === "SEM_DATA").length,
      publishedReports,
    },
    queue: {
      waiting: byStatus.AGUARDANDO_APROVACAO || 0,
      inProgress: byStatus.EM_ANDAMENTO || 0,
      ready: readyWithoutReport,
      openReports,
      rejected: byStatus.REJEITADA || 0,
      critical: critical.length,
    },
    statusData: [
      { name: "Aprovadas", value: byStatus.APROVADA || 0, color: "#10b981" },
      { name: "Em andamento", value: byStatus.EM_ANDAMENTO || 0, color: "#3b82f6" },
      { name: "Aguardando aprovação", value: byStatus.AGUARDANDO_APROVACAO || 0, color: "#f59e0b" },
      { name: "Rejeitadas", value: byStatus.REJEITADA || 0, color: "#ef4444" },
    ].filter((d) => d.value > 0),
    monthly,
    nextDue: dated[0] ?? null,
    agenda: dated.slice(0, 7),
    mapClients,
    clientsWithoutLocation: clients
      .filter((c) => c.latitude === null || c.longitude === null)
      .map((c) => ({ id: c.id, name: c.tradeName || c.companyName })),
    critical: critical.slice(0, 5),
    recent: recent.map((r) => ({
      id: r.id,
      status: r.status,
      tag: r.equipment.tag,
      clientName: r.equipment.client.tradeName || r.equipment.client.companyName,
      inspector: r.inspector.name,
      updatedAt: r.updatedAt.toISOString(),
    })),
  };

  return <DashboardClient data={data} />;
}
