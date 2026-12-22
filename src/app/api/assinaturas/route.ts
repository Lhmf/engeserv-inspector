import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  AsaasError, asaasConfigured, asaasEnv, cancelSubscription, createCustomer, createSubscription, updateSubscription, type AsaasBillingType,
} from "@/lib/asaas";
import { evaluateAccess, syncSubscription } from "@/lib/subscription";

export const maxDuration = 60;

const BILLING: AsaasBillingType[] = ["UNDEFINED", "PIX", "BOLETO", "CREDIT_CARD"];

async function admin() {
  const s = await getSession();
  return s?.role === "ADMIN_MASTER" ? s : null;
}

/** Clientes com a situação da assinatura e do acesso ao portal. */
export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Só o administrador." }, { status: 403 });
  const clients = await prisma.client.findMany({
    where: { active: true },
    orderBy: { companyName: "asc" },
    select: {
      id: true, companyName: true, tradeName: true, cnpj: true, contactEmail: true,
      subscription: { include: { payments: { orderBy: { dueDate: "desc" }, take: 12 } } },
    },
  });
  return NextResponse.json({
    asaas: { configured: asaasConfigured(), env: asaasEnv(), webhookToken: Boolean(process.env.ASAAS_WEBHOOK_TOKEN?.trim()), cron: Boolean(process.env.CRON_SECRET?.trim()) },
    clients: clients.map((c) => ({ ...c, access: evaluateAccess(c.subscription) })),
  });
}

export async function POST(req: NextRequest) {
  const session = await admin();
  if (!session) return NextResponse.json({ error: "Só o administrador." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const client = await prisma.client.findUnique({ where: { id: clientId }, include: { subscription: true } });
  if (!client) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });
  const sub = client.subscription;

  try {
    switch (body.action) {
      case "criar": {
        if (sub && sub.status !== "CANCELADA") return NextResponse.json({ error: "Este cliente já tem assinatura." }, { status: 400 });
        const priceCents = Math.round(Number(body.priceCents));
        if (!Number.isFinite(priceCents) || priceCents < 500) return NextResponse.json({ error: "Informe o valor mensal (mínimo R$ 5,00)." }, { status: 400 });
        const billingType: AsaasBillingType = BILLING.includes(body.billingType) ? body.billingType : "UNDEFINED";
        const firstDue = typeof body.firstDueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.firstDueDate) ? body.firstDueDate : null;
        if (!firstDue) return NextResponse.json({ error: "Informe o 1º vencimento." }, { status: 400 });
        const graceDays = Math.min(60, Math.max(0, Math.round(Number(body.graceDays ?? 5))));
        const billingEmail = typeof body.billingEmail === "string" && body.billingEmail.includes("@") ? body.billingEmail.trim() : client.contactEmail;
        if (!asaasConfigured()) return NextResponse.json({ error: "Configure o Asaas na Vercel (ASAAS_API_KEY) antes de criar assinaturas." }, { status: 503 });
        if (!client.cnpj) return NextResponse.json({ error: "Cadastre o CNPJ/CPF do cliente antes (o Asaas exige)." }, { status: 400 });

        const customerId = sub?.asaasCustomerId || (await createCustomer({
          name: client.companyName, cpfCnpj: client.cnpj, email: billingEmail, phone: client.contactPhone, externalReference: client.id,
        })).id;
        const created = await createSubscription({
          customer: customerId, billingType, valueCents: priceCents, nextDueDate: firstDue,
          description: "EngeServ Monitor — assinatura mensal do portal de monitoramento NR-13", externalReference: client.id,
        });
        const data = {
          status: "PENDENTE", priceCents, billingType, graceDays, billingEmail, manualOverride: null,
          asaasCustomerId: customerId, asaasSubscriptionId: created.id, nextDueDate: new Date(`${firstDue}T12:00:00Z`), overdueSince: null, paidUntil: null,
        };
        const saved = sub
          ? await prisma.subscription.update({ where: { id: sub.id }, data })
          : await prisma.subscription.create({ data: { clientId: client.id, ...data } });
        await syncSubscription(saved.id).catch(() => undefined);
        console.log("[ASSINATURA_CRIADA]", session.email, client.id, priceCents, billingType);
        return NextResponse.json({ ok: true });
      }
      case "acesso": {
        if (!sub) return NextResponse.json({ error: "Cliente sem assinatura." }, { status: 400 });
        const override = body.override === "LIBERADO" || body.override === "BLOQUEADO" ? body.override : null;
        await prisma.subscription.update({ where: { id: sub.id }, data: { manualOverride: override } });
        console.log("[ASSINATURA_ACESSO]", session.email, client.id, override);
        return NextResponse.json({ ok: true });
      }
      case "ajustar": {
        if (!sub) return NextResponse.json({ error: "Cliente sem assinatura." }, { status: 400 });
        const data: Record<string, unknown> = {};
        if (body.graceDays !== undefined) data.graceDays = Math.min(60, Math.max(0, Math.round(Number(body.graceDays))));
        if (body.priceCents !== undefined) {
          const priceCents = Math.round(Number(body.priceCents));
          if (!Number.isFinite(priceCents) || priceCents < 500) return NextResponse.json({ error: "Valor inválido." }, { status: 400 });
          if (sub.asaasSubscriptionId) await updateSubscription(sub.asaasSubscriptionId, { valueCents: priceCents });
          data.priceCents = priceCents;
        }
        if (BILLING.includes(body.billingType) && body.billingType !== sub.billingType) {
          if (sub.asaasSubscriptionId) await updateSubscription(sub.asaasSubscriptionId, { billingType: body.billingType });
          data.billingType = body.billingType;
        }
        await prisma.subscription.update({ where: { id: sub.id }, data });
        return NextResponse.json({ ok: true });
      }
      case "sincronizar": {
        if (!sub) return NextResponse.json({ error: "Cliente sem assinatura." }, { status: 400 });
        await syncSubscription(sub.id);
        return NextResponse.json({ ok: true });
      }
      case "cancelar": {
        if (!sub) return NextResponse.json({ error: "Cliente sem assinatura." }, { status: 400 });
        if (sub.asaasSubscriptionId && asaasConfigured()) await cancelSubscription(sub.asaasSubscriptionId).catch((e) => {
          if (!(e instanceof AsaasError && e.status === 404)) throw e;
        });
        await prisma.subscription.update({ where: { id: sub.id }, data: { status: "CANCELADA" } });
        console.log("[ASSINATURA_CANCELADA]", session.email, client.id);
        return NextResponse.json({ ok: true });
      }
      case "remover": {
        // Tira a cobrança deste cliente (volta a ser cortesia). Só depois de cancelada.
        if (!sub) return NextResponse.json({ ok: true });
        if (sub.status !== "CANCELADA") return NextResponse.json({ error: "Cancele a assinatura antes." }, { status: 400 });
        await prisma.subscription.delete({ where: { id: sub.id } });
        return NextResponse.json({ ok: true });
      }
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "erro";
    console.error("[ASSINATURA_ERRO]", body.action, client.id, msg);
    return NextResponse.json({ error: msg }, { status: e instanceof AsaasError ? 502 : 500 });
  }
  return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
}
