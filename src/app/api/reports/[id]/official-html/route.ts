import { NextRequest, NextResponse } from 'next/server';
import { canIssueFinalReport, getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { isClientLogoDocument } from '@/lib/client-logo';
import { normalizeNr13Layout, renderNr13Layout } from '@/modules/report/templates/nr13/layouts';
import { DEMO_COMPANY_INFO, resolveCompanyInfoFromEnv } from '@/modules/report/company-info';
import { LIVE_PHOTOS_ORDER, livePhotos, signInspectionPhotos } from '@/modules/report/live-photos';
import { assessTechnicalReportEmission, sanitizeForEmission } from '@/modules/report/safety/emission';

export const maxDuration = 60;

function parseJson(value: unknown) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) return new NextResponse('Não autenticado.', { status: 401 });
  if (!canIssueFinalReport(session.role)) return new NextResponse('Sem permissão para acessar o laudo oficial.', { status: 403 });

  const { id } = await params;
  const report = await prisma.technicalReport.findUnique({
    where: { id },
    include: {
      inspection: { include: { photos: { orderBy: LIVE_PHOTOS_ORDER }, equipment: { include: { client: { include: { documents: true } } } } } },
    },
  });

  if (!report) return new NextResponse('Laudo não encontrado.', { status: 404 });

  const assessment = assessTechnicalReportEmission({
    engineeringResults: parseJson(report.engineeringResults),
    metadata: parseJson(report.metadata),
    inspectionData: parseJson(report.inspectionData),
  });
  const demoMode = _request.nextUrl.searchParams.get('mode')?.toLowerCase() === 'demo';
  const layout = normalizeNr13Layout(_request.nextUrl.searchParams.get('layout'));
  if (!assessment.canEmitDefinitive && !demoMode) {
    return NextResponse.json({
      error: 'Prévia oficial bloqueada até a validação dos cálculos e do critério de pontos não medidos.',
      code: 'EMISSION_BLOCKED_UNVALIDATED_ENGINEERING',
      reasons: assessment.reasons,
    }, { status: 409 });
  }

  const inspectionData = parseJson(report.inspectionData) || {};
  await signInspectionPhotos((report.inspection as any).photos, report.id, inspectionData);
  const currentPhotos = livePhotos((report.inspection as any).photos);

  // O laudo guarda um snapshot do equipamento/cliente no momento da geração.
  // Mesclamos com o cadastro ATUAL para que alterações recentes apareçam.
  const storedEquipment: Record<string, any> = parseJson(report.equipmentData) || {};
  const storedClient: Record<string, any> = parseJson(report.clientData) || {};
  const dbEquipment: Record<string, any> = (report.inspection as any)?.equipment || {};
  const dbClient: Record<string, any> = dbEquipment.client || {};
  const equipmentFields = [
    'tag', 'artNumber', 'type', 'description', 'manufacturer', 'manufactureYear', 'serialNumber',
    'designCode', 'designPressureBar', 'designTempC', 'operatingPressureBar', 'operatingTempC',
    'mawpBar', 'hydroTestPressureBar', 'originalThicknessMm', 'minThicknessMm', 'headType',
    'headMaterial', 'bodyMaterial', 'headNominalThicknessMm', 'volumeLiters', 'corrosionAllowanceMm',
    'jointEfficiency', 'fluidType', 'fluidClass', 'riskGroup', 'nr13Category', 'lengthMm', 'totalLengthMm',
    'insideDiameterMm', 'orientation', 'jointType', 'installationLocation',
  ] as const;
  const equipment: Record<string, any> = {
    ...storedEquipment,
    siteName: dbEquipment.site?.name ?? storedEquipment.siteName,
  };
  for (const field of equipmentFields) {
    const item = dbEquipment[field];
    if (item !== null && item !== undefined && item !== '') equipment[field] = item;
  }
  const client: Record<string, any> = {
    ...storedClient,
    name: dbClient.companyName || storedClient.name,
    cnpj: dbClient.cnpj ?? storedClient.cnpj,
    address: dbClient.address ?? storedClient.address,
    addressNumber: dbClient.addressNumber ?? storedClient.addressNumber,
    neighborhood: dbClient.neighborhood ?? storedClient.neighborhood,
    zipCode: dbClient.zipCode ?? storedClient.zipCode,
    city: dbClient.city ?? storedClient.city,
    state: dbClient.state ?? storedClient.state,
    contactName: dbClient.contactName ?? storedClient.contactName,
    contactEmail: dbClient.contactEmail ?? storedClient.contactEmail,
    contactPhone: dbClient.contactPhone ?? storedClient.contactPhone,
    logoUrl:
      (dbClient.documents || []).find((document: any) => isClientLogoDocument(document))?.url ??
      storedClient.logoUrl ??
      storedClient.logo,
  };

  const document = {
    id: report.id,
    identification: {
      reportNumber: report.reportNumber,
      version: report.version,
      type: report.type,
      status: report.status,
      inspectionDate: report.inspectionDate,
      expiresAt: report.expiresAt,
       artNumber: report.artNumber || parseJson(report.equipmentData)?.artNumber || report.inspection.equipment.artNumber,
      inspectorId: report.inspectorId,
      inspectorName: report.inspectorName,
      engineerName: report.engineerName,
    },
    client,
    equipment,
    executiveSummary: parseJson(report.executiveSummary) || {
      overview: '',
      keyFindings: [],
      overallStatus: 'INDETERMINADO',
      criticalityLevel: 'LOW',
      requiresImmediateAction: false,
    },
    inspectionData: {
      ...inspectionData,
      ...(currentPhotos.length ? { photos: currentPhotos } : {}),
      fieldChecklist: inspectionData.fieldChecklist || (report.inspection as any).fieldChecklist || {},
    },
    engineeringResults: parseJson(report.engineeringResults) || { calculations: [], normativeReferences: [], formulaVersions: {} },
    technicalConclusion: parseJson(report.technicalConclusion) || {
      conclusion: 'INDETERMINADO',
      justification: '',
      riskFactors: [],
      complianceStatement: '',
    },
    recommendations: parseJson(report.recommendations) || {
      immediate: [],
      shortTerm: [],
      mediumTerm: [],
      longTerm: [],
      inspection: {},
    },
    nextInspection: parseJson(report.nextInspection) || {},
    attachments: {
      ...(parseJson(report.attachments) || {}),
      ...(currentPhotos.length ? { photos: [] } : {}),
      // Documentos anexados na inspeção + documentos do cadastro do cliente.
      documents: [
        ...(Array.isArray(parseJson(report.attachments)?.documents) ? parseJson(report.attachments).documents : []),
        ...((report.inspection.equipment.client as any).documents || []),
      ].map((item: any) => ({
          id: item.id,
          name: item.name || item.originalName,
          type: item.type || item.mimeType,
          url: item.url,
          description: item.description || item.mimeType,
          uploadedAt: item.uploadedAt || item.createdAt,
          uploadedBy: item.uploadedBy || item.uploadedById || '',
        })),
    },
    metadata: parseJson(report.metadata) || {},
    history: parseJson(report.history) || { versions: [], currentVersion: report.version, totalVersions: report.version },
    validations: parseJson(report.validations) || [],
    signatures: parseJson(report.signatures) || {
      requiredRoles: [],
      isComplete: false,
      missingRoles: [],
    },
  };

  // Defaults seguros: o template legado (2025) acessa arrays diretamente.
  if (!Array.isArray(document.inspectionData.measurements)) document.inspectionData.measurements = [];
  if (!Array.isArray(document.inspectionData.photos)) document.inspectionData.photos = [];
  if (!Array.isArray(document.attachments.photos)) document.attachments.photos = [];
  if (!Array.isArray(document.attachments.documents)) document.attachments.documents = [];
  if (!Array.isArray(document.attachments.calculations)) document.attachments.calculations = [];

  const company = demoMode ? DEMO_COMPANY_INFO : resolveCompanyInfoFromEnv();
  if (!company) {
    return NextResponse.json({
      error: 'Emissão definitiva bloqueada: faltam os dados institucionais da EngeServ.',
      code: 'DEFINITIVE_COMPANY_INFO_REQUIRED',
      required: ['REPORT_COMPANY_NAME', 'REPORT_COMPANY_CNPJ'],
    }, { status: 409 });
  }
  const renderedDocument = demoMode
    ? sanitizeForEmission({
        ...document,
        metadata: {
          ...(document.metadata || {}),
          companyName: company?.name,
          companySite: company?.website,
          companyEmail: company?.email,
        },
      }, 'DEMO', assessment)
    : document;

  return new NextResponse(renderNr13Layout(renderedDocument as any, company, layout), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `inline; filename="laudo-${report.reportNumber}.html"`,
      'Cache-Control': 'no-store',
    },
  });
}
