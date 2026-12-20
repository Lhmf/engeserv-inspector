import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, FileText, Gauge, ShieldAlert, Sparkles } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalClient, getPortalDocuments, getPortalEquipments, getPortalRecommendations, summarize, SOON_DAYS } from "@/lib/portal-data";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-library";
import { CountUp, CycleBar, FadeIn, HealthRing, HoverCard, PulseDot, Stagger, StaggerItem } from "@/components/portal/motion";
import { Card, daysText, formatDate, STATUS_STYLE, StatusPill } from "@/components/portal/kit";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function greeting() {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { hour: "numeric", hour12: false, timeZone: "America/Sao_Paulo" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default async function PortalDashboard() {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const [client, equipments, documents, recommendations] = await Promise.all([
    getPortalClient(session.clientId),
    getPortalEquipments(session.clientId),
    getPortalDocuments(session.clientId, { take: 5 }),
    getPortalRecommendations(session.clientId),
  ]);
  const s = summarize(equipments);
  const upcoming = equipments
    .filter((e) => e.dueDate)
    .sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1))
    .slice(0, 6);
  const attention = equipments.filter((e) => e.status === "VENCIDO" || e.status === "SEM_DATA");
  const name = client?.tradeName || client?.companyName || session.name;
  const todayRaw = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(new Date());
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1);

  const kpis = [
    { label: "Equipamentos monitorados", value: s.total, icon: Gauge, tone: "text-cyan-600 bg-cyan-50", href: "/portal/equipamentos" },
    { label: "Em dia", value: s.ok, icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50", href: "/portal/equipamentos?status=OK" },
    { label: `Vencem em ${SOON_DAYS} dias`, value: s.soon, icon: CalendarClock, tone: "text-amber-600 bg-amber-50", href: "/portal/equipamentos?status=PROXIMO" },
    { label: "Vencidos ou sem laudo", value: s.overdue + s.noData, icon: ShieldAlert, tone: "text-rose-600 bg-rose-50", href: "/portal/equipamentos?status=VENCIDO" },
  ];

  return (
    <div className="space-y-6">
      {/* Destaque: índice de conformidade */}
      <FadeIn>
        <section className="relative overflow-hidden rounded-3xl bg-[#07111f] px-6 py-7 text-white shadow-xl shadow-slate-900/10 sm:px-10 sm:py-9">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/25 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-blue-600/25 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" aria-hidden="true" />
          <div className="relative flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-cyan-200">
                <span className="inline-flex items-center gap-2">
                  <PulseDot className="text-emerald-400" /> Monitorando {s.total} equipamento{s.total === 1 ? "" : "s"}
                </span>
                <span className="text-cyan-200/60">{today}</span>
              </p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                {greeting()}, {name}
              </h1>
              <p className="mt-3 text-base text-slate-300">
                {s.total === 0
                  ? "Seus equipamentos aparecem aqui assim que a EngeServ concluir o cadastro."
                  : s.overdue + s.noData === 0 && s.soon === 0
                    ? "Tudo em dia. Nenhum laudo vencido ou vencendo nos próximos meses."
                    : `${s.overdue ? `${s.overdue} vencido${s.overdue > 1 ? "s" : ""}` : ""}${s.overdue && s.soon ? " e " : ""}${s.soon ? `${s.soon} vencendo em até ${SOON_DAYS} dias` : ""}${!s.overdue && !s.soon ? `${s.noData} sem laudo registrado` : ""}. Veja abaixo o que precisa de atenção.`}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/portal/calendario" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 shadow-lg shadow-cyan-500/10 transition hover:bg-cyan-50">
                  Ver agenda de vencimentos <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link href="/portal/documentos" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-white ring-1 ring-white/20 transition hover:bg-white/10">
                  Documentos
                </Link>
              </div>
            </div>
            <div className="flex items-center gap-6 self-center md:self-auto">
              <HealthRing value={s.score} />
              <ul className="hidden space-y-2.5 text-sm sm:block">
                {(["OK", "PROXIMO", "VENCIDO", "SEM_DATA"] as const).map((k) => (
                  <li key={k} className="flex items-center gap-2.5 text-slate-300">
                    <span className={cn("h-2.5 w-2.5 rounded-full", STATUS_STYLE[k].dot)} aria-hidden="true" />
                    <span className="w-28">{STATUS_STYLE[k].label}</span>
                    <span className="font-semibold tabular-nums text-white">{k === "OK" ? s.ok : k === "PROXIMO" ? s.soon : k === "VENCIDO" ? s.overdue : s.noData}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </FadeIn>

      {/* Indicadores */}
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpis.map((k) => (
          <StaggerItem key={k.label}>
            <HoverCard>
              <Link href={k.href} className="block">
                <Card className="p-4 transition hover:ring-cyan-300/60 sm:p-5">
                  <div className={cn("inline-flex rounded-xl p-2", k.tone)}>
                    <k.icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                    <CountUp value={k.value} />
                  </p>
                  <p className="mt-0.5 text-sm text-slate-500">{k.label}</p>
                </Card>
              </Link>
            </HoverCard>
          </StaggerItem>
        ))}
      </Stagger>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Próximos vencimentos */}
        <FadeIn delay={0.1} className="lg:col-span-3">
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <h2 className="text-lg font-semibold text-slate-900">Próximos vencimentos</h2>
              <Link href="/portal/calendario" className="text-sm font-semibold text-cyan-700 hover:text-cyan-900">
                Agenda completa
              </Link>
            </div>
            {upcoming.length ? (
              <ol className="relative mt-5 space-y-1 border-l border-slate-200 pl-6">
                {upcoming.map((e) => (
                  <li key={e.id} className="relative">
                    <span className={cn("absolute -left-[31px] top-4 h-3 w-3 rounded-full ring-4 ring-white", STATUS_STYLE[e.status].dot)} aria-hidden="true" />
                    <Link href={`/portal/equipamentos/${e.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 transition hover:bg-slate-50">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {e.tag} <span className="font-normal text-slate-500">· {e.typeLabel}</span>
                        </p>
                        <p className="text-sm text-slate-500">
                          {formatDate(e.dueDate)} · {daysText(e.daysLeft)}
                        </p>
                      </div>
                      <StatusPill status={e.status} />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-6 text-sm text-slate-500">Nenhum vencimento registrado ainda.</p>
            )}
          </Card>
        </FadeIn>

        {/* Atenção */}
        <FadeIn delay={0.16} className="lg:col-span-2">
          <Card className="h-full p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <AlertTriangle className="h-5 w-5 text-rose-500" aria-hidden="true" /> Precisa de atenção
            </h2>
            {attention.length ? (
              <ul className="mt-4 space-y-2">
                {attention.slice(0, 6).map((e) => (
                  <li key={e.id}>
                    <Link href={`/portal/equipamentos/${e.id}`} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70 transition hover:bg-white hover:ring-rose-200">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{e.tag}</p>
                        <p className="truncate text-xs text-slate-500">{e.status === "VENCIDO" ? daysText(e.daysLeft) : "Nenhum laudo registrado"}</p>
                      </div>
                      <StatusPill status={e.status} />
                    </Link>
                  </li>
                ))}
                {attention.length > 6 && (
                  <li>
                    <Link href="/portal/equipamentos?status=VENCIDO" className="text-sm font-semibold text-cyan-700">
                      + {attention.length - 6} outro(s)
                    </Link>
                  </li>
                )}
              </ul>
            ) : (
              <div className="mt-6 flex flex-col items-center rounded-2xl bg-emerald-50 px-4 py-8 text-center">
                <CheckCircle2 className="h-8 w-8 text-emerald-500" aria-hidden="true" />
                <p className="mt-2 font-semibold text-emerald-800">Nada vencido</p>
                <p className="text-sm text-emerald-700/80">Todos os equipamentos com laudo válido.</p>
              </div>
            )}
          </Card>
        </FadeIn>
      </div>

      {/* Mapa de status */}
      {equipments.length > 0 && (
        <FadeIn delay={0.2}>
          <Card className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-slate-900">Mapa de status</h2>
              <p className="text-sm text-slate-500">Cada bloco é um equipamento. A barra mostra quanto do prazo do laudo já passou.</p>
            </div>
            <Stagger className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
              {equipments.map((e) => (
                <StaggerItem key={e.id}>
                  <HoverCard>
                    <Link
                      href={`/portal/equipamentos/${e.id}`}
                      className={cn("block rounded-2xl bg-gradient-to-br to-white p-3 ring-1 ring-slate-200/80 transition hover:ring-cyan-300", STATUS_STYLE[e.status].soft)}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <p className="truncate text-sm font-bold text-slate-900">{e.tag}</p>
                        <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", STATUS_STYLE[e.status].dot)} aria-hidden="true" />
                      </div>
                      <p className="truncate text-xs text-slate-500">{e.site?.name || e.typeLabel}</p>
                      <CycleBar used={e.cycleUsed} status={e.status} className="mt-3" />
                      <p className={cn("mt-1.5 text-[11px] font-medium", STATUS_STYLE[e.status].text)}>{e.dueDate ? formatDate(e.dueDate) : "Sem laudo"}</p>
                    </Link>
                  </HoverCard>
                </StaggerItem>
              ))}
            </Stagger>
          </Card>
        </FadeIn>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <FadeIn delay={0.24}>
          <Card className="h-full p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Documentos recentes</h2>
              <Link href="/portal/documentos" className="text-sm font-semibold text-cyan-700 hover:text-cyan-900">
                Ver todos
              </Link>
            </div>
            {documents.length ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {documents.map((d) => (
                  <li key={d.id}>
                    <a href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50">
                      <span className="rounded-xl bg-cyan-50 p-2 text-cyan-700">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{d.name}</span>
                        <span className="block text-xs text-slate-500">
                          {DOCUMENT_TYPE_LABEL[d.type] || d.type}
                          {d.equipment ? ` · ${d.equipment.tag}` : ""} · {formatDate(d.documentDate || d.createdAt)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-6 text-sm text-slate-500">A EngeServ ainda não liberou documentos para você.</p>
            )}
          </Card>
        </FadeIn>
        <FadeIn delay={0.28}>
          <Card className="h-full p-5 sm:p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Recomendações técnicas</h2>
              <Link href="/portal/recomendacoes" className="text-sm font-semibold text-cyan-700 hover:text-cyan-900">
                Ver todas
              </Link>
            </div>
            {recommendations.length ? (
              <ul className="mt-4 space-y-2.5">
                {recommendations.slice(0, 4).map((r) => (
                  <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
                    <p className="text-xs font-semibold text-cyan-700">{r.tag}</p>
                    <p className="line-clamp-2 text-sm text-slate-700">{r.text}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-6 flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-5 text-sm text-slate-500">
                <Sparkles className="h-5 w-5 text-cyan-600" aria-hidden="true" /> Nenhuma recomendação pendente.
              </div>
            )}
          </Card>
        </FadeIn>
      </div>
    </div>
  );
}
