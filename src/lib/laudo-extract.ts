/**
 * Dados do vaso lidos de um laudo/prontuário antigo (PDF).
 *
 * Dois caminhos usam o mesmo formato de resultado:
 * - leitura rápida: texto do PDF + padrões ("PMTA: 8,0 kgf/cm²"), no navegador;
 * - leitura com IA: o PDF vai para o servidor e o modelo devolve os campos.
 *
 * Unidades do resultado = unidades da ficha do vaso: pressão em bar,
 * temperatura em °C, volume em litros, dimensões e espessuras em mm.
 */

export type LaudoFieldKey =
  | "tag"
  | "description"
  | "manufacturer"
  | "manufactureYear"
  | "serialNumber"
  | "designCode"
  | "installationLocation"
  | "designPressureBar"
  | "designTempC"
  | "mawpBar"
  | "hydroTestPressureBar"
  | "lastHydroTestDate"
  | "operatingPressureBar"
  | "operatingTempC"
  | "volumeLiters"
  | "insideDiameterMm"
  | "lengthMm"
  | "totalLengthMm"
  | "orientation"
  | "headType"
  | "bodyMaterial"
  | "headMaterial"
  | "originalThicknessMm"
  | "headNominalThicknessMm"
  | "minThicknessMm"
  | "fluidType"
  | "fluidClass"
  | "riskGroup"
  | "nr13Category"
  | "artNumber";

export type LaudoExtraction = {
  fields: Partial<Record<LaudoFieldKey, string | number>>;
  /** Datas do próprio laudo (yyyy-mm-dd), usadas na biblioteca e em Validades. */
  laudoDate?: string | null;
  nextInspectionDate?: string | null;
};

export const LAUDO_FIELD_LABELS: Record<LaudoFieldKey, string> = {
  tag: "TAG",
  description: "Descrição",
  manufacturer: "Fabricante",
  manufactureYear: "Ano de fabricação",
  serialNumber: "Nº de série",
  designCode: "Código de projeto",
  installationLocation: "Local de instalação",
  designPressureBar: "Pressão de projeto (bar)",
  designTempC: "Temperatura de projeto (°C)",
  mawpBar: "PMTA (bar)",
  hydroTestPressureBar: "Pressão de teste hidrostático (bar)",
  lastHydroTestDate: "Último teste hidrostático",
  operatingPressureBar: "Pressão de trabalho (bar)",
  operatingTempC: "Temperatura de operação (°C)",
  volumeLiters: "Volume (litros)",
  insideDiameterMm: "Diâmetro interno (mm)",
  lengthMm: "Comprimento entre soldas (mm)",
  totalLengthMm: "Comprimento total (mm)",
  orientation: "Posição",
  headType: "Tipo de tampo",
  bodyMaterial: "Material do casco",
  headMaterial: "Material dos tampos",
  originalThicknessMm: "Espessura nominal do casco (mm)",
  headNominalThicknessMm: "Espessura nominal dos tampos (mm)",
  minThicknessMm: "Espessura mínima admissível (mm)",
  fluidType: "Fluido",
  fluidClass: "Classe do fluido",
  riskGroup: "Grupo de potencial de risco",
  nr13Category: "Categoria NR-13",
  artNumber: "Nº da ART",
};

export const LAUDO_FIELD_KEYS = Object.keys(LAUDO_FIELD_LABELS) as LaudoFieldKey[];

// ---------------------------------------------------------------------------
// Leitura rápida (padrões no texto)
// ---------------------------------------------------------------------------

/** "1.234,5" / "1234.5" / "8,0" → número. */
export function parseBrNumber(raw: string): number | null {
  let v = raw.trim().replace(/\s/g, "");
  if (!v) return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(v)) v = v.replace(/\./g, "");
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

function toBar(value: number, unit: string | undefined): number {
  const u = (unit || "").toLowerCase().replace(/\s/g, "");
  if (u.startsWith("kgf")) return round(value * 0.980665);
  if (u === "psi" || u === "psig" || u === "lbf/pol²" || u === "lbf/pol2") return round(value * 0.0689476);
  if (u === "mpa") return round(value * 10);
  if (u === "kpa") return round(value * 0.01);
  return round(value);
}

function toLiters(value: number, unit: string | undefined): number {
  const u = (unit || "").toLowerCase();
  if (u.startsWith("m")) return round(value * 1000, 1);
  return round(value, 1);
}

function toMm(value: number, unit: string | undefined): number {
  const u = (unit || "").toLowerCase();
  if (u === "m") return round(value * 1000, 1);
  if (u === "cm") return round(value * 10, 1);
  if (u === "pol" || u === '"' || u === "in") return round(value * 25.4, 1);
  return round(value, 2);
}

/** dd/mm/aaaa → aaaa-mm-dd. */
export function brDateToIso(raw: string): string | null {
  const m = raw.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
  if (!m) return null;
  let year = Number(m[3]);
  if (year < 100) year += year > 50 ? 1900 : 2000;
  const month = Number(m[2]);
  const day = Number(m[1]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const DATE = "(\\d{1,2}[\\/.\\-]\\d{1,2}[\\/.\\-]\\d{2,4})";

const DIGITISH = /^[0-9][0-9\/.\-:]*$|^[\/.\-:][0-9\/.\-:]*$/;

/**
 * Alguns PDFs (ex.: exportados do Word) trazem o texto quebrado em pedaços:
 * "0 1 / 1 2 / 2 0 2 7", "PRD - 262 50", "1 0 /1 9". Junta pedaços de números
 * vizinhos quando pelo menos um é curto (até 2 caracteres). Usado como segunda
 * tentativa, para não mexer em PDFs que já leem bem.
 */
export function despace(raw: string): string {
  return raw
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => {
      const tokens = line.replace(/[ \t]+/g, " ").trim().split(" ");
      const out: string[] = [];
      for (const t of tokens) {
        const prev = out[out.length - 1];
        const bothDigitish = prev !== undefined && DIGITISH.test(prev) && DIGITISH.test(t);
        const twoDates = prev !== undefined && (prev.match(/\//g) || []).length >= 2 && (t.match(/\//g) || []).length >= 2;
        if (bothDigitish && !twoDates && (prev.length <= 2 || t.length <= 2)) out[out.length - 1] = prev + t;
        else out.push(t);
      }
      return out.join(" ");
    })
    .join("\n");
}

/**
 * Data do laudo e próxima inspeção (vencimento), nos formatos usados pelas
 * empresas de inspeção:
 * - cabeçalho "DATA: 02/12/2026 · VALIDADE: 01/12/2027";
 * - tabela "DATA DA INSPEÇÃO | DATA DAS PRÓXIMAS INSPEÇÕES" (ext., int., próx. ext., próx. int.);
 * - frases "data da inspeção: …", "próxima inspeção: …", "válido até …".
 */
function parseLaudoDatesOnce(raw: string): { laudoDate: string | null; nextInspectionDate: string | null } {
  const text = raw.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const iso = (m: RegExpMatchArray | null, i = 1) => (m ? brDateToIso(m[i]) : null);
  const first = (res: RegExp[]) => {
    for (const re of res) {
      const v = iso(text.match(re));
      if (v) return v;
    }
    return null;
  };

  // Tabela de prazos: 4 datas seguidas após o cabeçalho das próximas inspeções.
  let tableLaudo: string | null = null;
  let tableNext: string | null = null;
  const table = text.match(new RegExp(`DATAS?\\s+(?:DAS?|PARA)\\s+(?:A\\s+)?PR[ÓO]XIMAS?\\s+INSPE[ÇC](?:[ÕO]ES|[ÃA]O)[\\s\\S]{0,240}?${DATE}\\s+${DATE}\\s+${DATE}(?:\\s+${DATE})?`, "i"));
  if (table) {
    const ds = [table[1], table[2], table[3], table[4]].map((d) => (d ? brDateToIso(d) : null));
    tableLaudo = ds[0];
    const nexts = (ds[3] ? [ds[2], ds[3]] : [ds[2]]).filter((d): d is string => !!d && (!tableLaudo || d > tableLaudo)).sort();
    tableNext = nexts[0] || null;
  }

  const laudoDate =
    first([
      new RegExp(`(?:data\\s+(?:da\\s+)?(?:inspe[çc][ãa]o|emiss[ãa]o|do\\s+laudo)|realizada\\s+em|inspecionado\\s+em|emitido\\s+em)\\s*[:\\-–]?\\s*${DATE}`, "i"),
      new RegExp(`(?:^|\\n|\\s)DATA\\s*:\\s*${DATE}`),
    ]) || tableLaudo;

  let nextInspectionDate =
    first([
      new RegExp(`\\bVALIDADE(?:\\s+do\\s+laudo)?\\s*[:\\-–]?\\s*${DATE}`, "i"),
      new RegExp(`(?:v[áa]lido\\s+at[ée]|vencimento(?:\\s+do\\s+laudo)?)\\s*[:\\-–]?\\s*${DATE}`, "i"),
    ]) ||
    tableNext ||
    first([new RegExp(`pr[óo]xima\\s+inspe[çc][ãa]o[^\\n]{0,50}?${DATE}`, "i")]);

  // Vencimento precisa ser depois do laudo e no máximo 10 anos depois.
  if (nextInspectionDate && laudoDate) {
    const gap = (Date.parse(nextInspectionDate) - Date.parse(laudoDate)) / 86_400_000;
    if (gap <= 0 || gap > 3700) nextInspectionDate = tableNext && tableNext > laudoDate ? tableNext : null;
  }
  return { laudoDate, nextInspectionDate };
}

export function parseLaudoDates(raw: string): { laudoDate: string | null; nextInspectionDate: string | null } {
  const first = parseLaudoDatesOnce(raw);
  if (first.laudoDate && first.nextInspectionDate) return first;
  const second = parseLaudoDatesOnce(despace(raw));
  return { laudoDate: first.laudoDate || second.laudoDate, nextInspectionDate: first.nextInspectionDate || second.nextInspectionDate };
}

const NUM = "(\\d[\\d.,]*)";
const PRESSURE_UNIT = "(kgf\\s*/\\s*cm\\s*[²2]|kgf|bar|psig?|lbf\\s*/\\s*pol\\s*[²2]|MPa|kPa)?";
const SEP = "[^\\d\\n]{0,40}?"; // texto entre o rótulo e o valor ("(PMTA):", "=", ...)

function firstMatch(text: string, patterns: RegExp[]): RegExpMatchArray | null {
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m;
  }
  return null;
}

function textValue(text: string, labels: string[], max = 60): string | null {
  for (const label of labels) {
    const m = text.match(new RegExp(`${label}\\s*[:\\-–]\\s*([^\\n]{2,${max}})`, "i"));
    if (m) {
      // Corta no próximo rótulo comum que veio na mesma linha.
      const v = m[1].split(/\s{3,}|\s(?=(?:Ano|N[º°o]\.?|Modelo|Fabricante|TAG|S[ée]rie|C[óo]digo|Volume|PMTA|Press[ãa]o|Temperatura|Fluido|Categoria|Classe)\b)/i)[0].trim();
      if (v && !/^[\-_.]+$/.test(v)) return v.replace(/[;,.]$/, "");
    }
  }
  return null;
}

function pressure(text: string, labels: string[]): number | null {
  const m = firstMatch(text, labels.map((l) => new RegExp(`${l}${SEP}${NUM}\\s*${PRESSURE_UNIT}`, "i")));
  if (!m) return null;
  const n = parseBrNumber(m[1]);
  return n === null ? null : toBar(n, m[2]);
}

function temperature(text: string, labels: string[]): number | null {
  const m = firstMatch(text, labels.map((l) => new RegExp(`${l}${SEP}(-?\\d[\\d.,]*)\\s*(?:°|º|graus)?\\s*C?`, "i")));
  return m ? parseBrNumber(m[1]) : null;
}

function length(text: string, labels: string[]): number | null {
  const m = firstMatch(text, labels.map((l) => new RegExp(`${l}${SEP}${NUM}\\s*(mm|cm|m|pol|in|")?`, "i")));
  if (!m) return null;
  const n = parseBrNumber(m[1]);
  return n === null ? null : toMm(n, m[2]);
}

/** Extrai o que der do texto de um laudo. Só devolve o que encontrou. */
export function parseLaudoText(raw: string): LaudoExtraction {
  const text = raw.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const fields: LaudoExtraction["fields"] = {};
  const put = (key: LaudoFieldKey, value: string | number | null | undefined) => {
    if (value === null || value === undefined || value === "") return;
    if (fields[key] === undefined) fields[key] = value;
  };

  // TAG: tenta no texto como veio e no texto com os números “desquebrados”; fica com a mais completa.
  const tagRe = /\bTAG\s*(?:n[º°o.]*)?\s*[:\-–]?\s*([A-Z]{1,6}(?:\s?[\-\/]\s?|\s)?\d[A-Z0-9\-\/.]{0,15})/i;
  const tagCands = [text.match(tagRe)?.[1], despace(raw).replace(/[ \t]+/g, " ").replace(/\s*([\-\/])\s*/g, "$1").match(tagRe)?.[1]]
    .filter((v): v is string => !!v)
    .map((v) => v.replace(/\s+/g, "-").toUpperCase().replace(/[.,;\-]+$/, ""));
  const tag = tagCands.sort((a, b) => b.replace(/[^A-Z0-9]/g, "").length - a.replace(/[^A-Z0-9]/g, "").length)[0];
  if (tag) put("tag", tag);

  put("manufacturer", textValue(text, ["Fabricante", "Fabricado por"]));
  const year = text.match(/Ano\s+de\s+fabrica[çc][ãa]o\s*[:\-–]?\s*(\d{4})/i);
  if (year) put("manufactureYear", Number(year[1]));
  const serial = text.match(/(?:N[º°o.]*\s*(?:de\s+)?s[ée]rie|N[úu]mero\s+de\s+s[ée]rie|Serial)\s*[:\-–]?\s*([A-Z0-9][A-Z0-9\-\/.]{1,29})/i);
  if (serial) put("serialNumber", serial[1].replace(/[.,;]$/, ""));
  put("designCode", textValue(text, ["C[óo]digo\\s+de\\s+projeto", "C[óo]digo\\s+de\\s+constru[çc][ãa]o", "Norma\\s+de\\s+projeto"]));
  put("installationLocation", textValue(text, ["Local\\s+de\\s+instala[çc][ãa]o", "Localiza[çc][ãa]o"]));
  put("description", textValue(text, ["Descri[çc][ãa]o\\s+do\\s+equipamento", "Equipamento", "Descri[çc][ãa]o"], 80));

  put("mawpBar", pressure(text, ["PMTA", "Press[ãa]o\\s+m[áa]xima\\s+de\\s+trabalho\\s+admiss[íi]vel", "PMTP"]));
  put("designPressureBar", pressure(text, ["Press[ãa]o\\s+de\\s+projeto"]));
  put("hydroTestPressureBar", pressure(text, ["Press[ãa]o\\s+de\\s+teste\\s+hidrost[áa]tico", "PTH", "Teste\\s+hidrost[áa]tico"]));
  put("operatingPressureBar", pressure(text, ["Press[ãa]o\\s+de\\s+(?:trabalho|opera[çc][ãa]o)", "Press[ãa]o\\s+m[áa]xima\\s+de\\s+opera[çc][ãa]o"]));
  put("designTempC", temperature(text, ["Temperatura\\s+de\\s+projeto"]));
  put("operatingTempC", temperature(text, ["Temperatura\\s+de\\s+(?:trabalho|opera[çc][ãa]o)"]));

  const volume = text.match(new RegExp(`Volume${SEP}${NUM}\\s*(litros|l\\b|L\\b|m\\s*[³3])?`, "i"));
  if (volume) {
    const n = parseBrNumber(volume[1]);
    if (n !== null) put("volumeLiters", toLiters(n, volume[2]));
  }
  put("insideDiameterMm", length(text, ["Di[âa]metro\\s+interno", "Di[âa]metro"]));
  put("lengthMm", length(text, ["Comprimento\\s+entre\\s+soldas", "Comprimento(?!\\s+total)"]));
  put("totalLengthMm", length(text, ["Comprimento\\s+total"]));
  put("originalThicknessMm", length(text, ["Espessura\\s+nominal\\s+do\\s+(?:casco|costado)", "Espessura\\s+do\\s+(?:casco|costado)"]));
  put("headNominalThicknessMm", length(text, ["Espessura\\s+nominal\\s+dos?\\s+tampos?", "Espessura\\s+dos?\\s+tampos?"]));
  put("minThicknessMm", length(text, ["Espessura\\s+m[íi]nima\\s+(?:admiss[íi]vel|requerida|calculada)", "Espessura\\s+m[íi]nima"]));

  const orientation = text.match(/\b(horizontal|vertical)\b/i);
  if (orientation) put("orientation", orientation[1][0].toUpperCase() + orientation[1].slice(1).toLowerCase());
  const head = text.match(/tampos?\s*[:\-–]?\s*(?:do\s+tipo\s+)?(semi[\s\-]?el[íi]ptico|semi[\s\-]?esf[ée]rico|torisf[ée]rico|plano|c[ôo]nico)/i);
  if (head) {
    const h = head[1].toLowerCase().replace(/[\s\-]/g, "");
    put("headType", h.startsWith("semiel") ? "Semieliptico" : h.startsWith("semies") ? "Semiesferico" : h.startsWith("toris") ? "Torisferico" : h.startsWith("plano") ? "Plano" : "Cone");
  }
  put("bodyMaterial", textValue(text, ["Material\\s+do\\s+(?:casco|costado)"], 40));
  put("headMaterial", textValue(text, ["Material\\s+dos?\\s+tampos?"], 40));

  put("fluidType", textValue(text, ["Fluido\\s+de\\s+(?:trabalho|servi[çc]o)", "Fluido"], 40));
  const fluidClass = text.match(/Classe\s+(?:do\s+)?fluido\s*[:\-–]?\s*([ABCD])\b/i);
  if (fluidClass) put("fluidClass", fluidClass[1].toUpperCase());
  const group = text.match(/Grupo\s+(?:de\s+)?potencial\s+de\s+risco\s*[:\-–]?\s*(\d)/i);
  if (group) put("riskGroup", Number(group[1]));
  const category = text.match(/Categoria\s*(?:do\s+vaso|NR[\s\-]?13)?\s*[:\-–]?\s*\b(V|IV|III|II|I)\b/);
  if (category) put("nr13Category", category[1]);
  const art = text.match(/\bART\s*(?:n[º°o.]*)?\s*[:\-–]?\s*(\d[\d.\-\/]{5,24})/i);
  if (art) put("artNumber", art[1].replace(/[.,;]$/, ""));

  const hydroDate = text.match(/teste\s+hidrost[áa]tico[^\n]{0,60}?(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/i);
  if (hydroDate) put("lastHydroTestDate", brDateToIso(hydroDate[1]));

  const dates = parseLaudoDates(text);
  return {
    fields,
    laudoDate: dates.laudoDate,
    nextInspectionDate: dates.nextInspectionDate,
  };
}
