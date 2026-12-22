import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncSubscription } from "@/lib/subscription";

export const maxDuration = 60;

/** Conferência diária com o Asaas (Vercel Cron). Garante o bloqueio mesmo se algum webhook falhar. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const subs = await prisma.subscription.findMany({ where: { status: { not: "CANCELADA" }, asaasSubscriptionId: { not: null } }, select: { id: true } });
  let ok = 0;
  let failed = 0;
  for (const s of subs) {
    try {
      await syncSubscription(s.id);
      ok++;
    } catch (e) {
      failed++;
      console.error("[ASAAS_SYNC]", s.id, (e as Error).message);
    }
  }
  console.log("[ASAAS_SYNC]", { ok, failed });
  return NextResponse.json({ ok, failed });
}
