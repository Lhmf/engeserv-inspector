/**
 * Campos complementares do laudo NR-13 (template 2027).
 *
 * São os dados que aparecem no laudo mas não existem no cadastro do
 * equipamento/cliente nem na inspeção de campo: válvula de segurança,
 * manômetro e calibração, aparelho de ultrassom, inspeção anterior etc.
 * Ficam gravados no próprio laudo em `metadata.reportFields` e são
 * preenchidos na tela do laudo (seção "Dados do laudo").
 *
 * Este arquivo é compartilhado pelo formulário (cliente) e pelo gerador
 * do template (servidor): não importe nada específico de servidor aqui.
 */

export interface ReportFieldDef {
  key: string;
  label: string;
  placeholder?: string;
  /** Valor usado quando o campo fica vazio (o mesmo do laudo modelo). */
  defaultValue?: string;
  options?: string[];
  /** Ocupa a linha inteira no formulário. */
  wide?: boolean;
}

export interface ReportFieldGroup {
  id: string;
  title: string;
  description?: string;
  fields: ReportFieldDef[];
  /** Tabela de calibração do manômetro (linhas = pressões, colunas = leituras). */
  calibrationGrid?: boolean;
}

const SIM_NAO = ['SIM', 'NÃO'];

/** Pressões da tabela de calibração do manômetro e o sufixo das variáveis. */
export const CALIBRATION_ROWS: Array<{ id: string; nominal: string }> = [
  { id: '00', nominal: '0,00' },
  { id: '05', nominal: '5,00' },
  { id: '10', nominal: '10,00' },
  { id: '17', nominal: '17,00' },
];
export const CALIBRATION_COLUMNS: Array<{ id: string; label: string }> = [
  { id: 'a', label: '1º ciclo – carrego' },
  { id: 'b', label: '1º ciclo – descarrego' },
  { id: 'c', label: '2º ciclo – carrego' },
  { id: 'd', label: '2º ciclo – descarrego' },
];

const calibrationFields: ReportFieldDef[] = CALIBRATION_ROWS.flatMap((row) => [
  ...CALIBRATION_COLUMNS.map((col) => ({
    key: `cal_${row.id}${col.id}`,
    label: `${row.nominal} kgf/cm² – ${col.label}`,
    placeholder: row.nominal,
  })),
  { key: `erro_${row.id}`, label: `${row.nominal} kgf/cm² – erro médio (%)`, placeholder: '0,00%' },
]);

export const NR13_2027_REPORT_FIELDS: ReportFieldGroup[] = [
  {
    id: 'exames',
    title: 'Exames realizados',
    description: 'Itens 4 e 14 do laudo (exames e próximas inspeções).',
    fields: [
      { key: 'exame_visual_externo', label: 'Exame visual externo', options: SIM_NAO, defaultValue: 'SIM' },
      { key: 'exame_interno', label: 'Exame interno', options: SIM_NAO, defaultValue: 'SIM' },
      { key: 'medicao_ultrassom', label: 'Medição de espessura por ultrassom', options: SIM_NAO, defaultValue: 'SIM' },
      { key: 'teste_hidrostatico', label: 'Teste hidrostático', options: SIM_NAO, defaultValue: 'NÃO' },
      { key: 'data_hidrostatico', label: 'Data do teste hidrostático', placeholder: 'dd/mm/aaaa' },
      { key: 'proxima_hidrostatico', label: 'Próximo teste hidrostático', placeholder: 'dd/mm/aaaa' },
      { key: 'tipo_inspecao', label: 'Tipo de inspeção executada', defaultValue: 'INSPEÇÃO EXTERNA E INTERNA', wide: true },
    ],
  },
  {
    id: 'psv',
    title: 'Válvula de segurança (PSV)',
    description: 'Item 8.3 e certificado de calibração da válvula.',
    fields: [
      { key: 'pressao_psv', label: 'Pressão de calibração (kgf/cm²)', placeholder: '12,00' },
      { key: 'pressao_abertura_psv', label: 'Pressão de abertura', placeholder: '12,00 kgf/cm²' },
      { key: 'numero_certificado_psv', label: 'Nº do certificado' },
      { key: 'serie_psv', label: 'Nº de série/lote' },
      { key: 'fabricante_psv', label: 'Fabricante' },
      { key: 'modelo_psv', label: 'Modelo' },
      { key: 'resultado_psv', label: 'Resultado', options: ['APROVADA', 'REPROVADA'] },
    ],
  },
  {
    id: 'manometro',
    title: 'Manômetro e teste de estanqueidade',
    description: 'Item 8.4 e certificado de calibração do manômetro.',
    fields: [
      { key: 'escala_manometro', label: 'Escala / intervalo nominal', placeholder: '0-17 Kgf/cm²' },
      { key: 'pressao_teste', label: 'Pressão do teste de estanqueidade (kgf/cm²)', placeholder: '8,00' },
      { key: 'tempo_teste', label: 'Tempo do teste (minutos)', defaultValue: '60' },
      { key: 'numero_certificado_manometro', label: 'Nº do certificado' },
      { key: 'serie_manometro', label: 'Nº de série/lote', placeholder: 'N/A' },
      { key: 'fabricante_manometro', label: 'Fabricante' },
    ],
  },
  {
    id: 'calibracao',
    title: 'Calibração do manômetro',
    description: 'Leituras do manômetro nos dois ciclos e erro médio de cada ponto.',
    calibrationGrid: true,
    fields: [
      ...calibrationFields,
      { key: 'erro_maximo', label: 'Erro máximo encontrado', placeholder: 'calculado pelo maior erro médio' },
    ],
  },
  {
    id: 'ultrassom',
    title: 'Ultrassom e equipamentos utilizados',
    description: 'Item 9 (ensaio por ultrassom) e item 10 (equipamentos utilizados).',
    fields: [
      { key: 'aparelho_ultrassom', label: 'Aparelho de ultrassom (texto do item 9)', defaultValue: 'MITECH MT190' },
      { key: 'cabecote', label: 'Cabeçote (texto do item 9)', defaultValue: 'P5EE' },
      { key: 'velocidade_sonica', label: 'Velocidade sônica (m/s, texto do item 9)', defaultValue: '5,9200' },
      { key: 'eq_aparelho', label: 'Aparelho / nº de série', defaultValue: 'MT-190 MT0123071411' },
      { key: 'eq_acoplante', label: 'Acoplante', defaultValue: 'EXOSEN 20' },
      { key: 'eq_procedimento', label: 'Procedimento', defaultValue: 'EGS-PR-020' },
      { key: 'eq_bloco_referencia', label: 'Bloco de referência', defaultValue: 'ESCALONADO' },
      { key: 'eq_temp_superficie', label: 'Temperatura da superfície (ºC)', defaultValue: 'AMBIENTE' },
      { key: 'eq_eventos', label: 'Eventos', defaultValue: 'EXTERNO/INTERNO' },
      { key: 'eq_superficie', label: 'Superfície', defaultValue: 'PREPARADA' },
      { key: 'eq_cabecote', label: 'Cabeçote', defaultValue: 'PSEE 10MHZ' },
      { key: 'eq_velocidade', label: 'Velocidade sônica', defaultValue: '5.920 M/S.' },
      { key: 'eq_esp_bl_padrao', label: 'Esp. / bloco padrão', defaultValue: '3,25 - 25,4mm/ BL-02' },
      { key: 'eq_camera', label: 'Câmera', defaultValue: 'SCREEN' },
      { key: 'eq_marca_camera', label: 'Marca', defaultValue: 'ENDOSCOPE' },
      { key: 'eq_serie_camera', label: 'Série', defaultValue: 'SCH-10024' },
      { key: 'eq_monitor', label: 'Monitor', defaultValue: "9''" },
      { key: 'eq_modelo_camera', label: 'Modelo', defaultValue: 'INDUSTRIAL' },
    ],
  },
  {
    id: 'anterior',
    title: 'Inspeção anterior',
    description: 'Coluna "Min. Encontrada" do ano anterior no cálculo de vida útil (mm).',
    fields: [
      { key: 'enc_1', label: 'TP. Sup. – menor espessura anterior (mm)', placeholder: '4,76' },
      { key: 'enc_2', label: 'Corpo – menor espessura anterior (mm)', placeholder: '4,76' },
      { key: 'enc_3', label: 'TP. Inf. – menor espessura anterior (mm)', placeholder: '4,75' },
    ],
  },
  {
    id: 'complemento',
    title: 'Complementos do cadastro',
    description: 'Dados que o cadastro de cliente/equipamento ainda não guarda.',
    fields: [
      { key: 'comprimento_total', label: 'Comprimento total do vaso (mm) – só se diferente da ficha do vaso' },
      { key: 'cliente_numero', label: 'Cliente – número do endereço' },
      { key: 'cliente_bairro', label: 'Cliente – bairro' },
      { key: 'cliente_cep', label: 'Cliente – CEP' },
    ],
  },
];

export const NR13_2027_FIELD_DEFS: ReportFieldDef[] = NR13_2027_REPORT_FIELDS.flatMap((g) => g.fields);
const KNOWN_KEYS = new Set(NR13_2027_FIELD_DEFS.map((f) => f.key));

const MAX_LENGTH = 200;

/** Mantém só chaves conhecidas, com texto curto e sem espaços nas pontas. */
export function sanitizeReportFields(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!KNOWN_KEYS.has(key)) continue;
    if (raw === null || raw === undefined) continue;
    const value = String(raw).trim().slice(0, MAX_LENGTH);
    if (value) out[key] = value;
  }
  return out;
}

/** Lê `metadata.reportFields` (metadata pode vir como objeto ou JSON em texto). */
export function readReportFields(metadata: unknown): Record<string, string> {
  let meta: unknown = metadata;
  if (typeof meta === 'string') {
    try { meta = JSON.parse(meta); } catch { meta = null; }
  }
  if (!meta || typeof meta !== 'object') return {};
  return sanitizeReportFields((meta as Record<string, unknown>).reportFields);
}

// ----------------------------------------------------------------
// Válvula de segurança, manômetro e calibração: dados dos dispositivos do
// vaso (placa e certificados), guardados na ficha do equipamento
// (Equipment.deviceData) e não na inspeção de campo. O teste de
// estanqueidade continua sendo coletado em campo.
// ----------------------------------------------------------------

const FIELD_TEST_KEYS = new Set(['pressao_teste', 'tempo_teste']);

const groupById = (id: string) => NR13_2027_REPORT_FIELDS.find((g) => g.id === id)!;

export const EQUIPMENT_DEVICE_GROUPS: ReportFieldGroup[] = [
  groupById('psv'),
  { ...groupById('manometro'), title: 'Manômetro', fields: groupById('manometro').fields.filter((f) => !FIELD_TEST_KEYS.has(f.key)) },
  groupById('calibracao'),
];

export const LEAK_TEST_GROUP: ReportFieldGroup = {
  id: 'estanqueidade',
  title: 'Teste de estanqueidade',
  fields: groupById('manometro').fields.filter((f) => FIELD_TEST_KEYS.has(f.key)),
};

const DEVICE_KEYS = new Set(EQUIPMENT_DEVICE_GROUPS.flatMap((g) => g.fields.map((f) => f.key)));

/** Só as chaves de válvula/manômetro/calibração (ficha do vaso). */
export function sanitizeDeviceFields(input: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(sanitizeReportFields(input)).filter(([k]) => DEVICE_KEYS.has(k)));
}
