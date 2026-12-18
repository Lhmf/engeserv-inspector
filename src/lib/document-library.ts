/**
 * Biblioteca de documentos do cliente: tipos, arquivos aceitos e a
 * classificação automática usada na importação em lote (pelo nome do
 * arquivo e pela pasta de origem).
 */

export const DOCUMENT_TYPES = [
  { value: "LAUDO", label: "Laudo", color: "bg-blue-100 text-blue-800" },
  { value: "ART", label: "ART", color: "bg-violet-100 text-violet-800" },
  { value: "CERTIFICADO", label: "Certificado / calibração", color: "bg-amber-100 text-amber-800" },
  { value: "PRONTUARIO", label: "Prontuário", color: "bg-emerald-100 text-emerald-800" },
  { value: "INSPECAO", label: "Relatório / inspeção", color: "bg-sky-100 text-sky-800" },
  { value: "PROJETO", label: "Projeto / desenho", color: "bg-indigo-100 text-indigo-800" },
  { value: "FOTO", label: "Foto", color: "bg-pink-100 text-pink-800" },
  { value: "CONTRATO", label: "Contrato / proposta", color: "bg-teal-100 text-teal-800" },
  { value: "OUTRO", label: "Outro", color: "bg-slate-100 text-slate-700" },
] as const;

export type DocumentTypeValue = (typeof DOCUMENT_TYPES)[number]["value"];
export const DOCUMENT_TYPE_VALUES = DOCUMENT_TYPES.map((t) => t.value) as DocumentTypeValue[];
export const DOCUMENT_TYPE_LABEL: Record<string, string> = Object.fromEntries(DOCUMENT_TYPES.map((t) => [t.value, t.label]));
export const DOCUMENT_TYPE_COLOR: Record<string, string> = Object.fromEntries(DOCUMENT_TYPES.map((t) => [t.value, t.color]));

/** Extensões aceitas na biblioteca (arquivos de escritório, desenho, imagem, compactados). */
export const LIBRARY_EXTENSIONS = [
  "pdf", "jpg", "jpeg", "png", "webp", "gif", "heic", "bmp", "tif", "tiff",
  "doc", "docx", "xls", "xlsx", "xlsm", "csv", "ppt", "pptx", "odt", "ods", "rtf", "txt",
  "dwg", "dxf", "zip", "rar", "7z", "xml", "msg", "eml",
];
export const LIBRARY_MAX_BYTES = 200 * 1024 * 1024;

export function extensionOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

export function isAllowedLibraryFile(name: string) {
  return LIBRARY_EXTENSIONS.includes(extensionOf(name));
}

export function isImageName(name: string) {
  return ["jpg", "jpeg", "png", "webp", "gif", "bmp"].includes(extensionOf(name));
}

export function isPdfName(name: string) {
  return extensionOf(name) === "pdf";
}

/** Arquivos de sistema que não devem entrar na biblioteca ao importar uma pasta. */
export function isJunkFile(name: string) {
  const base = name.split("/").pop() || "";
  return /^(\.|~\$|thumbs\.db$|desktop\.ini$)/i.test(base);
}

function fold(input: string) {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function compact(input: string) {
  return fold(input).replace(/[^a-z0-9]/g, "");
}

/** Tipo provável pelo nome do arquivo e pela pasta. */
export function guessDocumentType(path: string): DocumentTypeValue {
  const text = fold(path).replace(/[_.-]+/g, " ");
  const file = fold(path.split("/").pop() || path).replace(/[_.-]+/g, " ");
  const ext = extensionOf(path);
  const rules: Array<[RegExp, DocumentTypeValue]> = [
    [/\bart\b|anotacao de responsabilidade/, "ART"],
    [/certificad|calibra|afericao|aferi/, "CERTIFICADO"],
    [/prontuario|data ?book/, "PRONTUARIO"],
    [/\blaudo|\blti\b|\blt \d|laudo tecnico/, "LAUDO"],
    [/projeto|desenho|planta|croqui|isometrico/, "PROJETO"],
    [/contrato|proposta|orcamento|pedido de compra/, "CONTRATO"],
    [/relatorio|inspecao|checklist|check list|vistoria|ultrassom|medicao/, "INSPECAO"],
  ];
  // O nome do arquivo vale mais que a pasta.
  for (const [re, type] of rules) if (re.test(file)) return type;
  if (["dwg", "dxf"].includes(ext)) return "PROJETO";
  if (isImageName(path) || ["heic", "tif", "tiff"].includes(ext)) return "FOTO";
  for (const [re, type] of rules) if (re.test(text)) return type;
  return "OUTRO";
}

/** Vaso citado no nome/pasta (compara a TAG sem pontuação: "B-408-21" ~ "B40821"). */
export function guessEquipmentId(path: string, equipments: Array<{ id: string; tag: string }>) {
  const hay = compact(path);
  let best: { id: string; len: number } | null = null;
  for (const eq of equipments) {
    const tag = compact(eq.tag);
    if (tag.length < 3 || !/\d/.test(tag)) continue; // evita TAG genérica ("A", "VASO")
    if (hay.includes(tag) && (!best || tag.length > best.len)) best = { id: eq.id, len: tag.length };
  }
  return best?.id || "";
}

/** Frente citada na pasta/nome. */
export function guessSiteId(path: string, sites: Array<{ id: string; name: string }>) {
  const hay = fold(path);
  let best: { id: string; len: number } | null = null;
  for (const site of sites) {
    const name = fold(site.name).trim();
    if (name.length < 3) continue;
    if (hay.includes(name) && (!best || name.length > best.len)) best = { id: site.id, len: name.length };
  }
  return best?.id || "";
}

/** Data completa no nome (10-12-2024, 2024-12-10, 10.12.24...). Retorna yyyy-mm-dd ou "". */
export function guessDocumentDate(path: string) {
  const name = path.split("/").pop() || path;
  const valid = (y: number, m: number, d: number) => {
    if (y < 1980 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return "";
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCMonth() !== m - 1) return "";
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  let m = /(?<!\d)(\d{4})[-_.](\d{1,2})[-_.](\d{1,2})(?!\d)/.exec(name);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = /(?<!\d)(\d{1,2})[-_.](\d{1,2})[-_.](\d{4}|\d{2})(?!\d)/.exec(name);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return valid(y, +m[2], +m[1]);
  }
  return "";
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(n >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

/** Nome seguro para o caminho no armazenamento. */
export function safeStorageName(name: string) {
  const base = name.split("/").pop() || "arquivo";
  return base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(-120);
}
