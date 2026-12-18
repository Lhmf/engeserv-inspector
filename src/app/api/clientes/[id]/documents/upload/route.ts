import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAllowedLibraryFile, LIBRARY_MAX_BYTES } from "@/lib/document-library";

/**
 * Gera a autorização para o navegador enviar o arquivo direto ao
 * armazenamento (sem passar pelo servidor do app, que limita o tamanho do
 * envio). Depois do envio, o navegador registra o documento em
 * POST /api/clientes/[id]/documents.
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Armazenamento de documentos não está configurado." }, { status: 503 });
  }
  const client = await prisma.client.findUnique({ where: { id: params.id }, select: { id: true, active: true } });
  if (!client || !client.active) return NextResponse.json({ error: "Cliente não encontrado." }, { status: 404 });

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
  return NextResponse.json({ direct: !!process.env.BLOB_READ_WRITE_TOKEN });
}
