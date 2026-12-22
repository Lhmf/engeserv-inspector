import Link from "next/link";
import { CreditCard, Lock, Unlock } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { ACCESS_LABEL, evaluateAccess, SUBSCRIPTION_STATUS_LABEL } from "@/lib/subscription";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmt = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");

/** Situação da assinatura do Monitor na página do cliente (só administrador). */
export async function ClientSubscriptionBadge({ clientId }: { clientId: string }) {
  const sub = await prisma.subscription.findUnique({
    where: { clientId },
    select: {
      status: true, priceCents: true, manualOverride: true, graceDays: true, overdueSince: true, nextDueDate: true, paidUntil: true,
      payments: { where: { status: { in: ["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS"] } }, select: { status: true, dueDate: true, invoiceUrl: true } },
    },
  });
  const access = evaluateAccess(sub);
  const tone = !access.allowed ? "border-rose-200 bg-rose-50 text-rose-900" : sub?.status === "ATRASADA" ? "border-amber-200 bg-amber-50 text-amber-900" : sub ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-700";
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-3 text-sm ${tone}`}>
      <span className="inline-flex items-center gap-2 font-semibold">
        <CreditCard className="h-4 w-4" /> EngeServ Monitor:
        {sub ? ` ${SUBSCRIPTION_STATUS_LABEL[sub.status] || sub.status} · ${brl(sub.priceCents)}/mês` : " sem assinatura (portal liberado como cortesia)"}
      </span>
      <span className="inline-flex items-center gap-1">
        {access.allowed ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />} Portal: {ACCESS_LABEL[access.state]}
        {access.state === "CARENCIA" && access.daysLeft !== null ? ` (bloqueia em ${access.daysLeft} dia(s))` : ""}
      </span>
      {sub && <span>Pago até {fmt(sub.paidUntil)} · próximo vencimento {fmt(access.dueDate)}</span>}
      <Link href="/assinaturas" className="ml-auto font-semibold underline">{sub ? "Gerenciar" : "Criar assinatura"}</Link>
    </div>
  );
}
