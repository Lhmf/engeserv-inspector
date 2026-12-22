import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { compact, documentsToReview, type DocAnalysis } from "@/lib/laudo-dates-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function allowed() {
  const s = await getSession();
  return s && (s.role === "ADMIN_MASTER" || s.role === "GESTOR") ? s : null;
}

/** Vasos ativos sem nenhum documento e sem inspeção (ex.: criados por leitura cortada). */
async function emptyVessels(clientId: string) {
  const eqs = await prisma.equipment.findMany({
    where: { clientId, active: true, documents: { none: {} }, inspections: { none: {} } },
    orderBy: { tag: "asc" },
    select: { id: true, tag: true },
  });
  if (!eqs.length) return [];
  // Não conta como vazio o vaso coberto por ART de frota.
  const fleet = await prisma.clientDocument.findMany({ where: { clientId, linkedEquipmentIds: { isEmpty: false } }, select: { linkedEquipmentIds: true } });
  const covered = new Set(fleet.flatMap((d) => d.linkedEquipmentIds));
  return eqs.filter((e) => !covered.has(e.id));
}

/** Laudos/ARTs/prontuários do cliente que precisam de conferência do vaso. */
export async function GET(req: NextRequest) {
  if (!(await allowed())) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const clientId = req.nextUrl.searchParams.get("clientId");
  if (!clientId) return NextResponse.json({ error: "clientId" }, { status: 400 });
  const [docs, equipments, empty] = await Promise.all([
    documentsToReview(clientId),
    prisma.equipment.findMany({ where: { clientId, active: true }, orderBy: { tag: "asc" }, select: { id: true, tag: true, serialNumber: true } }),
    emptyVessels(clientId),
  ]);
  return NextResponse.json({ docs, equipments, emptyVessels: empty });
}

/**
 * Ações:
 * - { action: "manter", ids }: descarta o aviso/sugestão;
 * - { action: "criar", ids }: cadastra o vaso sugerido (TAG/série do PDF) e liga os documentos;
 * - { action: "foto", ids }: não é laudo (foto/QR code) → tipo Foto;
 * - { action: "limpar-vasos", clientId, equipmentIds }: desativa vasos sem documento e sem inspeção.
 */
export async function POST(req: NextRequest) {
  const session = await allowed();
  if (!session) return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x: unknown): x is string => typeof x === "string").slice(0, 2000) : []);
  const ids = strings(body.ids);
  const action = body.action || "manter";

  if (action === "limpar-vasos") {
    const clientId = String(body.clientId || "");
    const allowedIds = new Set((await emptyVessels(clientId)).map((e) => e.id));
    const targets = strings(body.equipmentIds).filter((id) => allowedIds.has(id));
    const { count } = await prisma.equipment.updateMany({ where: { id: { in: targets }, clientId }, data: { active: false } });
    console.log("[VINCULOS_LIMPAR_VASOS]", session.email, clientId, count);
    return NextResponse.json({ updated: count });
  }

  const docs = await prisma.clientDocument.findMany({ where: { id: { in: ids } }, select: { id: true, clientId: true, analysis: true } });

  if (action === "foto") {
    const { count } = await prisma.clientDocument.updateMany({ where: { id: { in: docs.map((d) => d.id) } }, data: { type: "FOTO", analysis: Prisma.DbNull } });
    return NextResponse.json({ updated: count });
  }

  if (action === "criar") {
    // Um vaso por TAG (laudo, ART e prontuário do mesmo vaso vão juntos).
    const groups = new Map<string, { clientId: string; tag: string; serial: string | null; ids: string[] }>();
    for (const d of docs) {
      const nv = (d.analysis as DocAnalysis | null)?.newVessel;
      if (!nv?.tag) continue;
      const key = `${d.clientId}|${compact(nv.tag)}`;
      const g = groups.get(key) || { clientId: d.clientId, tag: nv.tag, serial: nv.serial, ids: [] };
      g.ids.push(d.id);
      if (!g.serial && nv.serial) g.serial = nv.serial;
      groups.set(key, g);
    }
    let created = 0;
    let linked = 0;
    for (const g of Array.from(groups.values())) {
      const existing = (await prisma.equipment.findMany({ where: { clientId: g.clientId }, select: { id: true, tag: true, active: true } })).find(
        (e) => compact(e.tag) === compact(g.tag),
      );
      let equipmentId = existing?.id;
      if (existing && !existing.active) await prisma.equipment.update({ where: { id: existing.id }, data: { active: true } });
      if (!equipmentId) {
        const eq = await prisma.equipment.create({
          data: { clientId: g.clientId, tag: g.tag, type: "VASO_DE_PRESSAO", description: "Vaso de pressão", serialNumber: g.serial },
          select: { id: true },
        });
        equipmentId = eq.id;
        created++;
      }
      const r = await prisma.clientDocument.updateMany({ where: { id: { in: g.ids } }, data: { equipmentId, analysis: Prisma.DbNull } });
      linked += r.count;
    }
    console.log("[VINCULOS_CRIAR]", session.email, { created, linked });
    return NextResponse.json({ created, linked });
  }

  // manter
  for (const d of docs) {
    const a = (d.analysis as DocAnalysis | null) || { tags: [], serials: [], suggestion: null, at: new Date().toISOString() };
    await prisma.clientDocument.update({ where: { id: d.id }, data: { analysis: { ...a, dismissed: true, mismatch: false } } });
  }
  return NextResponse.json({ updated: docs.length });
}
