import { CLIENT_LOGO_PREFIX } from "@/lib/client-logo";
import { LIBRARY_DOCUMENT_INCLUDE, toLibraryDocument } from "@/lib/library-serialize";
import { NextRequest, NextResponse } from "next/server";
import { head } from "@vercel/blob";
import { r2Configured, r2Head, r2KeyFromUrl, storageConfigured } from "@/lib/r2";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getStorage } from "@/modules/storage";
import { DOCUMENT_TYPE_VALUES, isAllowedLibraryFile, LIBRARY_MAX_BYTES, safeStorageName, type DocumentTypeValue } from "@/lib/document-library";

export const maxDuration = 60;

export async function GET(_: NextRequest, { params }: { params: { id: string } }) {
  if (!await getSession()) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const documents = await prisma.clientDocument.findMany({
    where: { clientId: params.id, NOT: { originalName: { startsWith: CLIENT_LOGO_PREFIX } } },
    include: LIBRARY_DOCUMENT_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ documents: documents.map(toLibraryDocument) });
}

type Meta = {
  type?: unknown; siteId?: unknown; equipmentId?: unknown; folder?: unknown; documentDate?: unknown; notes?: unknown; validUntil?: unknown; visibleToClient?: unknown;
};

/** Confere tipo, frente e vaso informados (precisam ser deste cliente). */
async function readMeta(clientId: string, meta: Meta) {
  const type = String(meta.type || "");
  if (!DOCUMENT_TYPE_VALUES.includes(type as DocumentTypeValue)) return { error: "Informe o tipo do documento." };
  const siteId = typeof meta.siteId === "string" && meta.siteId ? meta.siteId : null;
  if (siteId && !(await prisma.clientSite.findFirst({ where: { id: siteId, clientId }, select: { id: true } }))) {
    return { error: "Frente inválida para este cliente." };
  }
  const equipmentId = typeof meta.equipmentId === "string" && meta.equipmentId ? meta.equipmentId : null;
  if (equipmentId && !(await prisma.equipment.findFirst({ where: { id: equipmentId, clientId }, select: { id: true } }))) {
    return { error: "Equipamento inválido para este cliente." };
  }
  const folder = typeof meta.folder === "string" && meta.folder.trim() ? meta.folder.trim().slice(0, 300) : null;
  const notes = typeof meta.notes === "string" && meta.notes.trim() ? meta.notes.trim().slice(0, 2000) : null;
  let documentDate: Date | null = null;
  if (typeof meta.documentDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.documentDate)) {
    documentDate = new Date(`${meta.documentDate}T12:00:00Z`);
  }
  let validUntil: Date | null = null;
  if (typeof meta.validUntil === "string" && /^\d{4}-\d{2}-\d{2}$/.test(meta.validUntil)) {
    validUntil = new Date(`${meta.validUntil}T12:00:00Z`);
  }
  const visibleToClient = meta.visibleToClient === true || meta.visibleToClient === "true";
  return { data: { type: type as DocumentTypeValue, siteId, equipmentId, folder, notes, documentDate, validUntil, visibleToClient } };
}

const include = {
  site: { select: { id: true, name: true } },
  equipment: { select: { id: true, tag: true } },
  uploadedBy: { select: { name: true } },
};

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const client = await prisma.client.findUnique({ where: { id: params.id }, select: { id: true } });
  if (!client) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });

  // 1) Registro de um arquivo que o navegador já enviou direto ao armazenamento.
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const body = await req.json().catch(() => null);
    if (!body?.url || !body?.originalName) return NextResponse.json({ error: "Dados do arquivo incompletos." }, { status: 400 });
    let url: URL;
    try { url = new URL(String(body.url)); } catch { return NextResponse.json({ error: "Endereço do arquivo inválido." }, { status: 400 }); }
    const pathname = decodeURIComponent(url.pathname.replace(/^\//, ""));
    let sizeBytes = Number(body.sizeBytes) || 0;
    let mimeType = String(body.mimeType || "") || "application/octet-stream";
    const r2Key = r2Configured() ? r2KeyFromUrl(url.toString()) : null;
    const storedKey = r2Key ?? pathname;
    if (!storedKey.startsWith(`engeserv/clients/${client.id}/library/`) || (!r2Key && (url.protocol !== "https:" || !url.hostname.endsWith(".blob.vercel-storage.com")))) {
      return NextResponse.json({ error: "Arquivo fora da biblioteca deste cliente." }, { status: 400 });
    }
    try {
      const info = r2Key ? await r2Head(r2Key) : await head(url.toString()).then((i) => ({ size: i.size, contentType: i.contentType }));
      if (!info) throw new Error("não encontrado");
      sizeBytes = info.size || sizeBytes;
      if (info.contentType && info.contentType !== "application/octet-stream") mimeType = info.contentType;
    } catch {
      return NextResponse.json({ error: "Arquivo não encontrado no armazenamento." }, { status: 400 });
    }
    const meta = await readMeta(client.id, body);
    if ("error" in meta) return NextResponse.json({ error: meta.error }, { status: 400 });
    const document = await prisma.clientDocument.create({
      data: {
        clientId: client.id,
        ...meta.data,
        originalName: String(body.originalName).split("/").pop()!.slice(0, 250),
        storedName: storedKey,
        url: url.toString(),
        mimeType,
        sizeBytes,
        uploadedById: session.userId,
      },
      include,
    });
    return NextResponse.json({ document }, { status: 201 });
  }

  // 2) Envio pelo servidor (arquivos pequenos e logo do cliente).
  const data = await req.formData();
  const file = data.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Selecione um arquivo." }, { status: 400 });
  const isLogo = file.name.startsWith("[LOGO] ") || String(data.get("originalName") || "").startsWith("[LOGO] ");
  if (!isLogo && !isAllowedLibraryFile(file.name)) return NextResponse.json({ error: "Tipo de arquivo não aceito." }, { status: 400 });
  if (file.size <= 0) return NextResponse.json({ error: "O arquivo chegou vazio (0 bytes). Se está no OneDrive/Google Drive, baixe-o antes de enviar." }, { status: 400 });
  if (file.size > LIBRARY_MAX_BYTES) return NextResponse.json({ error: "Arquivo maior que 200 MB." }, { status: 400 });
  const meta = await readMeta(client.id, Object.fromEntries(data.entries()));
  if ("error" in meta) return NextResponse.json({ error: meta.error }, { status: 400 });

  let url: string;
  let storedName: string;
  if (storageConfigured()) {
    const upload = await (await getStorage()).upload(file, `clients/${client.id}/documents/${Date.now()}-${safeStorageName(file.name)}`);
    url = upload.url;
    storedName = upload.pathname;
  } else if (process.env.DOCUMENTS_DEV_INLINE === "1" && file.size < 2 * 1024 * 1024) {
    // Só para testes locais, sem armazenamento configurado.
    url = `data:${file.type || "application/octet-stream"};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
    storedName = `dev/${file.name}`;
  } else {
    return NextResponse.json({ error: "Armazenamento de documentos não está configurado." }, { status: 503 });
  }
  const originalName = String(data.get("originalName") || file.name).split("/").pop()!.slice(0, 250);
  const document = await prisma.clientDocument.create({
    data: { clientId: client.id, ...meta.data, originalName, storedName, url, mimeType: file.type || "application/octet-stream", sizeBytes: file.size, uploadedById: session.userId },
    include,
  });
  return NextResponse.json({ document }, { status: 201 });
}
