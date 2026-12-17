import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readReportFields, sanitizeReportFields } from "@/modules/report/templates/nr13/report-fields-2027";

/**
 * Campos complementares do laudo (template NR-13 2027): válvula, manômetro,
 * calibração, ultrassom, inspeção anterior. Ficam em metadata.reportFields.
 */

function parseMetadata(raw: unknown): Record<string, unknown> {
  let meta: unknown = raw;
  if (typeof meta === "string") {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  return meta && typeof meta === "object" && !Array.isArray(meta) ? (meta as Record<string, unknown>) : {};
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { id } = await params;
  const report = await prisma.technicalReport.findUnique({ where: { id }, select: { metadata: true } });
  if (!report) return NextResponse.json({ error: "Laudo não encontrado." }, { status: 404 });

  return NextResponse.json({ fields: readReportFields(report.metadata) });
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || typeof body.fields !== "object") {
    return NextResponse.json({ error: "Envie { fields: { ... } }." }, { status: 400 });
  }

  const report = await prisma.technicalReport.findUnique({
    where: { id },
    select: { status: true, metadata: true },
  });
  if (!report) return NextResponse.json({ error: "Laudo não encontrado." }, { status: 404 });
  if (report.status === "PUBLISHED" || report.status === "ARCHIVED") {
    return NextResponse.json(
      { error: "Laudo publicado ou arquivado não pode ser alterado." },
      { status: 409 }
    );
  }

  const fields = sanitizeReportFields(body.fields);
  const metadata = { ...parseMetadata(report.metadata), reportFields: fields };

  await prisma.technicalReport.update({
    where: { id },
    data: { metadata: JSON.stringify(metadata) },
  });

  return NextResponse.json({ fields });
}
