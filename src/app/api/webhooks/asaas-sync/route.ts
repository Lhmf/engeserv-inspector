import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncSubscription } from "@/lib/subscription";
import { readUndatedLaudos } from "@/lib/laudo-dates-server";
import { rescuePendingBlobs } from "@/lib/blob-rescue";

export const maxDuration = 300;

/** Rotina diária (Vercel Cron): confere assinaturas com o Asaas e lê datas de laudos sem vencimento. */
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
  // Rotina diária também lê datas de laudos novos que ficaram sem vencimento.
  const laudos = await readUndatedLaudos({ budgetMs: 30_000 }).catch((e) => ({ error: (e as Error).message }));
  // E copia para o R2 o que ainda estiver preso no armazenamento antigo (Vercel Blob).
  const arquivos = await rescuePendingBlobs(60_000).catch((e) => ({ error: (e as Error).message }));
  return NextResponse.json({ ok, failed, laudos, arquivos });
}
