/**
 * Dados do Portal do Cliente (monitoramento de equipamentos).
 * Tudo filtrado pelo clientId da sessão do portal: o cliente só vê o que é dele,
 * e da biblioteca só o que a EngeServ marcou como visível.
 */
import { prisma } from "@/lib/prisma";
import { CLIENT_LOGO_PREFIX } from "@/lib/client-logo";
import { LIBRARY_LAUDOS_INCLUDE, resolveLaudoVigente } from "@/lib/validades";

export type MonitorStatus = "OK" | "PROXIMO" | "VENCIDO" | "SEM_DATA";

export const STATUS_LABEL: Record<MonitorStatus, string> = {
  OK: "Em dia",
  PROXIMO: "Vence em breve",
  VENCIDO: "Vencido",
  SEM_DATA: "Sem laudo",
};

export const EQUIPMENT_TYPE_LABEL: Record<string, string> = {
  CALDEIRA: "Caldeira",
  VASO_DE_PRESSAO: "Vaso de pressão",
  SILO: "Silo",
  TANQUE: "Tanque",
  TUBULACAO: "Tubulação",
  COMPRESSOR: "Compressor",
  TROCADOR_DE_CALOR: "Trocador de calor",
  REATOR: "Reator",
};

const DAY = 86_400_000;
/** Janela de "vence em breve" (dias). */
export const SOON_DAYS = 60;
const PERIODICITY_MONTHS = 12;

const visibleDocs = (clientId: string) => ({
  clientId,
  visibleToClient: true,
  NOT: { originalName: { startsWith: CLIENT_LOGO_PREFIX } },
});

export type PortalEquipment = {
  id: string;
  tag: string;
  type: string;
  typeLabel: string;
  description: string | null;
  manufacturer: string | null;
  manufactureYear: number | null;
  nr13Category: string | null;
  mawpBar: number | null;
  volumeLiters: number | null;
  fluidType: string | null;
  site: { id: string; name: string } | null;
  status: MonitorStatus;
  daysLeft: number | null;
  dueDate: string | null;
  lastLaudoDate: string | null;
  /** 0..1: quanto do ciclo do laudo já passou. */
  cycleUsed: number | null;
  laudoSource: "APP" | "BIBLIOTECA" | null;
  /** Arquivo do laudo vigente, se for da biblioteca e estiver liberado ao cliente. */
  laudoUrl: string | null;
  docsCount: number;
};

function statusFor(due: Date | null, now = Date.now()): { status: MonitorStatus; daysLeft: number | null } {
  if (!due) return { status: "SEM_DATA", daysLeft: null };
  const daysLeft = Math.ceil((due.getTime() - now) / DAY);
  return { status: daysLeft < 0 ? "VENCIDO" : daysLeft <= SOON_DAYS ? "PROXIMO" : "OK", daysLeft };
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

export async function getPortalClient(clientId: string) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { id: true, companyName: true, tradeName: true, city: true, state: true },
  });
  const logo = await prisma.clientDocument.findFirst({
    where: { clientId, originalName: { startsWith: CLIENT_LOGO_PREFIX } },
    orderBy: { createdAt: "desc" },
    select: { url: true },
  });
  return client ? { ...client, logoUrl: logo?.url ?? null } : null;
}

export async function getPortalEquipments(clientId: string): Promise<PortalEquipment[]> {
  const [equipments, visible] = await Promise.all([
    prisma.equipment.findMany({
      where: { clientId, active: true },
      include: {
        site: { select: { id: true, name: true } },
        inspections: {
          where: { status: "APROVADA" },
          orderBy: { approvedAt: "desc" },
          take: 1,
          select: { approvedAt: true },
        },
        documents: LIBRARY_LAUDOS_INCLUDE,
      },
      orderBy: { tag: "asc" },
    }),
    prisma.clientDocument.groupBy({ by: ["equipmentId"], where: visibleDocs(clientId), _count: { _all: true } }),
  ]);
  const visibleIds = new Set(
    (
      await prisma.clientDocument.findMany({ where: { ...visibleDocs(clientId), type: "LAUDO" }, select: { id: true } })
    ).map((d) => d.id),
  );
  const docsBy = new Map(visible.map((v) => [v.equipmentId, v._count._all]));
  const now = Date.now();

  return equipments.map((eq) => {
    const laudo = resolveLaudoVigente(eq.inspections[0]?.approvedAt, eq.documents, PERIODICITY_MONTHS);
    const { status, daysLeft } = statusFor(laudo.nextDueDate, now);
    let cycleUsed: number | null = null;
    if (laudo.lastApprovedAt && laudo.nextDueDate) {
      const span = laudo.nextDueDate.getTime() - laudo.lastApprovedAt.getTime();
      cycleUsed = span > 0 ? Math.min(1, Math.max(0, (now - laudo.lastApprovedAt.getTime()) / span)) : 1;
    }
    const lib = laudo.libraryLaudo;
    return {
      id: eq.id,
      tag: eq.tag,
      type: eq.type,
      typeLabel: EQUIPMENT_TYPE_LABEL[eq.type] || eq.type,
      description: eq.description,
      manufacturer: eq.manufacturer,
      manufactureYear: eq.manufactureYear,
      nr13Category: eq.nr13Category,
      mawpBar: eq.mawpBar,
      volumeLiters: eq.volumeLiters,
      fluidType: eq.fluidType,
      site: eq.site,
      status,
      daysLeft,
      dueDate: iso(laudo.nextDueDate),
      lastLaudoDate: iso(laudo.lastApprovedAt),
      cycleUsed,
      laudoSource: laudo.source,
      laudoUrl: lib && visibleIds.has(lib.id) ? lib.url : null,
      docsCount: docsBy.get(eq.id) ?? 0,
    };
  });
}

export function summarize(equipments: PortalEquipment[]) {
  const count = (s: MonitorStatus) => equipments.filter((e) => e.status === s).length;
  const total = equipments.length;
  const ok = count("OK");
  const soon = count("PROXIMO");
  const overdue = count("VENCIDO");
  const noData = count("SEM_DATA");
  // Índice de conformidade: em dia = 100%, vencendo = 75%, vencido/sem laudo = 0%.
  const score = total ? Math.round(((ok + soon * 0.75) / total) * 100) : 0;
  return { total, ok, soon, overdue, noData, score };
}

export type PortalDocument = {
  id: string;
  type: string;
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  equipment: { id: string; tag: string } | null;
  /** ART de frota: outros vasos cobertos pelo mesmo documento. */
  linkedEquipments: { id: string; tag: string }[];
  site: string | null;
  documentDate: string | null;
  validUntil: string | null;
  createdAt: string;
};

export async function getPortalDocuments(clientId: string, opts: { equipmentId?: string; take?: number } = {}): Promise<PortalDocument[]> {
  const docs = await prisma.clientDocument.findMany({
    where: {
      ...visibleDocs(clientId),
      ...(opts.equipmentId ? { OR: [{ equipmentId: opts.equipmentId }, { linkedEquipmentIds: { has: opts.equipmentId } }] } : {}),
    },
    include: { site: { select: { name: true } }, equipment: { select: { id: true, tag: true } } },
    orderBy: [{ documentDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: opts.take,
  });
  const linkedIds = Array.from(new Set(docs.flatMap((d) => d.linkedEquipmentIds || [])));
  const tags = new Map(
    linkedIds.length
      ? (await prisma.equipment.findMany({ where: { id: { in: linkedIds }, clientId, active: true }, select: { id: true, tag: true } })).map((e) => [e.id, e.tag])
      : [],
  );
  return docs.map((d) => ({
    id: d.id,
    type: d.type,
    name: d.originalName,
    url: d.url,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    equipment: d.equipment,
    linkedEquipments: (d.linkedEquipmentIds || []).filter((id) => tags.has(id) && id !== d.equipment?.id).map((id) => ({ id, tag: tags.get(id)! })),
    site: d.site?.name ?? null,
    documentDate: iso(d.documentDate),
    validUntil: iso(d.validUntil),
    createdAt: iso(d.createdAt)!,
  }));
}

/** Laudos emitidos pelo app (EngeServ) para o cliente. */
export async function getPortalAppReports(clientId: string, equipmentId?: string) {
  const reports = await prisma.technicalReport.findMany({
    where: { inspection: { equipment: { clientId, ...(equipmentId ? { id: equipmentId } : {}) } }, status: { in: ["APPROVED", "PUBLISHED"] } },
    include: { inspection: { select: { equipment: { select: { id: true, tag: true } } } } },
    orderBy: { inspectionDate: "desc" },
  });
  return reports.map((r) => ({
    id: r.id,
    number: r.reportNumber,
    status: String(r.status),
    equipment: r.inspection?.equipment ?? null,
    inspectionDate: iso(r.inspectionDate),
    expiresAt: iso(r.expiresAt),
  }));
}

export type PortalRecommendation = { id: string; tag: string; equipmentId: string; text: string; date: string | null; origin: "INSPECAO" | "LAUDO" };

function recText(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") {
    const t = v.trim();
    if (t.startsWith("[") || t.startsWith("{")) {
      try {
        return recText(JSON.parse(t));
      } catch {
        return t;
      }
    }
    return t;
  }
  if (Array.isArray(v)) return v.map(recText).filter(Boolean).join("\n");
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["text", "texto", "descricao", "description", "items", "itens", "recomendacoes"]) if (o[k]) return recText(o[k]);
  }
  return "";
}

export async function getPortalRecommendations(clientId: string, equipmentId?: string): Promise<PortalRecommendation[]> {
  const eqWhere = { clientId, ...(equipmentId ? { id: equipmentId } : {}) };
  const [inspections, reports] = await Promise.all([
    prisma.inspection.findMany({
      where: { equipment: eqWhere, recommendations: { notIn: ["", "[]"] } },
      select: { id: true, recommendations: true, updatedAt: true, equipment: { select: { id: true, tag: true } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.technicalReport.findMany({
      where: { inspection: { equipment: eqWhere } },
      select: { id: true, recommendations: true, updatedAt: true, inspection: { select: { equipment: { select: { id: true, tag: true } } } } },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
  ]);
  const out: PortalRecommendation[] = [];
  for (const r of reports) {
    const text = recText(r.recommendations);
    if (text && r.inspection?.equipment) out.push({ id: `L-${r.id}`, tag: r.inspection.equipment.tag, equipmentId: r.inspection.equipment.id, text, date: iso(r.updatedAt), origin: "LAUDO" });
  }
  const seen = new Set(out.map((o) => `${o.equipmentId}|${o.text}`));
  for (const i of inspections) {
    const text = recText(i.recommendations);
    if (text && !seen.has(`${i.equipment.id}|${text}`)) out.push({ id: `I-${i.id}`, tag: i.equipment.tag, equipmentId: i.equipment.id, text, date: iso(i.updatedAt), origin: "INSPECAO" });
  }
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

export async function getPortalSites(clientId: string) {
  return prisma.clientSite.findMany({
    where: { clientId, active: true },
    select: { id: true, name: true, address: true },
    orderBy: { name: "asc" },
  });
}
