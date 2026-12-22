import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { documentsToReview, type DocAnalysis } from "@/lib/laudo-dates-server";

export const dynamic = "force-dynamic";

async function allowed() {
  const s = await getSession();
  return s && (s.role === "ADMIN_MASTER" || s.role === "GESTOR") ? s : null;
}

/** Laudos/ARTs/prontuários do cliente que precisam de conferência do vaso. */
export async function GET(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!clientId) return NextResponse.json({ error: "clientId" }, { status: 400 });
  const [docs, equipments] = await Promise.all([
    documentsToReview(clientId),
    prisma.equipment.findMany({ where: { clientId, active: true }, orderBy: { tag: "asc" }, select: { id: true, tag: true, serialNumber: true } }),
  ]);
  return NextResponse.json({ docs, equipments });
}

/** Manter como está (descarta o aviso/sugestão). Body: { ids }. */
export async function POST(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((v: unknown): v is string => typeof v === "string").slice(0, 2000) : [];
  const docs = await prisma.clientDocument.findMany({ where: { id: { in: ids } }, select: { id: true, analysis: true } });
  for (const d of docs) {
    const a = (d.analysis as DocAnalysis | null) || { tags: [], serials: [], suggestion: null, at: new Date().toISOString() };
    await prisma.clientDocument.update({ where: { id: d.id }, data: { analysis: { ...a, dismissed: true, mismatch: false } } });
  }
  return NextResponse.json({ updated: docs.length });
}
