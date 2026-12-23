import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { CLIENT_LOGO_PREFIX } from "@/lib/client-logo";
import { ClientLogoPanel } from "./ClientLogoPanel";
import { ClientSitesPanel } from "./ClientSitesPanel";
import { ClientLocationPanel } from "./ClientLocationPanel";
import { ClientAddressPanel } from "./ClientAddressPanel";
import { ClientLibrarySection } from "./ClientLibrarySection";
import { ClientSubscriptionBadge } from "./ClientSubscriptionBadge";
import { ClientLaudosSummary, type LaudoSummaryRow } from "./ClientLaudosSummary";
import { getSession } from "@/lib/auth";
import { undatedLaudosWhere } from "@/lib/laudo-dates-server";
import { canDeleteRegistry } from "@/lib/delete-records";
import { DeleteButton } from "@/components/DeleteButton";

const status: Record<string, string> = { EM_ANDAMENTO: "Em andamento", AGUARDANDO_APROVACAO: "Aguardando aprovação", APROVADA: "Aprovada", REJEITADA: "Rejeitada" };

const notLogo = { NOT: { originalName: { startsWith: CLIENT_LOGO_PREFIX } } };

export default async function ClientDetailPage({ params }: { params: { id: string } }) {
  // Só os campos que a tela mostra: nada de JSON dos laudos nem a lista inteira de arquivos.
  const [client, session, typeCounts, laudoDocs, logoDocument, hiddenOnPortal, pendingDates] = await Promise.all([
    prisma.client.findUnique({
      where: { id: params.id },
      select: {
        id: true, companyName: true, cnpj: true, active: true, address: true, addressNumber: true, neighborhood: true, zipCode: true, city: true, state: true, latitude: true, longitude: true,
        sites: { orderBy: { name: "asc" }, select: { id: true, name: true, address: true, active: true } },
        equipments: {
          where: { active: true },
          orderBy: { tag: "asc" },
          select: {
            id: true, tag: true,
            site: { select: { id: true, name: true } },
            inspections: {
              orderBy: { startedAt: "desc" },
              select: { id: true, startedAt: true, status: true, technicalReport: { select: { id: true, reportNumber: true, inspectionDate: true } } },
            },
          },
        },
      },
    }),
    getSession(),
    prisma.clientDocument.groupBy({ by: ["type"], where: { clientId: params.id, ...notLogo }, _count: { _all: true }, _sum: { sizeBytes: true } }),
    prisma.clientDocument.findMany({
      where: { clientId: params.id, type: "LAUDO", ...notLogo },
      select: { id: true, originalName: true, url: true, documentDate: true, createdAt: true, validUntil: true, visibleToClient: true, equipment: { select: { id: true, tag: true } } },
      orderBy: [{ documentDate: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    }),
    prisma.clientDocument.findFirst({
      where: { clientId: params.id, originalName: { startsWith: CLIENT_LOGO_PREFIX } },
      orderBy: { createdAt: "desc" },
      select: { id: true, url: true, originalName: true, createdAt: true },
    }),
    // Laudos, ARTs e prontuários que o cliente ainda não vê no portal.
    prisma.clientDocument.count({ where: { clientId: params.id, type: { in: ["LAUDO", "ART", "PRONTUARIO"] }, visibleToClient: false, ...notLogo } }),
    // Laudos em PDF sem data/vencimento que o servidor ainda não leu.
    prisma.clientDocument.count({ where: undatedLaudosWhere(params.id) }),
  ]);
  if (!client || !client.active) notFound();

  const inspections = client.equipments.flatMap((equipment) => equipment.inspections.map((inspection) => ({ inspection, equipment })));
  const reports = inspections.filter(({ inspection }) => inspection.technicalReport).map(({ inspection, equipment }) => ({ report: inspection.technicalReport!, equipment }));
  const counts = Object.fromEntries(typeCounts.map((t) => [t.type, t._count._all]));
  const totalBytes = typeCounts.reduce((sum, t) => sum + (t._sum.sizeBytes || 0), 0);
  const documentCount = typeCounts.reduce((sum, t) => sum + t._count._all, 0);

  // Resumo de laudos: o mais recente de cada equipamento + os sem equipamento.
  const byEquipment = new Map<string, LaudoSummaryRow>();
  const unlinked: LaudoSummaryRow[] = [];
  for (const d of laudoDocs) {
    const row: LaudoSummaryRow = {
      id: d.id, tag: d.equipment?.tag || null, equipmentId: d.equipment?.id || null, name: d.originalName, url: d.url,
      date: (d.documentDate || d.createdAt).toISOString(), validUntil: d.validUntil ? d.validUntil.toISOString() : null, count: 1, visible: d.visibleToClient,
    };
    if (!d.equipment) { unlinked.push(row); continue; }
    const current = byEquipment.get(d.equipment.id);
    if (current) current.count++;
    else byEquipment.set(d.equipment.id, row);
  }
  const laudoRows = [
    ...Array.from(byEquipment.values()).sort((a, b) => (a.tag || "").localeCompare(b.tag || "", "pt-BR", { numeric: true })),
    ...unlinked,
  ];

  // Inspeções agrupadas por frente
  const inspectionsBySite = new Map<string, typeof inspections>();
  inspections.forEach((item) => {
    const key = (item.equipment.site?.id || "none") + "|" + (item.equipment.site?.name || "Sem frente definida");
    if (!inspectionsBySite.has(key)) inspectionsBySite.set(key, []);
    inspectionsBySite.get(key)!.push(item);
  });
  return <div className="space-y-6"><Link href="/clientes" className="text-sm font-medium text-navy hover:underline">← Clientes</Link><div className="flex flex-wrap items-start justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-800">{client.companyName}</h1><p className="mt-1 text-sm text-slate-500">CNPJ/CPF: {client.cnpj || "Não informado"}</p></div>{session && canDeleteRegistry(session.role) && <DeleteButton label="Excluir cliente" url={`/api/clientes/${client.id}`} redirectTo="/clientes" confirmText={inspections.length > 0 ? `Excluir o cliente ${client.companyName}?\n\nEle tem ${inspections.length} inspeção(ões). O cliente e os equipamentos dele saem das listas, mas as inspeções e laudos continuam guardados no histórico.` : `Excluir o cliente ${client.companyName}? Os equipamentos, frentes e documentos dele também serão apagados. Esta ação não pode ser desfeita.`} />}</div><div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[["Equipamentos", client.equipments.length], ["Inspeções", inspections.length], ["Laudos", laudoDocs.length + reports.length], ["Documentos", documentCount]].map(([label, count]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-800">{count}</p></div>)}</div>
      {session?.role === "ADMIN_MASTER" && <ClientSubscriptionBadge clientId={client.id} />}
      <ClientLaudosSummary
        clientId={client.id}
        rows={laudoRows}
        totalLaudos={laudoDocs.length}
        hiddenOnPortal={session?.role === "ADMIN_MASTER" || session?.role === "GESTOR" ? hiddenOnPortal : 0}
        canManage={session?.role === "ADMIN_MASTER" || session?.role === "GESTOR"}
        pendingDates={pendingDates}
        generated={reports.map(({ report, equipment }) => ({ id: report.id, reportNumber: report.reportNumber, tag: equipment.tag, date: report.inspectionDate.toISOString() }))}
      />
      <ClientLibrarySection
        clientId={client.id}
        counts={counts}
        totalBytes={totalBytes}
        equipments={client.equipments.map((e) => ({ id: e.id, tag: e.tag }))}
        sites={client.sites.map((s) => ({ id: s.id, name: s.name }))}
        canDeleteAny={session?.role === "ADMIN_MASTER" || session?.role === "GESTOR"}
        currentUserId={session?.userId || ""}
        isAdmin={session?.role === "ADMIN_MASTER"}
      />
      <ClientAddressPanel
        clientId={client.id}
        initial={{
          address: client.address || "",
          addressNumber: client.addressNumber || "",
          neighborhood: client.neighborhood || "",
          zipCode: client.zipCode || "",
          city: client.city || "",
          state: client.state || "",
        }}
      />
      <ClientLocationPanel
        clientId={client.id}
        initial={client.latitude !== null && client.longitude !== null ? { lat: client.latitude, lng: client.longitude } : null}
        address={[client.address, client.city, client.state].filter(Boolean).join(", ")}
      />
      <ClientSitesPanel
        clientId={client.id}
        initialSites={client.sites.map((s) => ({
          id: s.id,
          name: s.name,
          address: s.address,
          active: s.active,
        }))}
      />
<section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-slate-800">Inspeções e equipamentos</h2>
        <div className="mt-3 space-y-3">
          {inspections.length ? Array.from(inspectionsBySite.entries()).map(([key, siteInspections]) => {
            const [siteId, siteName] = key.split("|");
            return (
              <div key={key} className="space-y-2">
                <h3 className="text-sm font-medium text-slate-700 flex items-center gap-2">
                  <span className="h-5 w-5 text-navy">
                    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" className="w-4 h-4" aria-hidden="true">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </span>
                  {siteName}
                </h3>
                <div className="ml-6 space-y-2">
                  {siteInspections.map(({ inspection, equipment }) => (
                    <Link key={inspection.id} href={`/inspecoes/${inspection.id}`} className="block rounded-lg border border-slate-100 p-3 hover:bg-slate-50">
                      <p className="font-medium text-slate-800">{equipment.tag}</p>
                      <p className="text-sm text-slate-500">{new Date(inspection.startedAt).toLocaleDateString("pt-BR")} · {status[inspection.status]}</p>
                    </Link>
                  ))}
                </div>
              </div>
            );
          }) : <p className="text-sm text-slate-500">Nenhuma inspeção registrada.</p>}
        </div>
      </section>
      <ClientLogoPanel
        clientId={client.id}
        initialLogo={logoDocument ? { id: logoDocument.id, url: logoDocument.url, originalName: logoDocument.originalName, createdAt: logoDocument.createdAt.toISOString() } : null}
      />
</div>;
}
