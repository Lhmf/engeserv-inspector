"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileOutput,
  FileText,
  Loader2,
  Pencil,
  Ruler,
  XCircle,
} from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { approveAndGenerate, fetchApprovals, generateReport, rejectWithPrompt, type GenerateResult } from "@/lib/approval-actions";

interface InspectionItem {
  id: string;
  type: string;
  completedAt: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  equipmentId: string;
  tag: string;
  description: string | null;
  clientName: string;
  inspectorName: string;
  photos: number;
  measurements: number;
  reportId: string | null;
}

interface ReportItem {
  id: string;
  reportNumber: string;
  status: string;
  updatedAt: string;
  inspectionId: string;
  tag: string;
  clientName: string;
}

interface Data {
  canApprove: boolean;
  waiting: InspectionItem[];
  ready: InspectionItem[];
  rejected: InspectionItem[];
  reports: ReportItem[];
}

const REPORT_STATUS: Record<string, { label: string; next: string; cls: string }> = {
  DRAFT: { label: "Rascunho", next: "Revisar o laudo e enviar para revisão", cls: "bg-slate-100 text-slate-700" },
  UNDER_REVIEW: { label: "Em revisão", next: "Conferir e aprovar o laudo", cls: "bg-amber-100 text-amber-800" },
  APPROVED: { label: "Aprovado", next: "Assinar e publicar para o cliente", cls: "bg-blue-100 text-blue-800" },
};

const TYPE_LABEL: Record<string, string> = { INICIAL: "Inicial", PERIODICA: "Periódica", EXTRAORDINARIA: "Extraordinária" };

export default function AprovacoesPage() {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<(GenerateResult & { tag: string }) | null>(null);

  async function load() {
    setLoading(true);
    const d = await fetchApprovals(true);
    setData(d);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function run(id: string, tag: string, action: () => Promise<GenerateResult | boolean>) {
    setBusy(id);
    setFailure(null);
    try {
      const result = await action();
      if (typeof result === "object") {
        if (result.ok && result.reportId) {
          router.push(`/reports/${result.reportId}`);
          return;
        }
        if (!result.ok) setFailure({ ...result, tag });
      }
      await load();
    } catch (e: any) {
      alert(e.message);
    } finally {
      setBusy(null);
    }
  }

  const total = data ? data.waiting.length + data.ready.length + data.reports.length + data.rejected.length : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Breadcrumbs items={[{ label: "Aprovações" }]} />
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Central de aprovações</h1>
        <p className="mt-1 text-sm text-slate-500">
          Fluxo: o inspetor envia a inspeção → o gestor aprova (o laudo é gerado na hora) → revisa o laudo → assina e publica.
        </p>
      </div>

      <ol className="grid gap-2 text-xs sm:grid-cols-4">
        {[
          { n: 1, t: "Inspeção enviada", c: data?.waiting.length },
          { n: 2, t: "Aprovada, gerar laudo", c: data?.ready.length },
          { n: 3, t: "Laudo em revisão", c: data?.reports.length },
          { n: 4, t: "Publicado para o cliente", c: undefined },
        ].map((s) => (
          <li key={s.n} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">{s.n}</span>
            <span className="font-medium text-slate-700">{s.t}</span>
            {s.c !== undefined && <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">{s.c}</span>}
          </li>
        ))}
      </ol>

      {failure && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          <p className="font-semibold">Inspeção {failure.tag} aprovada, mas o laudo não foi gerado.</p>
          <p className="mt-1">{failure.error}</p>
          {failure.missingFields && failure.missingFields.length > 0 && (
            <p className="mt-1">Complete na ficha do vaso: <strong>{failure.missingFields.join(", ")}</strong>.</p>
          )}
          {failure.editUrl && (
            <Link href={failure.editUrl} className="mt-2 inline-flex min-h-10 items-center rounded-lg bg-amber-600 px-4 font-medium text-white hover:bg-amber-700">
              Completar ficha do vaso
            </Link>
          )}
        </div>
      )}

      {loading && !data ? (
        <div className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>
      ) : !data ? (
        <p className="text-rose-600">Não foi possível carregar as aprovações.</p>
      ) : total === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
          <p className="mt-2 font-semibold text-slate-800">Nada pendente</p>
          <p className="text-sm text-slate-500">Quando um inspetor enviar uma inspeção, ela aparece aqui.</p>
        </div>
      ) : (
        <>
          <Section
            title="Inspeções aguardando aprovação"
            hint={data.canApprove ? "Veja a prévia do laudo, aprove (gera o laudo) ou rejeite com o motivo." : "Aguardando um Gestor aprovar."}
            icon={ClipboardCheck}
            tone="amber"
            items={data.waiting}
          >
            {(i) => (
              <>
                <Link href={`/inspecoes/${i.id}`} className={btn("ghost")}>
                  <Eye className="h-4 w-4" /> Revisar inspeção
                </Link>
                {data.canApprove && (
                  <>
                    <Link href={`/reports/${i.id}`} className={btn("ghost")}>
                      <FileText className="h-4 w-4" /> Prévia do laudo
                    </Link>
                    <button disabled={!!busy} onClick={() => run(i.id, i.tag, () => rejectWithPrompt(i.id))} className={btn("danger")}>
                      <XCircle className="h-4 w-4" /> Rejeitar
                    </button>
                    <button disabled={!!busy} onClick={() => run(i.id, i.tag, () => approveAndGenerate(i.id))} className={btn("primary")}>
                      {busy === i.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      Aprovar e gerar laudo
                    </button>
                  </>
                )}
              </>
            )}
          </Section>

          <Section title="Aprovadas sem laudo" hint="A inspeção foi aprovada, falta gerar o laudo." icon={FileOutput} tone="emerald" items={data.ready}>
            {(i) => (
              <>
                <Link href={`/inspecoes/${i.id}`} className={btn("ghost")}>
                  <Eye className="h-4 w-4" /> Ver inspeção
                </Link>
                <button disabled={!!busy} onClick={() => run(i.id, i.tag, () => generateReport(i.id))} className={btn("primary")}>
                  {busy === i.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileOutput className="h-4 w-4" />}
                  Gerar laudo
                </button>
              </>
            )}
          </Section>

          {data.reports.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
              <header className="flex items-center gap-3 border-b border-slate-100 p-4">
                <div className="rounded-lg bg-blue-50 p-2 text-blue-600"><FileText className="h-5 w-5" /></div>
                <div>
                  <h2 className="font-semibold text-slate-800">Laudos em andamento ({data.reports.length})</h2>
                  <p className="text-xs text-slate-500">Revise o documento, preencha os dados do laudo, assine e publique.</p>
                </div>
              </header>
              <ul className="divide-y divide-slate-100">
                {data.reports.map((r) => {
                  const st = REPORT_STATUS[r.status] || REPORT_STATUS.DRAFT;
                  return (
                    <li key={r.id} className="flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-800">
                          {r.reportNumber} · {r.tag}
                          <span className={cn("ml-2 rounded-full px-2 py-0.5 text-[11px] font-medium", st.cls)}>{st.label}</span>
                        </p>
                        <p className="text-sm text-slate-500">{r.clientName} · próximo passo: {st.next}</p>
                      </div>
                      <Link href={`/reports/${r.id}`} className={btn("primary")}>
                        <Eye className="h-4 w-4" /> Abrir laudo
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <Section title="Rejeitadas" hint="O inspetor corrige o que foi apontado e envia de novo." icon={AlertTriangle} tone="rose" items={data.rejected}>
            {(i) => (
              <Link href={`/inspecoes/${i.id}`} className={btn("ghost")}>
                <Pencil className="h-4 w-4" /> Abrir para corrigir
              </Link>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

function btn(kind: "primary" | "ghost" | "danger") {
  return cn(
    "inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors disabled:opacity-50",
    kind === "primary" && "bg-navy text-white hover:bg-navy/90",
    kind === "ghost" && "border border-slate-200 text-slate-700 hover:bg-slate-50",
    kind === "danger" && "border border-rose-200 text-rose-700 hover:bg-rose-50"
  );
}

const TONES = {
  amber: "bg-amber-50 text-amber-600",
  emerald: "bg-emerald-50 text-emerald-600",
  rose: "bg-rose-50 text-rose-600",
};

function Section({
  title,
  hint,
  icon: Icon,
  tone,
  items,
  children,
}: {
  title: string;
  hint: string;
  icon: React.ElementType;
  tone: keyof typeof TONES;
  items: InspectionItem[];
  children: (i: InspectionItem) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-100 p-4">
        <div className={cn("rounded-lg p-2", TONES[tone])}><Icon className="h-5 w-5" /></div>
        <div>
          <h2 className="font-semibold text-slate-800">{title} ({items.length})</h2>
          <p className="text-xs text-slate-500">{hint}</p>
        </div>
      </header>
      <ul className="divide-y divide-slate-100">
        {items.map((i) => (
          <li key={i.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-800">
                {i.tag}
                {i.description && <span className="font-normal text-slate-500"> · {i.description}</span>}
              </p>
              <p className="text-sm text-slate-600">{i.clientName}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                <span>Inspeção {TYPE_LABEL[i.type] || i.type}</span>
                <span>Inspetor: {i.inspectorName}</span>
                {i.completedAt && <span>Enviada em {formatDate(i.completedAt)}</span>}
                <span className="inline-flex items-center gap-1"><Camera className="h-3.5 w-3.5" /> {i.photos} fotos</span>
                <span className="inline-flex items-center gap-1"><Ruler className="h-3.5 w-3.5" /> {i.measurements} medições</span>
              </p>
              {i.rejectionReason && <p className="mt-1 text-xs text-rose-700">Motivo: {i.rejectionReason}</p>}
            </div>
            <div className="flex flex-wrap gap-2">{children(i)}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}
