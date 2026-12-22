import { prisma } from "@/lib/prisma";
import { asaasConfigured, listSubscriptionPayments, type AsaasPayment } from "@/lib/asaas";

const DAY = 86_400_000;
export const PAID_STATUSES = ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"];
const OPEN_STATUSES = ["PENDING", "OVERDUE", "AWAITING_RISK_ANALYSIS"];

export const SUBSCRIPTION_STATUS_LABEL: Record<string, string> = {
  PENDENTE: "Aguardando 1º pagamento",
  ATIVA: "Em dia",
  ATRASADA: "Em atraso",
  CANCELADA: "Cancelada",
};

export const PAYMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: "Aguardando pagamento",
  RECEIVED: "Pago",
  CONFIRMED: "Pago (confirmado)",
  RECEIVED_IN_CASH: "Pago em dinheiro",
  OVERDUE: "Vencido",
  REFUNDED: "Estornado",
  REFUND_REQUESTED: "Estorno solicitado",
  CHARGEBACK_REQUESTED: "Contestado",
  AWAITING_RISK_ANALYSIS: "Em análise",
  DELETED: "Removido",
};

const day = (iso?: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00Z`) : null);
const addMonths = (d: Date, n: number) => {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + n);
  return x;
};

/** Grava (ou atualiza) uma cobrança vinda do Asaas. */
export async function upsertPayment(subscriptionId: string, p: AsaasPayment) {
  const status = p.deleted ? "DELETED" : p.status;
  const paidAt = day(p.clientPaymentDate || p.paymentDate || p.confirmedDate);
  const data = {
    valueCents: Math.round((p.value || 0) * 100),
    status,
    billingType: p.billingType || null,
    dueDate: day(p.dueDate)!,
    paidAt: PAID_STATUSES.includes(status) ? paidAt || new Date() : null,
    invoiceUrl: p.invoiceUrl || null,
  };
  await prisma.subscriptionPayment.upsert({
    where: { asaasPaymentId: p.id },
    create: { subscriptionId, asaasPaymentId: p.id, ...data },
    update: data,
  });
}

/** Recalcula situação, vencimento e "pago até" a partir das cobranças guardadas. */
export async function recomputeSubscription(subscriptionId: string) {
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId }, include: { payments: true } });
  if (!sub) return null;
  const payments = sub.payments.filter((p) => p.status !== "DELETED");
  const now = Date.now();
  const paid = payments.filter((p) => PAID_STATUSES.includes(p.status));
  const open = payments.filter((p) => OPEN_STATUSES.includes(p.status)).sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  // Vencido no Asaas, ou ainda "PENDING" mas com a data já passada (o Asaas marca no dia seguinte).
  const overdue = open.filter((p) => p.status === "OVERDUE" || p.dueDate.getTime() + DAY < now);
  const lastPaid = paid.sort((a, b) => b.dueDate.getTime() - a.dueDate.getTime())[0];

  let status = sub.status;
  if (status !== "CANCELADA") status = overdue.length ? "ATRASADA" : paid.length ? "ATIVA" : "PENDENTE";
  return prisma.subscription.update({
    where: { id: sub.id },
    data: {
      status,
      overdueSince: overdue[0]?.dueDate ?? null,
      nextDueDate: open[0]?.dueDate ?? (lastPaid ? addMonths(lastPaid.dueDate, 1) : sub.nextDueDate),
      paidUntil: lastPaid ? addMonths(lastPaid.dueDate, 1) : null,
    },
  });
}

/** Busca todas as cobranças da assinatura no Asaas e atualiza o banco. */
export async function syncSubscription(subscriptionId: string) {
  const sub = await prisma.subscription.findUnique({ where: { id: subscriptionId } });
  if (!sub?.asaasSubscriptionId || !asaasConfigured()) return recomputeSubscription(subscriptionId);
  const payments = await listSubscriptionPayments(sub.asaasSubscriptionId);
  for (const p of payments) await upsertPayment(sub.id, p);
  await prisma.subscription.update({ where: { id: sub.id }, data: { lastSyncAt: new Date() } });
  return recomputeSubscription(sub.id);
}

export type AccessState =
  | "SEM_ASSINATURA"
  | "LIBERADO_MANUAL"
  | "BLOQUEADO_MANUAL"
  | "ATIVA"
  | "PENDENTE"
  | "CARENCIA"
  | "BLOQUEADO_ATRASO"
  | "CANCELADA";

export type PortalAccess = {
  allowed: boolean;
  state: AccessState;
  /** Dias até bloquear (na carência ou aguardando o 1º pagamento). */
  daysLeft: number | null;
  payUrl: string | null;
  dueDate: Date | null;
};

type SubForAccess = {
  status: string;
  manualOverride: string | null;
  graceDays: number;
  overdueSince: Date | null;
  nextDueDate: Date | null;
  payments?: { status: string; dueDate: Date; invoiceUrl: string | null }[];
};

/**
 * Regra de acesso ao portal:
 * - sem assinatura cadastrada → liberado (cortesia / cliente antigo);
 * - liberação ou bloqueio manual da EngeServ vale acima de tudo;
 * - cancelada → bloqueado;
 * - em atraso → liberado durante a carência (graceDays) e bloqueado depois, automaticamente;
 * - aguardando o 1º pagamento → liberado até o 1º vencimento + carência.
 * O desbloqueio é automático quando o Asaas avisa o pagamento.
 */
export function evaluateAccess(sub: SubForAccess | null, now = Date.now()): PortalAccess {
  if (!sub) return { allowed: true, state: "SEM_ASSINATURA", daysLeft: null, payUrl: null, dueDate: null };
  const open = (sub.payments || [])
    .filter((p) => OPEN_STATUSES.includes(p.status))
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  const payUrl = open[0]?.invoiceUrl ?? null;
  const dueDate = open[0]?.dueDate ?? sub.nextDueDate ?? null;
  const base = { payUrl, dueDate };

  if (sub.manualOverride === "LIBERADO") return { allowed: true, state: "LIBERADO_MANUAL", daysLeft: null, ...base };
  if (sub.manualOverride === "BLOQUEADO") return { allowed: false, state: "BLOQUEADO_MANUAL", daysLeft: null, ...base };
  if (sub.status === "CANCELADA") return { allowed: false, state: "CANCELADA", daysLeft: null, ...base };

  const graceMs = Math.max(0, sub.graceDays) * DAY;
  const limitFrom = (d: Date) => d.getTime() + DAY + graceMs; // fim do dia do vencimento + carência
  if (sub.status === "ATRASADA" && sub.overdueSince) {
    const limit = limitFrom(sub.overdueSince);
    if (now >= limit) return { allowed: false, state: "BLOQUEADO_ATRASO", daysLeft: 0, ...base };
    return { allowed: true, state: "CARENCIA", daysLeft: Math.ceil((limit - now) / DAY), ...base };
  }
  if (sub.status === "PENDENTE") {
    const first = dueDate;
    if (first && now >= limitFrom(first)) return { allowed: false, state: "BLOQUEADO_ATRASO", daysLeft: 0, ...base };
    return { allowed: true, state: "PENDENTE", daysLeft: first ? Math.max(0, Math.ceil((limitFrom(first) - now) / DAY)) : null, ...base };
  }
  return { allowed: true, state: "ATIVA", daysLeft: null, ...base };
}

/** Acesso atual de um cliente ao portal (consulta só o banco: rápido). */
export async function getPortalAccess(clientId: string): Promise<PortalAccess> {
  const sub = await prisma.subscription.findUnique({
    where: { clientId },
    select: {
      status: true, manualOverride: true, graceDays: true, overdueSince: true, nextDueDate: true,
      payments: { where: { status: { in: OPEN_STATUSES } }, select: { status: true, dueDate: true, invoiceUrl: true } },
    },
  });
  return evaluateAccess(sub);
}

export const ACCESS_LABEL: Record<AccessState, string> = {
  SEM_ASSINATURA: "Liberado (sem assinatura)",
  LIBERADO_MANUAL: "Liberado manualmente",
  BLOQUEADO_MANUAL: "Bloqueado manualmente",
  ATIVA: "Liberado",
  PENDENTE: "Liberado · aguardando 1º pagamento",
  CARENCIA: "Liberado · em carência",
  BLOQUEADO_ATRASO: "Bloqueado por atraso",
  CANCELADA: "Bloqueado · assinatura cancelada",
};
