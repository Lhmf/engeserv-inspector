import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CLIENT_LOGO_PREFIX } from "@/lib/client-logo";

/** Tipos que o portal organiza por vaso: entram juntos quando se libera "tudo do cliente". */
const PORTAL_CORE_TYPES = ["LAUDO", "ART", "PRONTUARIO"] as const;

/**
 * Libera (ou tira) documentos do portal do cliente em massa.
 * Body: { ids: string[], visible } ou { clientId, visible } (laudos, ARTs e prontuários do cliente).
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.role !== "ADMIN_MASTER" && session.role !== "GESTOR") {
    return NextResponse.json({ error: "Só gestor ou administrador." }, { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  const visible = body.visible !== false;
  const notLogo = { NOT: { originalName: { startsWith: CLIENT_LOGO_PREFIX } } };
  let where;
  if (Array.isArray(body.ids) && body.ids.length) {
    where = { id: { in: body.ids.filter((v: unknown): v is string => typeof v === "string").slice(0, 20_000) }, ...notLogo };
  } else if (typeof body.clientId === "string" && body.clientId) {
    where = { clientId: body.clientId, type: { in: [...PORTAL_CORE_TYPES] }, visibleToClient: !visible, ...notLogo };
  } else {
    return NextResponse.json({ error: "Nenhum documento escolhido." }, { status: 400 });
  }
  const { count } = await prisma.clientDocument.updateMany({ where, data: { visibleToClient: visible } });
  console.log("[BIBLIOTECA_PORTAL]", session.email, visible, count);
  return NextResponse.json({ updated: count });
}
