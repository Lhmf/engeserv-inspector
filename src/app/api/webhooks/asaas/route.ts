import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AsaasPayment } from "@/lib/asaas";
import { recomputeSubscription, upsertPayment } from "@/lib/subscription";

function tokenOk(received: string | null) {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
  if (!expected || !received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Webhook do Asaas: cada pagamento criado, pago, vencido ou estornado chega aqui
 * e atualiza a assinatura do cliente (o bloqueio/desbloqueio do portal é automático).
 * Configure no Asaas: Integrações → Webhooks → URL https://<seu-app>/api/webhooks/asaas
 * com o mesmo token de ASAAS_WEBHOOK_TOKEN.
 */
export async function POST(req: NextRequest) {
  if (!tokenOk(req.headers.get("asaas-access-token"))) {
    console.warn("[ASAAS_WEBHOOK] token inválido");
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => null);
  if (!body?.event) return NextResponse.json({ ok: true });
  const payment: AsaasPayment | undefined = body.payment;
  const eventId: string = body.id || `${body.event}:${payment?.id ?? ""}:${payment?.status ?? ""}:${body.dateCreated ?? ""}`;

  // Idempotência: o Asaas pode reenviar o mesmo evento.
  try {
    await prisma.paymentWebhookEvent.create({
      data: { id: eventId, event: String(body.event), paymentId: payment?.id ?? null, payload: body as Prisma.InputJsonValue },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return NextResponse.json({ ok: true, duplicate: true });
    throw e;
  }

  if (payment?.id && payment.subscription) {
    const sub = await prisma.subscription.findUnique({ where: { asaasSubscriptionId: payment.subscription }, select: { id: true } });
    if (sub) {
      await upsertPayment(sub.id, { ...payment, deleted: payment.deleted || body.event === "PAYMENT_DELETED" });
      const updated = await recomputeSubscription(sub.id);
      console.log("[ASAAS_WEBHOOK]", body.event, payment.id, payment.status, "→", updated?.status);
    } else {
      console.log("[ASAAS_WEBHOOK] assinatura desconhecida", payment.subscription, body.event);
    }
  } else if (String(body.event).startsWith("SUBSCRIPTION_") && body.subscription?.id && (body.event === "SUBSCRIPTION_DELETED" || body.subscription.deleted)) {
    await prisma.subscription.updateMany({ where: { asaasSubscriptionId: body.subscription.id }, data: { status: "CANCELADA" } });
  }
  return NextResponse.json({ ok: true });
}
