import { redirect } from "next/navigation";
import { CreditCard, ExternalLink, Receipt } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { prisma } from "@/lib/prisma";
import { evaluateAccess, PAID_STATUSES, PAYMENT_STATUS_LABEL, SUBSCRIPTION_STATUS_LABEL } from "@/lib/subscription";
import { Card, EmptyState, PageHeader } from "@/components/portal/kit";

export const dynamic = "force-dynamic";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmt = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");

export default async function PortalAssinatura() {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const sub = await prisma.subscription.findUnique({
    where: { clientId: session.clientId },
    include: { payments: { where: { status: { not: "DELETED" } }, orderBy: { dueDate: "desc" }, take: 24 } },
  });
  if (!sub) {
    return (
      <>
        <PageHeader eyebrow="Conta" title="Assinatura" />
        <EmptyState icon={<CreditCard className="h-6 w-6" />} title="Seu acesso está liberado" text="Não há cobrança cadastrada para a sua empresa." />
      </>
    );
  }
  const access = evaluateAccess(sub);
  return (
    <>
      <PageHeader eyebrow="Conta" title="Assinatura do EngeServ Monitor" description="Mensalidade do portal de monitoramento. Pague por Pix, boleto ou cartão; a confirmação libera o acesso automaticamente." />
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="p-5">
          <p className="text-sm text-slate-500">Situação</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{SUBSCRIPTION_STATUS_LABEL[sub.status] || sub.status}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-slate-500">Mensalidade</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{brl(sub.priceCents)}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-slate-500">Próximo vencimento</p>
          <p className="mt-1 text-xl font-bold text-slate-900">{fmt(access.dueDate)}</p>
          {access.payUrl && (
            <a href={access.payUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow hover:brightness-110">
              <CreditCard className="h-4 w-4" aria-hidden="true" /> Pagar agora
            </a>
          )}
        </Card>
      </div>
      <Card className="mt-5 p-5">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Receipt className="h-4 w-4" aria-hidden="true" /> Histórico de cobranças</h2>
        {sub.payments.length ? (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {sub.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="w-28 text-slate-600">{fmt(p.dueDate)}</span>
                <span className="w-28 font-medium text-slate-900">{brl(p.valueCents)}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${PAID_STATUSES.includes(p.status) ? "bg-emerald-50 text-emerald-700" : p.status === "OVERDUE" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                  {PAYMENT_STATUS_LABEL[p.status] || p.status}
                </span>
                {p.invoiceUrl && (
                  <a href={p.invoiceUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline">
                    {PAID_STATUSES.includes(p.status) ? "Comprovante" : "Pagar"} <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-500">A primeira cobrança aparece aqui assim que for gerada.</p>
        )}
      </Card>
    </>
  );
}
