import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CalendarCheck2, Download, ClipboardCheck, ExternalLink, FileText, History, MapPin, ShieldCheck } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { getPortalAppReports, getPortalDocuments, getPortalEquipments, getPortalRecommendations } from "@/lib/portal-data";
import { DOCUMENT_TYPE_LABEL } from "@/lib/document-library";
import { CountUp, CycleBar, FadeIn, Stagger, StaggerItem } from "@/components/portal/motion";
import { Card, daysText, formatBytes, formatDate, STATUS_STYLE, StatusPill } from "@/components/portal/kit";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const num = (v: number | null | undefined, unit: string, digits = 2) =>
  v === null || v === undefined ? null : `${v.toLocaleString("pt-BR", { maximumFractionDigits: digits })} ${unit}`;

export default async function PortalEquipamento({ params }: { params: { id: string } }) {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const clientId = session.clientId;

  const eq = await prisma.equipment.findFirst({ where: { id: params.id, clientId, active: true } });
  if (!eq) notFound();
  const [all, documents, reports, recommendations] = await Promise.all([
    getPortalEquipments(clientId),
    getPortalDocuments(clientId, { equipmentId: eq.id }),
    getPortalAppReports(clientId, eq.id),
    getPortalRecommendations(clientId, eq.id),
  ]);
  const m = all.find((e) => e.id === eq.id)!;
  const st = STATUS_STYLE[m.status];

  const specs: Array<[string, string | number | null | undefined]> = [
    ["Tipo", m.typeLabel],
    ["Fabricante", eq.manufacturer],
    ["Ano de fabricação", eq.manufactureYear],
    ["Nº de série", eq.serialNumber],
    ["Código de projeto", eq.designCode],
    ["Categoria NR-13", eq.nr13Category],
    ["PMTA", num(eq.mawpBar, "bar")],
    ["Pressão de projeto", num(eq.designPressureBar, "bar")],
    ["Pressão de operação", num(eq.operatingPressureBar, "bar")],
    ["Temperatura de operação", num(eq.operatingTempC, "°C", 1)],
    ["Volume", num(eq.volumeLiters, "L", 0)],
    ["Fluido", [eq.fluidType, eq.fluidClass ? `classe ${eq.fluidClass}` : null].filter(Boolean).join(" · ") || null],
    ["Grupo de risco", eq.riskGroup],
    ["Orientação", eq.orientation],
  ];
  const filled = specs.filter(([, v]) => v !== null && v !== undefined && v !== "");

  // Histórico: laudos da biblioteca liberados + laudos emitidos no app.
  const history = [
    ...documents.filter((d) => d.type === "LAUDO").map((d) => ({ key: d.id, date: d.documentDate || d.createdAt, title: d.name, sub: d.validUntil ? `Válido até ${formatDate(d.validUntil)}` : "Laudo", url: d.url as string | null })),
    ...reports.map((r) => ({ key: r.id, date: r.inspectionDate, title: `Laudo EngeServ nº ${r.number}`, sub: r.expiresAt ? `Válido até ${formatDate(r.expiresAt)}` : "Laudo emitido", url: null as string | null })),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  return (
    <div className="space-y-6">
      <FadeIn>
        <Link href="/portal/equipamentos" className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Equipamentos
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">{m.typeLabel}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{eq.tag}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-slate-500">
              {eq.description && <span>{eq.description}</span>}
              {m.site && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {m.site.name}
                </span>
              )}
            </p>
          </div>
          <StatusPill status={m.status} className="text-sm" />
        </div>
      </FadeIn>

      {/* Situação do laudo */}
      <FadeIn delay={0.06}>
        <section className="relative overflow-hidden rounded-3xl bg-[#07111f] p-6 text-white sm:p-8">
          <div className={cn("pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full blur-3xl", m.status === "VENCIDO" ? "bg-rose-500/30" : m.status === "PROXIMO" ? "bg-amber-400/25" : m.status === "OK" ? "bg-emerald-500/25" : "bg-slate-500/25")} aria-hidden="true" />
          <div className="relative grid gap-6 md:grid-cols-[auto,1fr] md:items-center md:gap-10">
            <div>
              <p className="text-sm text-slate-300">{m.status === "VENCIDO" ? "Laudo vencido há" : m.status === "SEM_DATA" ? "Situação" : "Prazo restante"}</p>
              {m.daysLeft === null ? (
                <p className="mt-1 text-3xl font-bold">Sem laudo</p>
              ) : (
                <p className="mt-1 text-5xl font-bold tracking-tight">
                  <CountUp value={Math.abs(m.daysLeft)} /> <span className="text-xl font-medium text-slate-300">dias</span>
                </p>
              )}
            </div>
            <div>
              <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-slate-400">Último laudo</p>
                  <p className="mt-0.5 font-semibold">{formatDate(m.lastLaudoDate)}</p>
                </div>
                <div>
                  <p className="text-slate-400">Próxima inspeção</p>
                  <p className="mt-0.5 font-semibold">{formatDate(m.dueDate)}</p>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <p className="text-slate-400">Situação</p>
                  <p className="mt-0.5 font-semibold">{daysText(m.daysLeft)}</p>
                </div>
              </div>
              <div className="mt-5">
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <CycleBar used={m.cycleUsed} status={m.status} className="h-2 bg-transparent" />
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  {m.cycleUsed === null ? "Sem ciclo de laudo registrado." : `${Math.round(m.cycleUsed * 100)}% do prazo do laudo já passou.`}
                </p>
              </div>
              {m.laudoUrl && (
                <a href={m.laudoUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-slate-900 transition hover:bg-cyan-50">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" /> {m.status === "VENCIDO" ? "Abrir último laudo" : "Abrir laudo vigente"}
                </a>
              )}
            </div>
          </div>
        </section>
      </FadeIn>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Ficha técnica */}
        <FadeIn delay={0.1} className="lg:col-span-3">
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-slate-900">Ficha técnica</h2>
            {filled.length ? (
              <Stagger className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {filled.map(([k, v]) => (
                  <StaggerItem key={k} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/60">
                    <p className="text-xs text-slate-500">{k}</p>
                    <p className="mt-0.5 font-semibold text-slate-900">{String(v)}</p>
                  </StaggerItem>
                ))}
              </Stagger>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Dados técnicos ainda não cadastrados.</p>
            )}
          </Card>
        </FadeIn>

        {/* Histórico de laudos */}
        <FadeIn delay={0.14} className="lg:col-span-2">
          <Card className="h-full p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <History className="h-5 w-5 text-cyan-600" aria-hidden="true" /> Histórico de laudos
            </h2>
            {history.length ? (
              <ol className="relative mt-5 space-y-4 border-l border-slate-200 pl-5">
                {history.map((h, i) => (
                  <li key={h.key} className="relative">
                    <span className={cn("absolute -left-[26px] top-1 h-3 w-3 rounded-full ring-4 ring-white", i === 0 ? st.dot : "bg-slate-300")} aria-hidden="true" />
                    <p className="text-xs font-semibold text-slate-500">{formatDate(h.date)}</p>
                    {h.url ? (
                      <a href={h.url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 font-medium text-slate-900 hover:text-cyan-700">
                        <span className="truncate">{h.title}</span> <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    ) : (
                      <p className="mt-0.5 font-medium text-slate-900">{h.title}</p>
                    )}
                    <p className="text-xs text-slate-500">{h.sub}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Nenhum laudo disponível para este equipamento.</p>
            )}
          </Card>
        </FadeIn>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <FadeIn delay={0.18}>
          <Card className="h-full p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <FileText className="h-5 w-5 text-cyan-600" aria-hidden="true" /> Documentos ({documents.length})
            </h2>
            {documents.length ? (
              <ul className="mt-4 divide-y divide-slate-100">
                {documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-1">
                    <a href={d.url} target="_blank" rel="noreferrer" className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2.5 transition hover:bg-slate-50">
                      <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600">{DOCUMENT_TYPE_LABEL[d.type] || d.type}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{d.name}</span>
                      <span className="hidden shrink-0 text-xs text-slate-400 sm:inline">{formatDate(d.documentDate || d.createdAt)} · {formatBytes(d.sizeBytes)}</span>
                    </a>
                    <a href={`/api/portal/documentos/${d.id}/download`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-800" aria-label={`Baixar ${d.name}`} title="Baixar">
                      <Download className="h-4 w-4" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-slate-500">Nenhum documento liberado para este equipamento.</p>
            )}
          </Card>
        </FadeIn>
        <FadeIn delay={0.22}>
          <Card className="h-full p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-cyan-600" aria-hidden="true" /> Recomendações
            </h2>
            {recommendations.length ? (
              <ul className="mt-4 space-y-2.5">
                {recommendations.map((r) => (
                  <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
                    <p className="whitespace-pre-line text-sm text-slate-700">{r.text}</p>
                    <p className="mt-1 text-xs text-slate-400">{formatDate(r.date)}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-5 text-sm text-emerald-800">
                <CalendarCheck2 className="h-5 w-5" aria-hidden="true" /> Nenhuma recomendação registrada.
              </div>
            )}
          </Card>
        </FadeIn>
      </div>
    </div>
  );
}
