import bcrypt from "bcryptjs";
import { del } from "@vercel/blob";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { r2Configured, r2Delete, r2KeyFromUrl } from "@/lib/r2";
import type { SessionPayload } from "@/lib/auth";

const CHUNK = 500;

/** Confere a senha de login do administrador que está fazendo a ação. */
export async function checkAdminPassword(session: SessionPayload, password: unknown): Promise<string | null> {
  if (session.role !== "ADMIN_MASTER") return "Só o administrador pode fazer isso.";
  if (typeof password !== "string" || !password) return "Digite a sua senha de login.";
  const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { passwordHash: true, active: true } });
  if (!user?.active || !(await bcrypt.compare(password, user.passwordHash))) return "Senha incorreta.";
  return null;
}

/** Tira os documentos da biblioteca e guarda na lixeira (arquivo continua no armazenamento). */
export async function moveToTrash(ids: string[], session: SessionPayload): Promise<number> {
  let moved = 0;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const docs = await prisma.clientDocument.findMany({
      where: { id: { in: ids.slice(i, i + CHUNK) } },
      include: { client: { select: { companyName: true } } },
    });
    if (!docs.length) continue;
    await prisma.$transaction([
      prisma.clientDocumentTrash.createMany({
        data: docs.map(({ client, ...d }) => ({
          id: d.id,
          clientId: d.clientId,
          clientName: client.companyName,
          type: d.type,
          originalName: d.originalName,
          url: d.url,
          sizeBytes: d.sizeBytes,
          data: JSON.parse(JSON.stringify(d)) as Prisma.InputJsonValue,
          deletedById: session.userId,
          deletedByName: session.name || session.email || "—",
        })),
        skipDuplicates: true,
      }),
      prisma.clientDocument.deleteMany({ where: { id: { in: docs.map((d) => d.id) } } }),
    ]);
    moved += docs.length;
  }
  return moved;
}

const date = (v: unknown) => (typeof v === "string" && v ? new Date(v) : null);

/** Devolve documentos da lixeira para a biblioteca. Vaso/frente apagados nesse meio tempo ficam em branco. */
export async function restoreFromTrash(ids: string[] | "all", session: SessionPayload) {
  const rows = await prisma.clientDocumentTrash.findMany({ where: ids === "all" ? {} : { id: { in: ids } } });
  const clientIds = new Set((await prisma.client.findMany({ where: { id: { in: Array.from(new Set(rows.map((r) => r.clientId))) } }, select: { id: true } })).map((c) => c.id));
  const datas = rows.map((r) => r.data as Record<string, unknown>);
  const pick = (key: string) => Array.from(new Set(datas.map((d) => d[key]).filter((v): v is string => typeof v === "string")));
  const [equipments, sites, users] = await Promise.all([
    prisma.equipment.findMany({ where: { id: { in: pick("equipmentId") } }, select: { id: true } }),
    prisma.clientSite.findMany({ where: { id: { in: pick("siteId") } }, select: { id: true } }),
    prisma.user.findMany({ where: { id: { in: pick("uploadedById") } }, select: { id: true } }),
  ]);
  const eq = new Set(equipments.map((e) => e.id));
  const st = new Set(sites.map((s) => s.id));
  const us = new Set(users.map((u) => u.id));

  let restored = 0;
  let skipped = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK).filter((r) => {
      if (clientIds.has(r.clientId)) return true;
      skipped++;
      return false;
    });
    if (!batch.length) continue;
    const data = batch.map((r) => {
      const d = r.data as Record<string, any>;
      return {
        id: r.id,
        clientId: r.clientId,
        siteId: d.siteId && st.has(d.siteId) ? d.siteId : null,
        type: d.type,
        originalName: d.originalName,
        storedName: d.storedName,
        url: d.url,
        mimeType: d.mimeType,
        sizeBytes: d.sizeBytes,
        uploadedById: us.has(d.uploadedById) ? d.uploadedById : session.userId,
        createdAt: date(d.createdAt) || new Date(),
        equipmentId: d.equipmentId && eq.has(d.equipmentId) ? d.equipmentId : null,
        folder: d.folder ?? null,
        documentDate: date(d.documentDate),
        notes: d.notes ?? null,
        validUntil: date(d.validUntil),
        visibleToClient: d.visibleToClient === true,
        linkedEquipmentIds: Array.isArray(d.linkedEquipmentIds) ? d.linkedEquipmentIds.filter((id: string) => eq.has(id)) : [],
      };
    });
    await prisma.$transaction([
      prisma.clientDocument.createMany({ data, skipDuplicates: true }),
      prisma.clientDocumentTrash.deleteMany({ where: { id: { in: batch.map((r) => r.id) } } }),
    ]);
    restored += batch.length;
  }
  return { restored, skipped };
}

async function deleteStoredFile(url: string) {
  const key = r2Configured() ? r2KeyFromUrl(url) : null;
  if (key) return r2Delete(key);
  if (process.env.BLOB_READ_WRITE_TOKEN && /\.blob\.vercel-storage\.com\//.test(url)) return del(url);
}

/** Apaga de vez (arquivo + registro), dentro de um limite de tempo; devolve quantos faltam. */
export async function purgeTrash(ids: string[] | "all", budgetMs = 45_000) {
  const started = Date.now();
  const where = ids === "all" ? {} : { id: { in: ids } };
  let purged = 0;
  while (Date.now() - started < budgetMs) {
    const rows = await prisma.clientDocumentTrash.findMany({ where, select: { id: true, url: true }, take: 50 });
    if (!rows.length) break;
    // Mesmo arquivo pode estar em uso por outro documento (cópia): só apaga se ninguém mais usa.
    const inUse = new Set(
      (await prisma.clientDocument.findMany({ where: { url: { in: rows.map((r) => r.url) } }, select: { url: true } })).map((d) => d.url),
    );
    await Promise.all(rows.filter((r) => !inUse.has(r.url)).map((r) => deleteStoredFile(r.url).catch(() => undefined)));
    await prisma.clientDocumentTrash.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    purged += rows.length;
  }
  const remaining = await prisma.clientDocumentTrash.count({ where });
  return { purged, remaining };
}
