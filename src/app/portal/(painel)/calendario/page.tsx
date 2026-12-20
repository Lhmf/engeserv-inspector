import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalEquipments } from "@/lib/portal-data";
import { FadeIn, Stagger, StaggerItem } from "@/components/portal/motion";
import { Card, daysText, EmptyState, formatDate, PageHeader, STATUS_STYLE, StatusPill } from "@/components/portal/kit";
import { MonthBars } from "@/components/portal/MonthBars";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export default async function PortalAgenda() {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const equipments = await getPortalEquipments(session.clientId);

  const overdue = equipments.filter((e) => e.status === "VENCIDO").sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const future = equipments.filter((e) => e.dueDate && e.status !== "VENCIDO").sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  const noData = equipments.filter((e) => !e.dueDate);

  // Próximos 12 meses (barras) e grupos por mês.
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { key, label: MONTHS[d.getMonth()].slice(0, 3), year: d.getFullYear(), count: future.filter((e) => e.dueDate!.startsWith(key)).length };
  });
  const groups = new Map<string, typeof future>();
  for (const e of future) {
    const key = e.dueDate!.slice(0, 7);
    groups.set(key, [...(groups.get(key) || []), e]);
  }

  return (
    <>
      <PageHeader eyebrow="Planejamento" title="Agenda de vencimentos" description="Quando vence o laudo de cada equipamento. Programe as próximas inspeções com antecedência." />
      {!equipments.length ? (
        <EmptyState icon={<CalendarClock className="h-6 w-6" />} title="Nada na agenda ainda" text="Os vencimentos aparecem aqui assim que houver laudos registrados." />
      ) : (
        <div className="space-y-6">
          <FadeIn>
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-slate-900">Próximos 12 meses</h2>
              <p className="text-sm text-slate-500">Quantidade de laudos que vencem em cada mês.</p>
              <MonthBars months={months} />
            </Card>
          </FadeIn>

          {overdue.length > 0 && (
            <FadeIn delay={0.05}>
              <section className="rounded-2xl bg-rose-50 p-5 ring-1 ring-rose-200 sm:p-6">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-rose-800">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Vencidos ({overdue.length})
                </h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {overdue.map((e) => (
                    <li key={e.id}>
                      <Link href={`/portal/equipamentos/${e.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3 ring-1 ring-rose-100 transition hover:ring-rose-300">
                        <span>
                          <span className="block font-semibold text-slate-900">{e.tag}</span>
                          <span className="block text-xs text-rose-700">{daysText(e.daysLeft)} · {formatDate(e.dueDate)}</span>
                        </span>
                        <StatusPill status={e.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            </FadeIn>
          )}

          <Stagger className="space-y-6">
            {Array.from(groups.entries()).map(([key, list]) => {
              const [y, mo] = key.split("-").map(Number);
              return (
                <StaggerItem key={key}>
                  <div className="flex gap-4">
                    <div className="w-16 shrink-0 pt-1 text-right sm:w-20">
                      <p className="text-sm font-bold capitalize text-slate-900">{MONTHS[mo - 1].slice(0, 3)}</p>
                      <p className="text-xs text-slate-400">{y}</p>
                    </div>
                    <div className="relative flex-1 border-l border-slate-200 pl-5">
                      <ul className="space-y-2">
                        {list.map((e) => (
                          <li key={e.id} className="relative">
                            <span className={cn("absolute -left-[27px] top-5 h-3 w-3 rounded-full ring-4 ring-slate-50", STATUS_STYLE[e.status].dot)} aria-hidden="true" />
                            <Link href={`/portal/equipamentos/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200/70 transition hover:ring-cyan-300">
                              <span>
                                <span className="block font-semibold text-slate-900">
                                  {e.tag} <span className="font-normal text-slate-500">· {e.typeLabel}</span>
                                </span>
                                <span className="block text-sm text-slate-500">
                                  {formatDate(e.dueDate)} · {daysText(e.daysLeft)}
                                  {e.site ? ` · ${e.site.name}` : ""}
                                </span>
                              </span>
                              <StatusPill status={e.status} />
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </Stagger>

          {noData.length > 0 && (
            <FadeIn delay={0.1}>
              <Card className="p-5 sm:p-6">
                <h2 className="text-lg font-semibold text-slate-900">Sem laudo registrado ({noData.length})</h2>
                <p className="text-sm text-slate-500">Esses equipamentos ainda não têm data de vencimento. Fale com a EngeServ para programar a inspeção.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {noData.map((e) => (
                    <Link key={e.id} href={`/portal/equipamentos/${e.id}`} className="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200">
                      {e.tag}
                    </Link>
                  ))}
                </div>
              </Card>
            </FadeIn>
          )}
        </div>
      )}
    </>
  );
}
