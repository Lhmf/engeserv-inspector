import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, MapPin } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalEquipments, getPortalSites, summarize } from "@/lib/portal-data";
import { HoverCard, Stagger, StaggerItem } from "@/components/portal/motion";
import { Card, EmptyState, PageHeader, STATUS_STYLE } from "@/components/portal/kit";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function PortalUnidades() {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const [sites, equipments] = await Promise.all([getPortalSites(session.clientId), getPortalEquipments(session.clientId)]);
  const groups = [
    ...sites.map((s) => ({ id: s.id, name: s.name, address: s.address, list: equipments.filter((e) => e.site?.id === s.id) })),
    { id: "-", name: "Sem unidade definida", address: null as string | null, list: equipments.filter((e) => !e.site) },
  ].filter((g) => g.id !== "-" || g.list.length);

  return (
    <>
      <PageHeader eyebrow="Operação" title="Unidades" description="Seus locais e frentes de trabalho, com a situação dos equipamentos de cada um." />
      {!groups.length ? (
        <EmptyState icon={<Building2 className="h-6 w-6" />} title="Nenhuma unidade cadastrada" />
      ) : (
        <Stagger className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => {
            const s = summarize(g.list);
            return (
              <StaggerItem key={g.id}>
                <HoverCard>
                  <Card className="h-full p-5">
                    <div className="flex items-start gap-3">
                      <span className="rounded-xl bg-cyan-50 p-2.5 text-cyan-700">
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900">{g.name}</p>
                        {g.address && (
                          <p className="mt-0.5 flex items-start gap-1 text-xs text-slate-500">
                            <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> {g.address}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-slate-100" aria-label={`${s.ok} em dia, ${s.soon} vencendo, ${s.overdue} vencidos, ${s.noData} sem laudo`}>
                      {(["OK", "PROXIMO", "VENCIDO", "SEM_DATA"] as const).map((k) => {
                        const n = k === "OK" ? s.ok : k === "PROXIMO" ? s.soon : k === "VENCIDO" ? s.overdue : s.noData;
                        return n ? <span key={k} className={cn("h-full", STATUS_STYLE[k].dot)} style={{ width: `${(n / s.total) * 100}%` }} /> : null;
                      })}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {s.total} equipamento(s) · {s.ok} em dia{s.soon ? ` · ${s.soon} vencendo` : ""}
                      {s.overdue ? ` · ${s.overdue} vencido(s)` : ""}
                    </p>
                    {g.list.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {g.list.map((e) => (
                          <Link key={e.id} href={`/portal/equipamentos/${e.id}`} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200">
                            <span className={cn("h-1.5 w-1.5 rounded-full", STATUS_STYLE[e.status].dot)} aria-hidden="true" />
                            {e.tag}
                          </Link>
                        ))}
                      </div>
                    )}
                  </Card>
                </HoverCard>
              </StaggerItem>
            );
          })}
        </Stagger>
      )}
    </>
  );
}
