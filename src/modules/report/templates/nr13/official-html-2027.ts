import type { TechnicalReport } from '../../types';
import type { CompanyInfo } from './types';
import {
  ENGSERV_LOGO_DATA_URI,
  EQUIPMENT_DIAGRAM_DATA_URI,
  NR13_2027_TEMPLATE,
} from './official-html-2027-assets';
import { NR13_2027_FIELD_DEFS, readReportFields } from './report-fields-2027';

/**
 * Renderizador do laudo NR-13 - modelo 2027.
 *
 * Usa como base o template A4 do modelo oficial e substitui as variaveis
 * {{...}} pelos dados do laudo. O template e os logos sao embutidos no
 * bundle para funcionar em ambiente serverless.
 */

const TRANSPARENT_GIF =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const IMAGE_PLACEHOLDER = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="520" viewBox="0 0 900 520">' +
    '<rect x="8" y="8" width="884" height="504" fill="#f8fafc" stroke="#94a3b8" stroke-width="6" stroke-dasharray="18 12"/>' +
    '<g fill="#64748b" font-family="Arial" text-anchor="middle">' +
    '<text x="450" y="245" font-size="40" font-weight="700">ADICIONAR IMAGEM</text>' +
    '<text x="450" y="295" font-size="26">Registro fotografico da inspecao</text>' +
    '</g></svg>',
).toString('base64')}`;

const ANNEX_PLACEHOLDER = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100" viewBox="0 0 900 1100">' +
    '<rect x="8" y="8" width="884" height="1084" fill="#f8fafc" stroke="#94a3b8" stroke-width="6" stroke-dasharray="18 12"/>' +
    '<g fill="#64748b" font-family="Arial" text-anchor="middle">' +
    '<text x="450" y="530" font-size="40" font-weight="700">ANEXAR DOCUMENTO</text>' +
    '<text x="450" y="580" font-size="26">Imagem (PNG/JPG) de cada pagina do certificado</text>' +
    '</g></svg>',
).toString('base64')}`;

/** Espaco reservado menor da ultima pagina (o resto da folha fica para a assinatura). */
const ANNEX_PLACEHOLDER_SMALL = `data:image/svg+xml;base64,${Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="564" viewBox="0 0 900 564">' +
    '<rect x="8" y="8" width="884" height="548" fill="#f8fafc" stroke="#94a3b8" stroke-width="6" stroke-dasharray="18 12"/>' +
    '<g fill="#64748b" font-family="Arial" text-anchor="middle">' +
    '<text x="450" y="270" font-size="40" font-weight="700">ANEXAR DOCUMENTO</text>' +
    '<text x="450" y="320" font-size="26">Imagem (PNG/JPG) da ultima pagina do documento</text>' +
    '</g></svg>',
).toString('base64')}`;

/**
 * Anexos do modelo 2027 que recebem documentos externos (imagens).
 * Um documento entra no anexo quando o nome/descricao cita "Anexo II" etc.
 * ou contem uma das palavras-chave.
 */
const ANNEX_MATCHERS: Record<string, RegExp[]> = {
  ii: [/\bultrassom\b/, /medi(dor|cao) de espessura/],
  iii: [/manometro digital/, /\bpadrao\b/, /\brbc\b/, /\binmetro\b/],
  iv: [/\bbomba\b/],
  v: [/certificado de calibracao do manometro/, /certificado do manometro(?! padrao)/],
  vi: [/\bpsv\b/, /valvula de seguranca/],
  vii: [/\bart\b/, /anotacao de responsabilidade/],
};

/**
 * Separa numero, bairro e CEP quando o cadastro do cliente guarda o endereco
 * inteiro numa linha so ("Rua X, 123 - Bairro, 12345-678").
 */
/** Caixa alta (padrão das tabelas de identificação e classificação do modelo). */
const upper = (v: unknown) => (v === null || v === undefined ? v : String(v).toLocaleUpperCase('pt-BR'));

export function splitClientAddress(address: unknown) {
  let rest = String(address || '').replace(/\s+/g, ' ').trim();
  const out = { street: '', number: '', district: '', zip: '' };
  const zip = rest.match(/\b(?:cep:?\s*)?(\d{5})-?(\d{3})\b/i);
  if (zip) {
    out.zip = `${zip[1]}-${zip[2]}`;
    rest = rest.replace(zip[0], '').replace(/[\s,;-]+$/, '').replace(/^[\s,;-]+/, '').replace(/\s*,\s*,/g, ',');
  }
  const dash = rest.split(/\s+-\s+/);
  if (dash.length > 1) {
    rest = dash[0];
    out.district = dash.slice(1).join(' - ').split(',')[0].trim();
  }
  const num = rest.match(/,?\s*(?:n[º°o]\.?\s*)?(\d+[a-z]?|s\/?n\.?)\s*$/i);
  if (num && num.index !== undefined && num.index > 0 && /,|n[º°o]/i.test(num[0])) {
    out.number = num[1].toUpperCase().replace(/^SN\.?$/, 'S/N');
    rest = rest.slice(0, num.index);
  }
  out.street = rest.replace(/[\s,]+$/, '').trim();
  return out;
}

// Empresa inspetora do modelo (EDISON APARECIDO CORREIA-ME). Completa os dados
// que nao vierem da configuracao quando o CNPJ for o dela (ou nao houver empresa).
const EMPRESA_MODELO = {
  name: 'EDISON APARECIDO CORREIA-ME',
  cnpj: '22.358.377/0001-50',
  stateRegistration: '259.021.600.115',
  address: 'BELARMINO SILVA FRANÇA',
  addressNumber: '1035',
  district: 'LARANJEIRA',
  city: 'CASTILHO',
  zipCode: '16920-300',
  state: 'SÃO PAULO',
  phone: '(18) 996386770',
  email: 'edison@engenhariaeinspecoes.com.br',
  website: 'www.engenhariaeinspecoes.com.br',
};

function withModelCompany(company?: CompanyInfo): Partial<CompanyInfo> {
  const digits = (s: unknown) => String(s || '').replace(/\D/g, '');
  if (!company || company.isDemoPlaceholder || !company.cnpj || digits(company.cnpj) === digits(EMPRESA_MODELO.cnpj)) {
    const merged: Record<string, unknown> = { ...EMPRESA_MODELO };
    for (const [k, v] of Object.entries(company || {})) if (v) merged[k] = v;
    if (company?.isDemoPlaceholder) merged.name = EMPRESA_MODELO.name;
    return merged as Partial<CompanyInfo>;
  }
  return company;
}

function isImageDocument(doc: Record<string, any>): boolean {
  const url = doc?.url;
  if (!renderableImage(url)) return false;
  return (
    /^data:image\//i.test(url) ||
    /\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(url) ||
    /^image\//i.test(String(doc.mimeType || doc.type || '')) ||
    /^(png|jpe?g|webp|gif)$/i.test(String(doc.type || ''))
  );
}

function annexImages(documents: Record<string, any>[], id: string): string[] {
  const explicit = new RegExp(`\\banexo\\s*${id}\\b`);
  const labelled = (d: Record<string, any>) =>
    normalise(`${d.name || ''} ${d.description || ''} ${d.category || ''}`);
  const images = documents.filter(isImageDocument);
  const byExplicit = images.filter((d) => explicit.test(labelled(d)));
  const chosen = byExplicit.length
    ? byExplicit
    : images.filter(
        (d) =>
          !/\banexo\s*[ivx]+\b/.test(labelled(d)) &&
          (ANNEX_MATCHERS[id] || []).some((re) => re.test(labelled(d))),
      );
  return chosen.map((d) => d.url as string);
}

type AnyRecord = Record<string, any>;

const TEMPLATE = NR13_2027_TEMPLATE
  // O aviso de impressao e os comentarios sao apenas para uso do template standalone.
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<div class="screen-only">[\s\S]*?<\/div>\s*/, '');

function loadTemplate() {
  return TEMPLATE;
}

function escapeHtml(input: string) {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function value(input: unknown, fallback = '-'): string {
  if (input === null || input === undefined || input === '') return fallback;
  return escapeHtml(String(input));
}

function number(input: unknown, digits = 2, fallback = '-'): string {
  const n = Number(input);
  if (!Number.isFinite(n)) return fallback;
  return n.toFixed(digits).replace('.', ',');
}

function date(input: unknown, fallback = '-'): string {
  if (!input) return fallback;
  const d = input instanceof Date ? input : new Date(String(input));
  if (Number.isNaN(d.getTime())) return fallback;
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

function datePart(input: unknown, index: number): string {
  const parts = date(input, '').split('/');
  return parts.length === 3 ? parts[index] : '-';
}

function shortDate(input: unknown, fallback = '-') {
  const full = date(input, fallback);
  if (full === fallback) return fallback;
  const [dd, mm, yyyy] = full.split('/');
  return `${dd}/${mm}/${yyyy.slice(-2)}`;
}

function addMonths(input: unknown, months: number): Date | undefined {
  if (!input) return undefined;
  const d = input instanceof Date ? new Date(input) : new Date(String(input));
  if (Number.isNaN(d.getTime())) return undefined;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}

function yearsSince(input: unknown): string {
  const y = Number(input);
  if (!Number.isFinite(y) || y <= 0) return '-';
  const years = new Date().getUTCFullYear() - y;
  return years > 0 ? String(years) : '-';
}

function renderableImage(url: unknown): url is string {
  if (typeof url !== 'string' || !url) return false;
  return /^data:image\//i.test(url) || /^https?:\/\//i.test(url) || /^\/(?!\/)/.test(url);
}

function normalise(input: string) {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function typeLabel(type: unknown) {
  const map: Record<string, string> = {
    VASO_DE_PRESSAO: 'VASO DE PRESSÃO',
    CALDEIRA: 'CALDEIRA',
    TANQUE: 'TANQUE',
    SILO: 'SILO',
    TUBULACAO: 'TUBULAÇÃO',
    COMPRESSOR: 'COMPRESSOR',
    TROCADOR_DE_CALOR: 'TROCADOR DE CALOR',
    REATOR: 'REATOR',
    OUTRO: 'EQUIPAMENTO',
  };
  return map[String(type)] || String(type || 'EQUIPAMENTO');
}

function inspectionLabel(type: unknown) {
  const map: Record<string, string> = {
    EXTRAORDINARIA: 'Inspeção Extraordinária Exame Externo NR-13',
    PERIODICA: 'Inspeção Periódica Exame Externo NR-13',
    INICIAL: 'Inspeção Inicial NR-13',
  };
  return map[String(type)] || 'Inspeção Extraordinária Exame Externo NR-13';
}

function conclusionLabel(conclusion: unknown) {
  const map: Record<string, string> = {
    INTEGRO: 'APROVADO',
    ACEITAVEL_COM_RESTRICOES: 'APROVADO COM RESTRIÇÕES',
    REQUER_REPARO: 'REPROVADO',
    CONDENADO: 'REPROVADO',
    INDETERMINADO: 'INDETERMINADO',
  };
  return map[String(conclusion)] || 'APROVADO';
}

// Responsavel tecnico (PLH) que assina os laudos do template 2027. Os titulos
// do bloco de assinatura (engenheiro mecanico, de seguranca etc.) sao dele.
// Pode ser trocado pelas variaveis de ambiente REPORT_ENGINEER_*.
const env = typeof process !== 'undefined' ? process.env : ({} as Record<string, string | undefined>);
const RESPONSAVEL_TECNICO = {
  nome: env.REPORT_ENGINEER_NAME?.trim() || 'EDISON AP CORREIA',
  crea: env.REPORT_ENGINEER_CREA?.trim() || '5070613290',
  vistoPe: env.REPORT_ENGINEER_VISTO_PE?.trim() || 'PE19128455PE',
  vistoMs: env.REPORT_ENGINEER_VISTO_MS?.trim() || '41546',
};

export function renderOfficialNr13Html2027(report: TechnicalReport, company?: CompanyInfo): string {
  const anyReport = report as AnyRecord;
  const identification: AnyRecord = anyReport.identification || {};
  const equipment: AnyRecord = anyReport.equipment || {};
  const client: AnyRecord = anyReport.client || {};
  const inspectionData: AnyRecord = anyReport.inspectionData || {};
  const engineering: AnyRecord = anyReport.engineeringResults || {};
  const nextInspection: AnyRecord = anyReport.nextInspection || {};
  const attachments: AnyRecord = anyReport.attachments || {};

  const measurements: AnyRecord[] = Array.isArray(inspectionData.measurements)
    ? inspectionData.measurements
    : [];
  const documents: AnyRecord[] = Array.isArray(attachments.documents)
    ? attachments.documents
    : [];
  // As fotos chegam pela inspecao e pelos anexos do laudo (a mesma foto nas
  // duas listas): sem repetir, senao a mesma foto ocupa dois quadros.
  const seenPhotos = new Set<string>();
  const photos: AnyRecord[] = [
    ...(Array.isArray(inspectionData.photos) ? inspectionData.photos : []),
    ...(Array.isArray(attachments.photos) ? attachments.photos : []),
  ].filter((p: AnyRecord) => {
    const key = String(p?.id || p?.url || '');
    if (!key || seenPhotos.has(key) || (p?.url && seenPhotos.has(String(p.url)))) return false;
    seenPhotos.add(key);
    if (p?.url) seenPhotos.add(String(p.url));
    return true;
  });

  const thicknesses = measurements
    .map((m) => Number(m.thicknessMm))
    .filter((n) => Number.isFinite(n));
  const minThickness = thicknesses.length ? Math.min(...thicknesses) : undefined;
  const maxThickness = thicknesses.length ? Math.max(...thicknesses) : undefined;

  const calculations: AnyRecord[] = Array.isArray(engineering.calculations)
    ? engineering.calculations
    : [];
  const findCalculation = (terms: string[]) =>
    calculations.find((c) => {
      const label = normalise(String(c.label || ''));
      return terms.every((t) => label.includes(normalise(t)));
    });
  const corrosionCalc = findCalculation(['corros']);
  const remainingLifeCalc = findCalculation(['remanescente']) || findCalculation(['vida']);
  const minThicknessCalc = findCalculation(['espessura', 'admiss']);
  const pmtaCalc = findCalculation(['pmta']);

  const corrosionRate = Number(
    corrosionCalc?.rawValue?.corrosionRateMmPerYear ??
      corrosionCalc?.metadata?.inputs?.corrosionRateMmPerYear ??
      0.03,
  );
  const requiredThickness = Number(
    minThicknessCalc?.rawValue?.minimumThicknessMm ??
      equipment.minThicknessMm ??
      equipment.corrosionAllowanceMm ??
      NaN,
  );
  const overThickness =
    Number.isFinite(minThickness) && Number.isFinite(requiredThickness)
      ? Number(minThickness) - requiredThickness
      : NaN;
  const remainingLife = Number(
    remainingLifeCalc?.rawValue?.remainingLifeYears ??
      (Number.isFinite(overThickness) && corrosionRate > 0 ? overThickness / corrosionRate : NaN),
  );

  // Mapa de medicao: pontos [1]-[10] no casco, [11]-[14] no tampo superior/direito e
  // [15]-[18] no tampo inferior/esquerdo. O numero vem da identificacao do ponto
  // ("PM-11", "P3"...); sem numero, os pontos sao distribuidos na ordem informada.
  const pointsByNumber = new Map<number, AnyRecord>();
  for (const m of measurements) {
    const match = String(m.point ?? '').match(/(\d+)\s*$/);
    const n = match ? Number(match[1]) : NaN;
    if (n >= 1 && n <= 18 && !pointsByNumber.has(n)) pointsByNumber.set(n, m);
  }
  if (!pointsByNumber.size) measurements.slice(0, 18).forEach((m, i) => pointsByNumber.set(i + 1, m));
  const pointThickness = (n: number) => Number(pointsByNumber.get(n)?.thicknessMm);
  const regionMinimum = (from: number, to: number) => {
    const values: number[] = [];
    for (let n = from; n <= to; n += 1) {
      const v = pointThickness(n);
      if (Number.isFinite(v)) values.push(v);
    }
    return values.length ? Math.min(...values) : NaN;
  };
  // 1 = TP. Sup. (pontos 11-14), 2 = Corpo (1-10), 3 = TP. Inf. (15-18)
  const regionMin = [regionMinimum(11, 14), regionMinimum(1, 10), regionMinimum(15, 18)];
  const regionOver = regionMin.map((v) => v - requiredThickness);
  const regionLife = regionOver.map((v) => (Number.isFinite(v) && corrosionRate > 0 ? v / corrosionRate : NaN));
  const finiteLives = regionLife.filter((v) => Number.isFinite(v));
  const conclusionLife = finiteLives.length ? Math.min(...finiteLives) : remainingLife;

  const photoByCategory = (...categories: string[]) => {
    const wanted = categories.map((c) => c.toUpperCase());
    const found = photos.find((p) => wanted.includes(String(p.category || '').toUpperCase()));
    const url = found?.url ?? photos.find((p) => renderableImage(p.url))?.url;
    return renderableImage(url) ? url : IMAGE_PLACEHOLDER;
  };

  const firstPhoto = photos.find((p) => renderableImage(p.url))?.url;
  const vesselPhotoUrl = photos.find((p) => p.category === 'VISTA_GERAL' && renderableImage(p.url))?.url;
  const vesselPhoto: string | undefined = vesselPhotoUrl ? String(vesselPhotoUrl) : undefined;
  const clientLogo = client.logoUrl || client.logo;

  const inspectionDate = identification.inspectionDate;
  const validityDate = identification.expiresAt || nextInspection.recommendedDate;
  const nextExternal = nextInspection.recommendedDate || validityDate;
  const nextInternal = addMonths(nextExternal, 12);

  const approved = ['INTEGRO', 'ACEITAVEL_COM_RESTRICOES'].includes(
    String(anyReport.technicalConclusion?.conclusion),
  );
  const certificateNumber = identification.reportNumber || '-';
  const clientAddress = splitClientAddress(client.address);
  const inspetora = withModelCompany(company);

  const vars: Record<string, string> = {
    // identificacao geral
    tag: value(equipment.tag),
    tag_laudo: value(equipment.tag),
    id_laudo: value(identification.reportNumber),
    art: value(identification.artNumber || equipment.artNumber),
    pagina_atual: '{{pagina_atual}}',
    total_paginas: '{{total_paginas}}',

    // cliente
    cliente_razao_social: value(client.name),
    cliente_cnpj: value(client.cnpj),
    cliente_endereco: value(client.addressNumber ? client.address : clientAddress.street || client.address),
    cliente_numero: value(client.addressNumber || clientAddress.number),
    cliente_bairro: value(client.neighborhood || clientAddress.district),
    cliente_cidade: value(client.city),
    cliente_uf: value(client.state),
    cliente_cep: value(client.zipCode || clientAddress.zip),

    // equipamento
    equipamento_descricao: value(equipment.description || typeLabel(equipment.type)),
    fabricante: value(upper(equipment.manufacturer)),
    numero_serie: value(equipment.serialNumber),
    data_fabricacao: value(equipment.manufactureDate || equipment.manufactureYear),
    codigo_projeto: value(upper(equipment.designCode)),
    local_instalacao: value(upper(equipment.installationLocation || equipment.siteName)),
    norma: value(upper(equipment.nr), 'NR-13'),
    fluido: value(String(equipment.fluidType || '').toUpperCase()),
    fluido_classificacao: value(upper(equipment.fluidType)),
    tipo_fluido: value(equipment.fluidType),
    classe: value(upper(equipment.fluidClass)),
    grupo: value(upper(equipment.riskGroup)),
    categoria: value(equipment.nr13Category),
    categoria_v: value(upper(equipment.nr13Category)),
    potencial_risco: value(equipment.nr13Category),

    // datas
    data_inspecao: date(inspectionDate),
    data_inspecao_curta: shortDate(inspectionDate),
    validade: date(validityDate),
    inspecao_dia: datePart(inspectionDate, 0),
    inspecao_mes: datePart(inspectionDate, 1),
    inspecao_ano: datePart(inspectionDate, 2),
    validade_dia: datePart(validityDate, 0),
    validade_mes: datePart(validityDate, 1),
    validade_ano: datePart(validityDate, 2),
    proxima_externa: date(nextExternal),
    proxima_interna: date(nextInternal),
    proxima_estanqueidade: date(nextExternal),
    proxima_hidrostatico: '-',

    // projeto / operacao
    pmta: number(equipment.mawpBar ?? pmtaCalc?.rawValue?.mawpBar),
    pressao_operacao: number(equipment.operatingPressureBar),
    pth: number(equipment.hydroTestPressureBar),
    pressao_projeto: number(equipment.designPressureBar),
    temperatura_projeto: number(equipment.designTempC, 0),
    temperatura_operacao: number(equipment.operatingTempC, 0),
    volume_litros: number(equipment.volumeLiters, 0),
    opera_vacuo: equipment.operatesUnderVacuum ? 'SIM' : 'NÃO',
    comprimento_soldas: number(equipment.lengthMm, 0),
    comprimento_total: number(equipment.totalLengthMm, 0),
    formato: value(equipment.orientation),
    diametro_interno: number(equipment.insideDiameterMm, 0),
    tipo_tampos: value(equipment.headType),
    tipo_unioes: value(equipment.jointType),
    codigo_construcao: value(equipment.designCode),
    tampo_superior: value(equipment.headMaterial),
    tampo_inferior: value(equipment.headMaterial),
    casco_material: value(equipment.bodyMaterial),
    tampo_esq: value(equipment.headType),
    tampo_dir: value(equipment.headType),
    espessura_nominal_casco: number(equipment.originalThicknessMm),
    espessura_nominal_tampos: number(equipment.headNominalThicknessMm),
    eficiencia_solda: number(equipment.jointEfficiency),
    codigo_localizacao: value(equipment.tag),
    site_inspetora: value(inspetora.website),

    // inspecao
    subtitulo_inspecao: inspectionLabel(inspectionData.inspection?.type),
    tipo_vaso: upper([equipment.orientation, equipment.headType].filter(Boolean).join(' ')) || '-',
    tipo_inspecao: 'INSPEÇÃO EXTERNA E INTERNA',
    exame_visual_externo: 'SIM',
    exame_interno: 'SIM',
    medicao_ultrassom: 'SIM',
    teste_hidrostatico: 'NÃO',
    resultado_inspecoes: approved ? 'APROVADO' : 'REPROVADO',
    resultado_conclusao: conclusionLabel(anyReport.technicalConclusion?.conclusion),
    descricao_reservatorio: value(equipment.description || typeLabel(equipment.type)),
    prazo_proxima: value(nextInspection.maxIntervalMonths, '12'),
    realizado_externo: 'REALIZADO',
    realizado_interno: 'REALIZADO',
    realizado_estanqueidade: 'REALIZADO',
    realizado_hidrostatico: 'NÃO REALIZADO',
    data_hidrostatico: '-',

    // empresa / responsavel
    empresa_inspetora: value(inspetora.name, 'ENGSERV-ENGENHARIA E SERVIÇOS'),
    cnpj_inspetora: value(inspetora.cnpj),
    ie_inspetora: value(inspetora.stateRegistration),
    endereco_inspetora: value(inspetora.address),
    numero_inspetora: value(inspetora.addressNumber),
    bairro_inspetora: value(inspetora.district),
    cidade_inspetora: value(inspetora.city),
    cep_inspetora: value(inspetora.zipCode),
    estado_inspetora: value(inspetora.state),
    contato_inspetora: value(inspetora.phone),
    email_inspetora: value(inspetora.email),
    nome_responsavel: RESPONSAVEL_TECNICO.nome,
    crea: RESPONSAVEL_TECNICO.crea,
    visto_pe: RESPONSAVEL_TECNICO.vistoPe,
    visto_ms: RESPONSAVEL_TECNICO.vistoMs,

    // documentos
    status_prontuario: 'SIM',
    status_rsv: 'SIM',
    status_par: 'PAR',
    status_rti: 'RTI',
    status_ccs: 'CCS',

    // medicos / equipamentos
    pressao_psv: '-',
    tipo_manometro: '-',
    escala_manometro: '-',
    pressao_teste: '-',
    tempo_teste: '60',
    aparelho_ultrassom: 'MITECH MT190',
    serie_aparelho: '-',
    acoplante: '-',
    procedimento: '-',
    bloco_referencia: '-',
    temp_superficie: 'AMBIENTE',
    eventos: '-',
    superficie: '-',
    cabecote: 'P5EE',
    velocidade_sonica: '5,9200',
    esp_bl_padrao: '-',
    camera: '-',
    marca_camera: '-',
    serie_camera: '-',
    monitor: '-',
    modelo_camera: '-',
    esp_min_casco: number(minThickness),
    esp_max_casco: number(maxThickness),
    esp_min_tampo: number(minThickness),
    esp_max_tampo: number(maxThickness),
    registro_pontos: String(measurements.length),
    anos_operacao: yearsSince(equipment.manufactureYear),
    taxa_corrosao: `${number(corrosionRate)} mm/ano`,

    // mapa de medicao (ponto_1 ... ponto_18)
    ...Object.fromEntries(
      Array.from({ length: 18 }, (_, i) => [`ponto_${i + 1}`, number(pointThickness(i + 1))]),
    ),

    // vida util
    local_1: value(measurements[0]?.point, 'TP. SUP.'),
    local_2: value(measurements[1]?.point, 'CORPO'),
    local_3: value(measurements[2]?.point, 'TP. INF.'),
    req_1: number(requiredThickness),
    req_2: number(requiredThickness),
    req_3: number(requiredThickness),
    // Min. Esp. Encontrada 2026: menor espessura medida em cada regiao
    minreq_1: number(regionMin[0]),
    minreq_2: number(regionMin[1]),
    minreq_3: number(regionMin[2]),
    // Min. Encontrada 2025 (inspecao anterior): ainda nao existe no cadastro
    enc_1: '-',
    enc_2: '-',
    enc_3: '-',
    tx_1: number(corrosionRate),
    tx_2: number(corrosionRate),
    tx_3: number(corrosionRate),
    sob_1: number(regionOver[0]),
    sob_2: number(regionOver[1]),
    sob_3: number(regionOver[2]),
    vida_1: number(regionLife[0]),
    vida_2: number(regionLife[1]),
    vida_3: number(regionLife[2]),
    mark_aprovado: approved ? '☒' : '☐',
    resultado_simbolo: approved ? '✓' : '✗',
    resultado_psv: approved ? 'APROVADA' : 'REPROVADA',
    mark_reprovado: approved ? '☐' : '☒',
    pressao_trabalho: number(equipment.mawpBar),
    vida_remanescente: number(conclusionLife),

    // certificados / anexos
    numero_certificado_manometro: certificateNumber,
    numero_certificado_psv: certificateNumber,
    serie_manometro: '-',
    fabricante_manometro: '-',
    serie_psv: '-',
    fabricante_psv: '-',
    modelo_psv: '-',
    pressao_abertura_psv: '-',
    erro_maximo: '-',
    cal_00a: '-', cal_00b: '-', cal_00c: '-', cal_00d: '-', erro_00: '-',
    cal_05a: '-', cal_05b: '-', cal_05c: '-', cal_05d: '-', erro_05: '-',
    cal_10a: '-', cal_10b: '-', cal_10c: '-', cal_10d: '-', erro_10: '-',
    cal_17a: '-', cal_17b: '-', cal_17c: '-', cal_17d: '-', erro_17: '-',

    // imagens
    logo_engeserv: ENGSERV_LOGO_DATA_URI,
    logo_cliente: renderableImage(clientLogo) ? clientLogo : TRANSPARENT_GIF,
    imagem_fundo_capa: renderableImage(firstPhoto) ? firstPhoto : TRANSPARENT_GIF,
    foto_equipamento: vesselPhoto || (renderableImage(firstPhoto) ? firstPhoto : EQUIPMENT_DIAGRAM_DATA_URI),
    foto_externo: photoByCategory('VISTA_GERAL', 'GERAL'),
    foto_placa: photoByCategory('PLACA'),
    foto_valvula: photoByCategory('VALVULA', 'VÁLVULA'),
    foto_manometro: photoByCategory('MANOMETRO', 'MANÔMETRO'),
    imagem_anexo_ii: IMAGE_PLACEHOLDER,
    imagem_anexo_iii: IMAGE_PLACEHOLDER,
    imagem_anexo_iv: IMAGE_PLACEHOLDER,
    imagem_anexo_v: IMAGE_PLACEHOLDER,
    imagem_anexo_vi: IMAGE_PLACEHOLDER,
    imagem_anexo_vii: IMAGE_PLACEHOLDER,
  };

  // Tipo de inspecao (titulo, cabecalhos e texto corrido) e anos do calculo.
  const inspectionType = String(inspectionData.inspection?.type || 'EXTRAORDINARIA');
  const tipoTitulo: Record<string, string> = {
    EXTRAORDINARIA: 'EXTRAORDINÁRIA',
    PERIODICA: 'PERIÓDICA',
    INICIAL: 'INICIAL',
  };
  vars.tipo_inspecao_titulo = tipoTitulo[inspectionType] || 'EXTRAORDINÁRIA';
  vars.tipo_inspecao_minusculo = vars.tipo_inspecao_titulo.toLowerCase();
  const inspectionYear = inspectionDate ? new Date(inspectionDate as string).getFullYear() : NaN;
  const year = Number.isFinite(inspectionYear) ? inspectionYear : new Date().getFullYear();
  vars.ano_inspecao = String(year);
  vars.ano_anterior = String(year - 1);

  // Campos complementares preenchidos na tela do laudo (metadata.reportFields).
  // Precedencia: valor digitado > valor calculado do cadastro > padrao do modelo > '-'.
  const reportFields = readReportFields(anyReport.metadata);
  for (const def of NR13_2027_FIELD_DEFS) {
    const typed = reportFields[def.key];
    if (typed) vars[def.key] = typed;
    else if (!vars[def.key] || vars[def.key] === '-') vars[def.key] = def.defaultValue || vars[def.key] || '-';
  }
  const realizado = (v: string | undefined) => (String(v).toUpperCase() === 'SIM' ? 'REALIZADO' : 'NÃO REALIZADO');
  vars.realizado_externo = realizado(vars.exame_visual_externo);
  vars.realizado_interno = realizado(vars.exame_interno);
  vars.realizado_hidrostatico = realizado(vars.teste_hidrostatico);
  if (!reportFields.erro_maximo) {
    const errors = ['00', '05', '10', '17']
      .map((id) => ({ raw: vars[`erro_${id}`], n: Number(String(vars[`erro_${id}`]).replace('%', '').replace(',', '.')) }))
      .filter((e) => e.raw && e.raw !== '-' && Number.isFinite(e.n));
    if (errors.length) {
      const worst = errors.reduce((a, b) => (Math.abs(b.n) > Math.abs(a.n) ? b : a));
      vars.erro_maximo = worst.raw.includes('%') ? worst.raw : `${worst.raw}%`;
    }
  }

  let html = loadTemplate();

  // Certificados da PSV (Anexo VI) e do manometro (Anexo V): quando o
  // certificado foi enviado (imagem de cada pagina), ele entra no lugar da
  // folha preenchida automaticamente.
  const annexPage = html.match(/<section class="page geo annex-image" data-anexo="iii">[\s\S]*?<\/section>/)?.[0];
  html = html.replace(
    /<section class="page geo" data-certificado="(\w+)">[\s\S]*?<\/section>/g,
    (section, id: string) => {
      const images = annexImages(documents, id);
      if (!images.length || !annexPage) return section;
      return images
        .map((url) => annexPage.replace(' data-anexo="iii"', ` data-anexo-enviado="${id}"`).split('{{imagem_anexo}}').join(url))
        .join('\n');
    },
  );

  // Paginas de anexo: uma pagina por imagem anexada (ou um espaco reservado).
  html = html.replace(
    /<section class="page geo annex-image" data-anexo="(\w+)">[\s\S]*?<\/section>/g,
    (section, id: string) => {
      const images = annexImages(documents, id);
      const pages = images.length ? images : [ANNEX_PLACEHOLDER];
      return pages
        .map((pageUrl, index) => {
          let url = pageUrl;
          let page = section;
          // Bloco de assinatura do responsavel: so na ultima pagina do anexo,
          // com a imagem encurtada para nao invadir a assinatura.
          // Na ultima pagina o anexo fica menor, na parte de cima (como no modelo),
          // deixando espaco livre para a assinatura digital ou manual.
          if (page.includes('data-assinatura-final')) {
            if (index === pages.length - 1) {
              // Varias paginas: a ultima (ex.: ART 2/2) mostra a parte de cima da folha.
              // Uma pagina so: a folha inteira, reduzida.
              const fit = images.length > 1 ? 'xMidYMin slice' : 'xMidYMin meet';
              page = page.replace(
                '{{imagem_anexo}}" x="34.0" y="124.0" width="527.0" height="640.0" preserveAspectRatio="xMidYMid meet"',
                `{{imagem_anexo}}" x="34.0" y="124.0" width="527.0" height="330.0" preserveAspectRatio="${fit}"`,
              );
              if (!images.length) url = ANNEX_PLACEHOLDER_SMALL;
            } else {
              page = page.replace(/<g data-assinatura-final="1">[\s\S]*?<\/g>/, '');
            }
          }
          return page.split('{{imagem_anexo}}').join(url);
        })
        .join('\n');
    },
  );

  for (const [key, replacement] of Object.entries(vars)) {
    html = html.split(`{{${key}}}`).join(replacement);
  }

  // Como no modelo: capa e certificado ficam fora da contagem; a folha de
  // titulo e o indice contam (1 e 2) mas nao mostram o numero.
  const totalPages = (html.match(/<section class="page/g) || []).length - 2;
  let currentPage = 2;
  html = html.replace(/\{\{pagina_atual\}\}/g, () => String(++currentPage));
  html = html.replace(/\{\{total_paginas\}\}/g, String(totalPages));

  // Fotos numeradas usadas pelo layout do corpo.
  // Fotos das paginas 7 a 10, por categoria (mesma ordem do laudo modelo).
  // Cada espaco lista [categoria, n-esima foto] em ordem de preferencia.
  const PHOTO_SLOTS: Array<Array<[string, number]>> = [
    [['VASO_LOCAL', 0], ['VISTA_GERAL', 1]],          // 1: 8.1 vaso no local (esquerda)
    [['PLACA', 0]],                                   // 2: 8.2 placa de identificacao
    [['VASO_LOCAL', 1], ['VISTA_GERAL', 2]],          // 3: 8.1 vaso no local (direita)
    [['VALVULA', 0]],                                 // 4: valvula de seguranca
    [['VALVULA', 1]],                                 // 5: valvula (detalhe)
    [['MANOMETRO', 0]],                               // 6: manometro
    [['MANOMETRO', 1]],                               // 7: manometro (detalhe)
    [['ULTRASSOM', 0]],                               // 8: mapa/esquema do ultrassom
    [['MENOR_ESP_CASCO', 0], ['ULTRASSOM', 1]],       // 9: menor espessura do casco
    [['MENOR_ESP_TAMPO', 0], ['ULTRASSOM', 2]],       // 10: menor espessura dos tampos
  ];
  const photosOf = (category: string) =>
    photos.filter((p) => String(p.category || '').toUpperCase() === category && renderableImage(p.url));
  const hasCategories = photos.some((p) => p.category);
  // 8.1 com uma so foto do local: ela ocupa a largura toda em vez de deixar
  // um quadro vazio (a vista geral ja aparece na folha de titulo).
  const slotFilled = (slot: Array<[string, number]>) => slot.some(([c, n]) => photosOf(c)[n]);
  if (hasCategories && slotFilled(PHOTO_SLOTS[0]) && !slotFilled(PHOTO_SLOTS[2])) {
    html = html
      .replace(/<image data-foto="local-2"[^>]*\/>/, '')
      .replace(/<path data-moldura="local-2"[^>]*\/>/, '')
      .replace(/(<path data-moldura="local-1") d="[^"]*"/, '$1 d="M52.40 249.28L549.05 249.28L549.05 494.13L52.40 494.13Z"')
      .replace(
        /(<image data-foto="local-1" href="\{\{foto_1\}\}") x="52\.4" y="249\.3" width="240\.0"/,
        '$1 x="52.4" y="249.3" width="496.6"',
      );
  }
  html = html.replace(/\{\{foto_(\d+)\}\}/g, (_match, index) => {
    const slot = PHOTO_SLOTS[Number(index) - 1];
    if (slot && hasCategories) {
      for (const [category, n] of slot) {
        const found = photosOf(category)[n];
        if (found) return found.url;
      }
      return IMAGE_PLACEHOLDER;
    }
    const photo = photos[Number(index) - 1];
    return renderableImage(photo?.url) ? photo.url : IMAGE_PLACEHOLDER;
  });

  // Qualquer variavel nao mapeada vira '-'.
  html = html.replace(/\{\{[a-z0-9_]+\}\}/gi, '-');

  return html;
}
