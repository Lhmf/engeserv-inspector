import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkAdminPassword, moveToTrash, purgeTrash, restoreFromTrash } from "@/lib/library-trash";

export const maxDuration = 60;

/** Lista a lixeira (administrador). */
export async function GET() {
  const session = await getSession();
  if (session?.role !== "ADMIN_MASTER") return NextResponse.json({ error: "Só o administrador." }, { status: 403 });
  const [items, agg] = await Promise.all([
    prisma.clientDocumentTrash.findMany({
      orderBy: { deletedAt: "desc" },
      take: 300,
      select: { id: true, clientName: true, type: true, originalName: true, sizeBytes: true, deletedAt: true, deletedByName: true },
    }),
    prisma.clientDocumentTrash.aggregate({ _count: { _all: true }, _sum: { sizeBytes: true } }),
  ]);
  return NextResponse.json({ items, total: agg._count._all, totalBytes: agg._sum.sizeBytes || 0 });
}

/**
 * Ações da lixeira:
 * - { action: "mover", ids, password }  → tira da biblioteca (senha do administrador)
 * - { action: "restaurar", ids | all }   → devolve para a biblioteca
 * - { action: "esvaziar", ids | all, password } → apaga de vez (arquivo + registro)
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const ids: string[] | null = Array.isArray(body.ids) ? body.ids.filter((v: unknown): v is string => typeof v === "string").slice(0, 20_000) : null;
  const target = body.all === true ? "all" as const : ids;
  if (!target || (Array.isArray(target) && !target.length)) return NextResponse.json({ error: "Nenhum documento escolhido." }, { status: 400 });

  if (body.action === "mover") {
    if (target === "all") return NextResponse.json({ error: "Escolha os documentos." }, { status: 400 });
    const problem = await checkAdminPassword(session, body.password);
    if (problem) return NextResponse.json({ error: problem }, { status: 403 });
    const moved = await moveToTrash(target, session);
    console.log("[LIXEIRA_MOVER]", session.email, moved);
    return NextResponse.json({ moved });
  }
  if (session.role !== "ADMIN_MASTER") return NextResponse.json({ error: "Só o administrador." }, { status: 403 });
  if (body.action === "restaurar") {
    const result = await restoreFromTrash(target, session);
    console.log("[LIXEIRA_RESTAURAR]", session.email, result);
    return NextResponse.json(result);
  }
  if (body.action === "esvaziar") {
    const problem = await checkAdminPassword(session, body.password);
    if (problem) return NextResponse.json({ error: problem }, { status: 403 });
    const result = await purgeTrash(target);
    console.log("[LIXEIRA_ESVAZIAR]", session.email, result);
    return NextResponse.json(result);
  }
  return NextResponse.json({ error: "Ação inválida." }, { status: 400 });
}
