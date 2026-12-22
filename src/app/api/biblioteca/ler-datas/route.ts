import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readUndatedLaudos, undatedLaudosWhere } from "@/lib/laudo-dates-server";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function allowed() {
  const s = await getSession();
  return s && (s.role === "ADMIN_MASTER" || s.role === "GESTOR") ? s : null;
}

/** Quantos laudos sem data ainda faltam ler (do cliente ou de todos). */
export async function GET(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const clientId = req.nextUrl.searchParams.get("clientId") || undefined;
  return NextResponse.json({ remaining: await prisma.clientDocument.count({ where: undatedLaudosWhere(clientId) }) });
}

/** Lê um lote (~45 s). Chame de novo enquanto remaining > 0. */
export async function POST(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const clientId = typeof body.clientId === "string" && body.clientId ? body.clientId : undefined;
  if (body.retry === true) {
    // Reanalisar os que continuam sem vencimento ou sem vaso.
    await prisma.clientDocument.updateMany({
      where: {
        ...(clientId ? { clientId } : {}),
        OR: [{ type: "LAUDO", validUntil: null }, { type: { in: ["LAUDO", "ART", "PRONTUARIO"] }, equipmentId: null }],
      },
      data: { datesCheckedAt: null },
    });
  }
  return NextResponse.json(await readUndatedLaudos({ clientId, budgetMs: 45_000 }));
}
