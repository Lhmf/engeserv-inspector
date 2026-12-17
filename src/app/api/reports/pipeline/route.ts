import { NextRequest, NextResponse } from "next/server";
import { getSession, canApproveInspection } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { InspectionReportPipeline } from "@/modules/report/pipeline/service";
import { getMissingTechnicalFields, isTechnicalDataError } from "@/modules/report/pipeline/technical-data";
import { assessTechnicalReportEmission } from "@/modules/report/safety/emission";

const pipeline = new InspectionReportPipeline();

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const reportId = searchParams.get("id");
  const inspectionId = searchParams.get("inspectionId");

  if (!reportId && !inspectionId) {
    return NextResponse.json({ error: "Parâmetro id ou inspectionId obrigatório." }, { status: 400 });
  }

  try {
    // If we have an inspectionId, run the pipeline to generate the report
    if (inspectionId) {
      const inspection = await prisma.inspection.findUnique({
        where: { id: inspectionId },
        select: { id: true, equipmentId: true },
      });

      if (!inspection) {
        return NextResponse.json({ error: "Inspeção não encontrada." }, { status: 404 });
      }

      const result = await pipeline.execute({
        inspectionId,
        equipmentId: inspection.equipmentId,
        options: {
          templateId: "DEFAULT_NR13",
          templateVersion: "1.0",
          includeSimulations: true,
          initiatedBy: {
            id: session.userId,
            name: session.name,
            role: session.role === "ADMIN_MASTER" ? "MANAGER" : session.role === "GESTOR" ? "ENGINEER" : "INSPECTOR",
          },
        },
      });

      if (!result.success || !result.report) {
        return NextResponse.json({ error: "Falha ao gerar laudo", details: result.errors.map((e: any) => e.message) }, { status: 500 });
      }

      // Retornar o reportId real do banco (salvo no SAVE_DRAFT)
      return NextResponse.json({ 
        report: result.report, 
        reportId: result.report.id,
        technicalReportId: result.steps.find(s => s.step === 'SAVE_DRAFT')?.data?.savedReportId 
      });
    }

    // Buscar laudo real persistido pelo reportId
    if (reportId) {
      const technicalReport = await prisma.technicalReport.findUnique({
        where: { id: reportId },
        include: {
          inspection: {
            include: {
              equipment: {
                include: { client: true },
              },
            },
          },
        },
      });

      if (!technicalReport) {
        return NextResponse.json({ error: "Laudo não encontrado." }, { status: 404 });
      }

      // Reconstruir o objeto TechnicalReport a partir dos dados JSON salvos
            const parseJson = (data: any) => {
              if (typeof data !== 'string') return data;
              try { return JSON.parse(data); } catch { return null; }
            };
            const report = {
              id: technicalReport.id,
              identification: {
                reportNumber: technicalReport.reportNumber,
                version: technicalReport.version,
                type: technicalReport.type,
                status: technicalReport.status,
                artNumber: technicalReport.artNumber || (parseJson(technicalReport.equipmentData)?.artNumber ?? technicalReport.inspection.equipment.artNumber),
                inspectionDate: technicalReport.inspectionDate,
                createdAt: technicalReport.createdAt,
                updatedAt: technicalReport.updatedAt,
                issuedAt: technicalReport.issuedAt,
                expiresAt: technicalReport.expiresAt,
                inspectorId: technicalReport.inspectorId,
                inspectorName: technicalReport.inspectorName,
                engineerId: technicalReport.engineerId,
                engineerName: technicalReport.engineerName,
                managerId: technicalReport.managerId,
                managerName: technicalReport.managerName,
              },
              client: parseJson(technicalReport.clientData),
              equipment: parseJson(technicalReport.equipmentData),
              executiveSummary: parseJson(technicalReport.executiveSummary),
              inspectionData: parseJson(technicalReport.inspectionData),
              engineeringResults: parseJson(technicalReport.engineeringResults),
              technicalConclusion: parseJson(technicalReport.technicalConclusion),
              recommendations: parseJson(technicalReport.recommendations),
              nextInspection: parseJson(technicalReport.nextInspection),
              attachments: parseJson(technicalReport.attachments),
              history: parseJson(technicalReport.history),
              validations: parseJson(technicalReport.validations),
              signatures: parseJson(technicalReport.signatures),
              metadata: parseJson(technicalReport.metadata),
            };

      const emissionAssessment = assessTechnicalReportEmission({
        engineeringResults: report.engineeringResults,
        inspectionData: report.inspectionData,
        metadata: report.metadata,
      });
      return NextResponse.json({ report, reportId: technicalReport.id, emissionAssessment });
    }

    return NextResponse.json({ error: "Laudo não encontrado em armazenamento permanente." }, { status: 404 });

  } catch (error: any) {
      console.error("[REPORT_PIPELINE_GET_ERROR]", error?.message ?? error);
      return NextResponse.json({ error: "Não foi possível carregar o laudo." }, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body || !body.inspectionId) {
    return NextResponse.json({ error: "inspectionId é obrigatório." }, { status: 400 });
  }

  const { inspectionId, equipmentId, options } = body;

  try {
    // Validate inspection exists and is ready
    const inspection = await prisma.inspection.findUnique({
      where: { id: inspectionId },
      select: {
        id: true,
        status: true,
        equipmentId: true,
        inspectorId: true,
        equipment: { select: { id: true, tag: true, originalThicknessMm: true, minThicknessMm: true, designPressureBar: true } },
        inspector: { select: { id: true, name: true } },
      },
    });

    if (!inspection) {
      return NextResponse.json({ error: "Inspeção não encontrada." }, { status: 404 });
    }

    // Verificar se a inspeção está em status válido para gerar laudo
    if (inspection.status === 'EM_ANDAMENTO' && session.role !== 'ADMIN_MASTER') {
      return NextResponse.json({ error: "Inspeção ainda está em andamento. Envie para aprovação primeiro." }, { status: 400 });
    }
    if (inspection.status === 'REJEITADA') {
      return NextResponse.json({ error: "Inspeção foi rejeitada. Não é possível gerar laudo." }, { status: 400 });
    }
    // Gestor/Admin podem gerar a prévia do laudo para decidir a aprovação.
    if (inspection.status === 'AGUARDANDO_APROVACAO' && !canApproveInspection(session.role)) {
      return NextResponse.json({ error: "Inspeção aguardando aprovação de um Gestor. O laudo é gerado após a aprovação." }, { status: 400 });
    }

    const eqId = equipmentId || inspection.equipmentId;

    const missingFields = getMissingTechnicalFields(inspection.equipment);
    if (missingFields.length > 0) {
      return NextResponse.json({
        code: "EQUIPMENT_TECHNICAL_DATA_REQUIRED",
        error: "Complete a ficha técnica do equipamento antes de gerar o laudo.",
        explanation: "Esses dados são necessários para calcular a integridade do equipamento. Nenhum valor foi inventado.",
        missingFields,
        equipmentId: eqId,
        editUrl: `/equipamentos/${eqId}/editar`,
      }, { status: 422 });
    }

    // Execute the pipeline
    const result = await pipeline.execute({
      inspectionId,
      equipmentId: eqId,
      options: {
        templateId: options?.templateId || "DEFAULT_NR13",
        templateVersion: options?.templateVersion || "1.0",
        includeSimulations: options?.includeSimulations !== false,
        initiatedBy: {
          id: session.userId,
          name: session.name,
          role: session.role === "ADMIN_MASTER" ? "MANAGER" : session.role === "GESTOR" ? "ENGINEER" : "INSPECTOR",
        },
        skipSteps: options?.skipSteps,
      },
    });

    if (!result.success) {
      const errorMessages = result.errors.map(e => e.message);
      const failedSteps = result.steps.filter(s => s.status === 'FAILED').map(s => ({
        step: s.step,
        message: s.message,
        error: s.error?.message,
      }));
      if (errorMessages.some(isTechnicalDataError)) {
        const equipment = await prisma.equipment.findUnique({ where: { id: eqId } });
        return NextResponse.json({
          code: "EQUIPMENT_TECHNICAL_DATA_REQUIRED",
          error: "Complete a ficha técnica do equipamento antes de gerar o laudo.",
          explanation: "Esses dados são necessários para calcular a integridade do equipamento. Nenhum valor foi inventado.",
          missingFields: getMissingTechnicalFields(equipment as Record<string, unknown> | null),
          equipmentId: eqId,
          editUrl: `/equipamentos/${eqId}/editar`,
          details: errorMessages,
        }, { status: 422 });
      }
      const incompleteTechnicalData = errorMessages.some((message) =>
        message.includes("Campos obrigatórios ausentes") || message.includes("ficha técnica")
      );
      return NextResponse.json({
        error: errorMessages.join('; ') || 'Pipeline falhou ao gerar laudo',
        details: errorMessages,
        failedSteps,
        steps: result.steps.map(s => ({ step: s.step, status: s.status, message: s.message })),
      }, { status: incompleteTechnicalData ? 422 : 500 });
    }

    // Buscar o ID real do TechnicalReport salvo no banco
    const technicalReport = await prisma.technicalReport.findUnique({
      where: { inspectionId },
    });

    const emissionAssessment = result.report
      ? assessTechnicalReportEmission(result.report)
      : null;
    return NextResponse.json({
      success: true,
      report: result.report,
      reportId: result.report?.id,
      technicalReportId: technicalReport?.id,
      emissionAssessment,
      steps: result.steps.map(s => ({ step: s.step, status: s.status })),
    });

  } catch (error: any) {
    console.error("[REPORT_PIPELINE_POST_ERROR]", error?.message ?? error);
    return NextResponse.json({ error: "Não foi possível gerar o laudo." }, { status: 503 });
  }
}
