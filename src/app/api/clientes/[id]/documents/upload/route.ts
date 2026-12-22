import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAllowedLibraryFile, LIBRARY_MAX_BYTES } from "@/lib/document-library";
import { r2ConfigProblem, r2Configured, r2PresignPut, r2PublicUrl, randomSuffix } from "@/lib/r2";

/**
 * Gera a autorização para o navegador enviar o arquivo direto ao
 * armazenamento (sem passar pelo servidor do app, que limita o tamanho do
 * envio). Depois do envio, o navegador registra o documento em
 * POST /api/clientes/[id]/documents.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!r2Configured() && !process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Armazenamento de documentos não está configurado." }, { status: 503 });
  }
  const client = await prisma.client.findUnique({ where: { id: params.id }, select: { id: true, active: true } });
  if (!client || !client.active) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });

  // Cloudflare R2: devolve uma URL assinada para o navegador enviar direto.
  if (r2Configured()) {
    const problem = r2ConfigProblem();
    if (problem) {
      console.error("[R2_CONFIG]", problem);
      return NextResponse.json({ error: `Armazenamento mal configurado na Vercel. ${problem}` }, { status: 503 });
    }
    const body = await req.json().catch(() => null);
    const pathname = String(body?.pathname || "");
    const size = Number(body?.size) || 0;
    if (!pathname.startsWith(`engeserv/clients/${client.id}/library/`) || pathname.includes("..")) {
      return NextResponse.json({ error: "Caminho de arquivo inválido." }, { status: 400 });
    }
    if (!isAllowedLibraryFile(pathname)) return NextResponse.json({ error: "Tipo de arquivo não aceito." }, { status: 400 });
    if (size <= 0) return NextResponse.json({ error: "O arquivo chegou vazio (0 bytes) do computador. Se está no OneDrive/Google Drive, baixe-o antes de enviar." }, { status: 400 });
    if (size > LIBRARY_MAX_BYTES) return NextResponse.json({ error: "Arquivo maior que 200 MB." }, { status: 400 });
    const dot = pathname.lastIndexOf(".");
    const key = dot > pathname.lastIndexOf("/") ? `${pathname.slice(0, dot)}-${randomSuffix()}${pathname.slice(dot)}` : `${pathname}-${randomSuffix()}`;
    try {
      return NextResponse.json({ uploadUrl: await r2PresignPut(key), url: r2PublicUrl(key), key });
    } catch (error) {
      console.error("[R2_PRESIGN]", error);
      return NextResponse.json({ error: "Não foi possível autorizar o envio ao Cloudflare R2. Confira as variáveis R2_* na Vercel." }, { status: 500 });
    }
  }

  const body = (await req.json()) as HandleUploadBody;
  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        if (!pathname.startsWith(`engeserv/clients/${client.id}/library/`)) {
          throw new Error("Caminho de arquivo inválido.");
        }
        if (!isAllowedLibraryFile(pathname)) {
          throw new Error("Tipo de arquivo não aceito.");
        }
        return {
          maximumSizeInBytes: LIBRARY_MAX_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ clientId: client.id, userId: session.userId }),
        };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message || "Falha ao autorizar o envio." }, { status: 400 });
  }
}

/** Informa se o envio direto ao armazenamento está disponível. */
export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  return NextResponse.json({ direct: r2Configured() || !!process.env.BLOB_READ_WRITE_TOKEN, mode: r2Configured() ? "r2" : "blob" });
}
