import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { storageConfigured } from "@/lib/r2";
import { getStorage } from "@/modules/storage";
import { validatePhotoUpload } from "@/lib/upload-validation";

export const maxDuration = 60;

/** Sequência das fotos do laudo (mesma ordem das páginas 7 a 10). */
const RESTORE_SEQUENCE = [
  "VISTA_GERAL", "VASO_LOCAL", "PLACA", "VALVULA", "VALVULA",
  "MANOMETRO", "MANOMETRO", "ULTRASSOM", "MENOR_ESP_CASCO", "MENOR_ESP_TAMPO",
] as const;

/**
 * Repõe as fotos do laudo em ordem: uma chamada por foto (?index=0..9).
 * Na primeira (index=0) apaga as fotos atuais dessas categorias.
 * Só gestor e administrador; vale para inspeção já enviada/aprovada.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  if (session.role !== "GESTOR" && session.role !== "ADMIN_MASTER") {
    return NextResponse.json({ error: "Só gestor ou administrador." }, { status: 403 });
  }
  if (!storageConfigured()) return NextResponse.json({ error: "Armazenamento não configurado." }, { status: 503 });
  const { id } = await params;
  const index = Number(new URL(req.url).searchParams.get("index"));
  if (!Number.isInteger(index) || index < 0 || index >= RESTORE_SEQUENCE.length) {
    return NextResponse.json({ error: "Posição inválida." }, { status: 400 });
  }
  const inspection = await prisma.inspection.findUnique({ where: { id }, select: { id: true } });
  if (!inspection) return NextResponse.json({ error: "Inspeção não encontrada." }, { status: 404 });
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Envie a foto." }, { status: 400 });
  const uploadError = validatePhotoUpload(file);
  if (uploadError) return NextResponse.json({ error: uploadError }, { status: 400 });

  const category = RESTORE_SEQUENCE[index];
  const storage = await getStorage();
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  let result;
  try {
    result = await storage.upload(file, `inspections/${id}/${String(index + 1).padStart(2, "0")}-${category.toLowerCase()}-${Date.now()}.${ext}`);
  } catch (e) {
    console.error("[FOTOS_REPOSTAS_ERRO]", id, index + 1, (e as Error).message);
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }

  if (index === 0) {
    await prisma.inspectionPhoto.deleteMany({ where: { inspectionId: id, category: { in: [...new Set(RESTORE_SEQUENCE)] as any } } });
  }
  const photo = await prisma.inspectionPhoto.create({
    data: { inspectionId: id, url: result.url, category: category as any, order: index, uploadedById: session.userId },
  });
  console.log("[FOTOS_REPOSTAS]", session.email, id, index + 1, category);
  return NextResponse.json({ photo });
}
