"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Box,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FileOutput,
  FileText,
  Phone,
  Plus,
  Ruler,
  XCircle,
} from "lucide-react";
import { cn, getStatusColor } from "@/lib/utils";
import { ClientsMap, type ClientPin } from "@/components/map/ClientsMap";

const DonutChart = dynamic(() => import("@/components/Charts/DonutChart").then((m) => m.DonutChart), {
  ssr: false,
  loading: () => <div className="h-52 w-52 animate-pulse rounded-full bg-slate-100" />,
});
const LineChartComponent = dynamic(() => import("@/components/Charts/LineChart").then((m) => m.LineChartComponent), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-lg bg-slate-100" />,
});

export interface DueItem {
  equipmentId: string;
  tag: string;
  description: string | null;
  clientId: string;
  clientName: string;
  contactName: string | null;
  contactPhone: string | null;
  status: "VENCIDO" | "PROXIMO" | "OK" | "SEM_DATA";
  nextDueDate: string | null;
  daysLeft: number | null;
  reportId: string | null;
  reportNumber: string | null;
}

export type MapClient = ClientPin;

export interface DashboardData {
  userName: string;
  generatedAt: string;
  kpis: {
    clients: number;
    clientsOnMap: number;
    vessels: number;
    vesselsValid: number;
    vencidos: number;
    proximos: number;
    semLaudo: number;
    publishedReports: number;
  };
  queue: { waiting: number; inProgress: number; ready: number; openReports: number; rejected: number; critical: number };
  statusData: Array<{ name: string; value: number; color: string }>;
  monthly: Array<{ name: string; iniciadas: number; aprovadas: number }>;
  nextDue: DueItem | null;
  agenda: DueItem[];
  mapClients: MapClient[];
  clientsWithoutLocation: Array<{ id: string; name: string }>;
  critical: Array<{ id: string; tag: string; clientName: string; minMeasured: number; minAllowed: number; margin: number }>;
  recent: Array<{ id: string; status: string; tag: string; clientName: string; inspector: string; updatedAt: string }>;
}

const STATUS_LABEL: Record<string, string> = {
  EM_ANDAMENTO: "Em andamento",
  AGUARDANDO_APROVACAO: "Aguardando aprovação",
  APROVADA: "Aprovada",
  REJEITADA: "Rejeitada",
};

const fmtDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");

function daysText(d: DueItem) {
  if (d.daysLeft === null) return "sem data";
  if (d.daysLeft < 0) return `vencido há ${Math.abs(d.daysLeft)} dia(s)`;
  if (d.daysLeft === 0) return "vence hoje";
  return `vence em ${d.daysLeft} dia(s)`;
}

const card = "rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#141e34]";

export function DashboardClient({ data }: { data: DashboardData }) {
  const { kpis, queue } = data;
  const hour = new Date(data.generatedAt).getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-sm font-medium text-slate-500">
            {new Date(data.generatedAt).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" })}
          </p>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-slate-100">
            {greeting}{data.userName ? `, ${data.userName}` : ""}
          </h1>
          <p className="mt-1 text-sm text-slate-500">Central de operações da EngeServ: vencimentos, aprovações e clientes.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <QuickAction href="/inspecoes/novo" icon={ClipboardCheck} label="Nova inspeção" primary />
          <QuickAction href="/clientes/novo" icon={Building2} label="Novo cliente" />
          <QuickAction href="/equipamentos/novo" icon={Box} label="Novo vaso" />
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi href="/clientes" icon={Building2} tone="blue" title="Clientes ativos" value={kpis.clients} sub={`${kpis.clientsOnMap} no mapa`} />
        <Kpi
          href="/equipamentos"
          icon={Box}
          tone="emerald"
          title="Vasos cadastrados"
          value={kpis.vessels}
          sub={`${kpis.vesselsValid} com laudo vigente`}
        />
        <Kpi
          href="/validades"
          icon={CalendarClock}
          tone={kpis.vencidos > 0 ? "rose" : kpis.proximos > 0 ? "amber" : "emerald"}
          title="Laudos vencidos"
          value={kpis.vencidos}
          sub={`${kpis.proximos} vencem em 30 dias · ${kpis.semLaudo} sem laudo`}
          alert={kpis.vencidos > 0}
        />
        <Kpi
          href="/aprovacoes"
          icon={BadgeCheck}
          tone={queue.waiting > 0 ? "amber" : "violet"}
          title="Aguardando aprovação"
          value={queue.waiting}
          sub={`${queue.openReports} laudo(s) em revisão · ${kpis.publishedReports} publicados`}
          alert={queue.waiting > 0}
        />
      </div>

      {/* Próximo vencimento + fila de trabalho */}
      <div className="grid gap-6 lg:grid-cols-5">
        <NextDueCard item={data.nextDue} semLaudo={kpis.semLaudo} />
        <WorkQueue queue={queue} />
      </div>

      {/* Mapa */}
      <ClientsMap clients={data.mapClients} withoutLocation={data.clientsWithoutLocation} />

      {/* Agenda + status */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className={cn(card, "lg:col-span-3")}>
          <header className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-800">
            <h2 className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
              <CalendarClock className="h-5 w-5 text-navy" /> Agenda de vencimentos
            </h2>
            <Link href="/validades" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-navy hover:underline">
              Ver validades <ArrowRight className="h-4 w-4" />
            </Link>
          </header>
          {data.agenda.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">Nenhum laudo aprovado com data de vencimento ainda.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.agenda.map((d) => (
                <li key={d.equipmentId} className="flex items-center gap-3 px-4 py-3">
                  <DueChip item={d} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                      {d.tag} <span className="font-normal text-slate-500">· {d.clientName}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {fmtDate(d.nextDueDate)} · {daysText(d)}
                      {d.reportNumber ? ` · laudo ${d.reportNumber}` : ""}
                    </p>
                  </div>
                  <Link href={`/validades/${d.clientId}`} className="text-xs font-medium text-navy hover:underline">
                    Cliente
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cn(card, "p-4 lg:col-span-2")}>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">Inspeções por status</h2>
          {data.statusData.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Nenhuma inspeção ainda.</p>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
              <DonutChart data={data.statusData} centerLabel="inspeções" />
              <ul className="w-full space-y-2 text-sm">
                {data.statusData.map((s) => (
                  <li key={s.name} className="flex items-center gap-2">
                    <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="flex-1 text-slate-600 dark:text-slate-300">{s.name}</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-100">{s.value}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* Produção + recentes */}
      <div className="grid gap-6 lg:grid-cols-5">
        <section className={cn(card, "p-4 lg:col-span-3")}>
          <h2 className="font-semibold text-slate-800 dark:text-slate-100">Inspeções nos últimos 6 meses</h2>
          <div className="mt-3 h-64">
            <LineChartComponent
              data={data.monthly}
              lines={[
                { dataKey: "iniciadas", name: "Iniciadas", color: "#1e3a5f", strokeWidth: 3 },
                { dataKey: "aprovadas", name: "Aprovadas", color: "#10b981", strokeWidth: 2 },
              ]}
              height={256}
              showLegend
            />
          </div>
        </section>

        <section className={cn(card, "lg:col-span-2")}>
          <header className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-800">
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">Movimentação recente</h2>
            <Link href="/inspecoes" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-navy hover:underline">
              Inspeções <ArrowRight className="h-4 w-4" />
            </Link>
          </header>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.recent.map((r) => {
              const c = getStatusColor(r.status);
              return (
                <li key={r.id}>
                  <Link href={`/inspecoes/${r.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <span className={cn("h-2.5 w-2.5 flex-shrink-0 rounded-full", c.dot)} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                        {r.tag} <span className="font-normal text-slate-500">· {r.clientName}</span>
                      </p>
                      <p className="text-xs text-slate-500">
                        {STATUS_LABEL[r.status] || r.status} · {r.inspector} · {new Date(r.updatedAt).toLocaleDateString("pt-BR")}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
            {data.recent.length === 0 && <li className="p-6 text-sm text-slate-500">Nada por aqui ainda.</li>}
          </ul>
        </section>
      </div>

      {data.critical.length > 0 && (
        <section className={cn(card, "overflow-hidden")}>
          <header className="flex items-center gap-2 border-b border-slate-100 p-4 dark:border-slate-800">
            <Ruler className="h-5 w-5 text-rose-500" />
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">Espessura perto do mínimo</h2>
            <span className="text-xs text-slate-500">menor medição da última inspeção com margem abaixo de 20%</span>
          </header>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.critical.map((c) => (
              <li key={c.id}>
                <Link href={`/equipamentos/${c.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{c.tag}</span>
                  <span className="text-slate-500">{c.clientName}</span>
                  <span className="ml-auto text-slate-600">
                    {c.minMeasured.toFixed(2)} mm medido / {c.minAllowed.toFixed(2)} mm mínimo
                  </span>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", c.margin <= 0 ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800")}>
                    {c.margin <= 0 ? "abaixo do mínimo" : `margem ${c.margin.toFixed(0)}%`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ----------------------------------------------------------------

const TONES = {
  blue: "bg-blue-50 text-blue-600",
  emerald: "bg-emerald-50 text-emerald-600",
  amber: "bg-amber-50 text-amber-600",
  rose: "bg-rose-50 text-rose-600",
  violet: "bg-violet-50 text-violet-600",
};

function Kpi({
  href,
  icon: Icon,
  tone,
  title,
  value,
  sub,
  alert,
}: {
  href: string;
  icon: React.ElementType;
  tone: keyof typeof TONES;
  title: string;
  value: number;
  sub: string;
  alert?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        card,
        "group p-4 transition-all hover:-translate-y-0.5 hover:shadow-md sm:p-5",
        alert && tone === "rose" && "border-rose-300 ring-1 ring-rose-200",
        alert && tone === "amber" && "border-amber-300 ring-1 ring-amber-200"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
        <div className={cn("rounded-lg p-2", TONES[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <p className="mt-1 text-3xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
      <p className="mt-1 text-xs text-slate-500 sm:text-sm">{sub}</p>
    </Link>
  );
}

function QuickAction({ href, icon: Icon, label, primary }: { href: string; icon: React.ElementType; label: string; primary?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors",
        primary ? "bg-navy text-white hover:bg-navy/90" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-transparent dark:text-slate-200"
      )}
    >
      <Plus className="h-4 w-4" />
      <Icon className="h-4 w-4" />
      {label}
    </Link>
  );
}

function DueChip({ item }: { item: DueItem }) {
  const overdue = item.status === "VENCIDO";
  const soon = item.status === "PROXIMO";
  return (
    <div
      className={cn(
        "flex h-12 w-14 flex-shrink-0 flex-col items-center justify-center rounded-lg text-center leading-none",
        overdue ? "bg-rose-100 text-rose-700" : soon ? "bg-amber-100 text-amber-800" : "bg-emerald-50 text-emerald-700"
      )}
    >
      <span className="text-base font-bold">{item.daysLeft === null ? "—" : Math.abs(item.daysLeft)}</span>
      <span className="mt-0.5 text-[10px] font-medium">{overdue ? "dias atr." : "dias"}</span>
    </div>
  );
}

function NextDueCard({ item, semLaudo }: { item: DueItem | null; semLaudo: number }) {
  if (!item) {
    return (
      <section className={cn(card, "flex flex-col justify-center p-6 lg:col-span-3")}>
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-8 w-8 text-emerald-500" />
          <div>
            <h2 className="font-semibold text-slate-800 dark:text-slate-100">Nenhum vencimento para acompanhar</h2>
            <p className="text-sm text-slate-500">
              Os vencimentos aparecem aqui quando houver laudos aprovados.
              {semLaudo > 0 && ` ${semLaudo} vaso(s) ainda não têm laudo no sistema.`}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const overdue = item.status === "VENCIDO";
  const soon = item.status === "PROXIMO";
  const tone = overdue
    ? { box: "border-rose-300 bg-gradient-to-br from-rose-50 to-white", badge: "bg-rose-600", text: "text-rose-700" }
    : soon
      ? { box: "border-amber-300 bg-gradient-to-br from-amber-50 to-white", badge: "bg-amber-500", text: "text-amber-700" }
      : { box: "border-sky-200 bg-gradient-to-br from-sky-50 to-white", badge: "bg-navy", text: "text-navy" };
  const date = fmtDate(item.nextDueDate);

  const steps = [
    {
      title: overdue ? "Avise o cliente que o vaso está sem laudo válido" : "Agende a inspeção periódica com o cliente",
      text: `${item.contactName ? `Fale com ${item.contactName}` : "Entre em contato com o cliente"}${item.contactPhone ? ` (${item.contactPhone})` : ""} e marque a visita ${overdue ? "o quanto antes" : `antes de ${date}`}.`,
    },
    {
      title: "Confira a ficha do vaso",
      text: "Dados de placa, válvula de segurança e manômetro: veja se os certificados de calibração estão em dia.",
      href: `/equipamentos/${item.equipmentId}/editar`,
      cta: "Abrir ficha",
    },
    {
      title: "Faça a inspeção pelo app",
      text: "Fotos, medições de espessura e envio para aprovação no próprio local.",
      href: `/inspecoes/novo?clientId=${item.clientId}&equipmentId=${item.equipmentId}`,
      cta: "Iniciar inspeção",
    },
    {
      title: "Aprove e publique o novo laudo",
      text: "A aprovação gera o laudo; publicado, a validade é renovada por mais 12 meses.",
    },
  ];

  return (
    <section className={cn("rounded-xl border-2 p-5 shadow-sm lg:col-span-3", tone.box)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-white", tone.badge)}>
            {overdue ? <XCircle className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {overdue ? "Laudo vencido" : "Próximo vencimento"}
          </span>
          <h2 className="mt-2 text-xl font-bold text-slate-900">
            {item.tag}
            {item.description && <span className="font-normal text-slate-500"> · {item.description}</span>}
          </h2>
          <p className="text-sm text-slate-600">{item.clientName}</p>
        </div>
        <div className="text-right">
          <p className={cn("text-3xl font-extrabold", tone.text)}>
            {item.daysLeft === null ? "—" : Math.abs(item.daysLeft)}
            <span className="ml-1 text-sm font-semibold">dia(s)</span>
          </p>
          <p className="text-xs text-slate-500">{overdue ? `venceu em ${date}` : `vence em ${date}`}</p>
          {item.reportNumber && <p className="text-xs text-slate-500">laudo {item.reportNumber}</p>}
        </div>
      </div>

      <p className="mt-3 text-sm font-semibold text-slate-700">O que fazer:</p>
      <ol className="mt-2 grid gap-2 sm:grid-cols-2">
        {steps.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-lg bg-white/80 p-3 ring-1 ring-slate-200/70">
            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-800">{s.title}</p>
              <p className="text-xs text-slate-600">{s.text}</p>
              {s.href && (
                <Link href={s.href} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-navy hover:underline">
                  {s.cta} <ArrowRight className="h-3 w-3" />
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href={`/inspecoes/novo?clientId=${item.clientId}&equipmentId=${item.equipmentId}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white hover:bg-navy/90"
        >
          <ClipboardCheck className="h-4 w-4" /> Iniciar inspeção
        </Link>
        {item.contactPhone && (
          <a
            href={`tel:${item.contactPhone.replace(/[^\d+]/g, "")}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Phone className="h-4 w-4" /> Ligar
          </a>
        )}
        <Link
          href={`/validades/${item.clientId}`}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <CalendarClock className="h-4 w-4" /> Validades do cliente
        </Link>
      </div>
    </section>
  );
}

function WorkQueue({ queue }: { queue: DashboardData["queue"] }) {
  const rows = [
    { n: queue.waiting, label: "Inspeções aguardando aprovação", hint: "Aprovar gera o laudo", href: "/aprovacoes", icon: BadgeCheck, tone: "amber" as const },
    { n: queue.ready, label: "Aprovadas sem laudo", hint: "Gerar o laudo", href: "/aprovacoes", icon: FileOutput, tone: "emerald" as const },
    { n: queue.openReports, label: "Laudos em revisão", hint: "Revisar, assinar e publicar", href: "/aprovacoes", icon: FileText, tone: "blue" as const },
    { n: queue.inProgress, label: "Inspeções em campo", hint: "Em andamento", href: "/inspecoes", icon: ClipboardList, tone: "violet" as const },
    { n: queue.rejected, label: "Rejeitadas", hint: "Corrigir e reenviar", href: "/aprovacoes", icon: XCircle, tone: "rose" as const },
    { n: queue.critical, label: "Espessura perto do mínimo", hint: "Avaliar com o engenheiro", href: "/equipamentos", icon: Ruler, tone: "rose" as const },
  ];
  const pending = rows.reduce((s, r) => s + r.n, 0);
  return (
    <section className={cn(card, "lg:col-span-2")}>
      <header className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-slate-800">
        <h2 className="font-semibold text-slate-800 dark:text-slate-100">Fila de trabalho</h2>
        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", pending ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700")}>
          {pending ? `${pending} item(ns)` : "tudo em dia"}
        </span>
      </header>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className={cn("flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50", !r.n && "opacity-50")}>
              <div className={cn("rounded-lg p-2", TONES[r.tone])}>
                <r.icon className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{r.label}</p>
                <p className="text-xs text-slate-500">{r.hint}</p>
              </div>
              <span className="text-lg font-bold text-slate-800 dark:text-slate-100">{r.n}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
