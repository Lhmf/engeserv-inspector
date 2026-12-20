/**
 * Leitura de laudo com a IA da NVIDIA (API Catalog, chave "nvapi-...").
 *
 * A API é compatível com o formato "chat completions". Ela recebe só o TEXTO
 * do laudo (o navegador extrai o texto do PDF); PDF escaneado não funciona
 * por aqui. Modelo configurável em NVIDIA_MODEL; se o modelo for aposentado
 * pela NVIDIA (404/410), tenta os próximos da lista e os que a conta oferece.
 */
import { LAUDO_FIELD_KEYS, parseBrNumber, type LaudoExtraction, type LaudoFieldKey } from "@/lib/laudo-extract";

const ENDPOINT = process.env.NVIDIA_API_URL || "https://integrate.api.nvidia.com/v1/chat/completions";
const MODELS_ENDPOINT = ENDPOINT.replace(/\/chat\/completions$/, "/models");
/** Ordem de preferência; a NVIDIA aposenta modelos, então há reservas. */
const PREFERRED_MODELS = [
  "meta/llama-4-maverick-17b-128e-instruct",
  "qwen/qwen3-next-80b-a3b-instruct",
  "mistralai/mistral-medium-3-instruct",
  "deepseek-ai/deepseek-v3.1",
  "meta/llama-3.1-70b-instruct",
  "meta/llama-3.3-70b-instruct",
];
/** Último modelo que respondeu (vale enquanto a função estiver quente). */
let workingModel: string | null = null;

/** Modelos de chat disponíveis na conta, para quando os da lista saírem do ar. */
async function availableChatModels(key: string): Promise<string[]> {
  const res = await fetch(MODELS_ENDPOINT, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return [];
  const data = await res.json().catch(() => null);
  const ids: string[] = Array.isArray(data?.data) ? data.data.map((m: { id?: unknown }) => String(m.id || "")) : [];
  const good = /(llama|qwen|mistral|deepseek|nemotron|gemma|gpt-oss)/i;
  const bad = /(embed|rerank|guard|reward|vision|vl\b|coder|safety|parse|retriev|clip|-vl-|ocr|audio|translate)/i;
  const chat = ids.filter((id) => good.test(id) && !bad.test(id) && /(instruct|chat|maverick|scout|v3|oss|super|ultra)/i.test(id));
  return chat.sort((a, b) => Number(/70b|maverick|80b|v3|super|ultra|120b/i.test(b)) - Number(/70b|maverick|80b|v3|super|ultra|120b/i.test(a)));
}
/** ~40 mil tokens de texto: cabe no modelo e no limite gratuito. */
export const NVIDIA_MAX_TEXT_CHARS = 120_000;

const NUMBER_FIELDS = new Set<LaudoFieldKey>([
  "manufactureYear", "designPressureBar", "designTempC", "mawpBar", "hydroTestPressureBar", "operatingPressureBar",
  "operatingTempC", "volumeLiters", "insideDiameterMm", "lengthMm", "originalThicknessMm", "headNominalThicknessMm",
  "minThicknessMm", "riskGroup",
]);
const ENUMS: Partial<Record<LaudoFieldKey, string[]>> = {
  orientation: ["Horizontal", "Vertical"],
  headType: ["Semieliptico", "Semiesferico", "Torisferico", "Plano", "Cone"],
  fluidClass: ["A", "B", "C", "D"],
  nr13Category: ["I", "II", "III", "IV", "V"],
};

const JSON_SHAPE = `Responda SOMENTE com um objeto JSON (sem texto antes ou depois) com exatamente estas chaves, usando null quando o dado não estiver no documento:
{
  "tag": string, "description": string, "manufacturer": string, "manufactureYear": inteiro,
  "serialNumber": string, "designCode": string, "installationLocation": string,
  "designPressureBar": número, "designTempC": número, "mawpBar": número (PMTA em bar),
  "hydroTestPressureBar": número (bar), "lastHydroTestDate": "aaaa-mm-dd",
  "operatingPressureBar": número, "operatingTempC": número, "volumeLiters": número,
  "insideDiameterMm": número, "lengthMm": número, "orientation": "Horizontal" | "Vertical",
  "headType": "Semieliptico" | "Semiesferico" | "Torisferico" | "Plano" | "Cone",
  "bodyMaterial": string, "headMaterial": string, "originalThicknessMm": número,
  "headNominalThicknessMm": número, "minThicknessMm": número, "fluidType": string,
  "fluidClass": "A" | "B" | "C" | "D", "riskGroup": inteiro de 1 a 5,
  "nr13Category": "I" | "II" | "III" | "IV" | "V", "artNumber": string,
  "laudoDate": "aaaa-mm-dd" (data da inspeção/emissão), "nextInspectionDate": "aaaa-mm-dd" (próxima inspeção)
}
Números com ponto decimal (ex.: 12.06), sem unidade.`;

export class NvidiaError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function pickJson(content: string): Record<string, unknown> {
  const clean = content.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/```(?:json)?/gi, "");
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start < 0 || end <= start) throw new NvidiaError("A IA não devolveu os dados no formato esperado. Tente de novo.", 502);
  try {
    return JSON.parse(clean.slice(start, end + 1));
  } catch {
    throw new NvidiaError("A IA não devolveu os dados no formato esperado. Tente de novo.", 502);
  }
}

function normalize(raw: Record<string, unknown>): LaudoExtraction {
  const fields: LaudoExtraction["fields"] = {};
  const iso = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null);
  for (const key of LAUDO_FIELD_KEYS) {
    const v = raw[key];
    if (v === null || v === undefined || v === "" || v === "null") continue;
    if (NUMBER_FIELDS.has(key)) {
      const n = typeof v === "number" ? v : parseBrNumber(String(v).replace(/[^\d.,\-]/g, ""));
      if (n === null || !Number.isFinite(n)) continue;
      fields[key] = key === "manufactureYear" || key === "riskGroup" ? Math.round(n) : n;
    } else if (key === "lastHydroTestDate") {
      const d = iso(v);
      if (d) fields[key] = d;
    } else {
      const s = String(v).trim().slice(0, 200);
      const allowed = ENUMS[key];
      if (allowed) {
        const match = allowed.find((a) => a.toLowerCase() === s.toLowerCase());
        if (match) fields[key] = match;
      } else if (s) {
        fields[key] = s;
      }
    }
  }
  if (typeof fields.riskGroup === "number" && (fields.riskGroup < 1 || fields.riskGroup > 5)) delete fields.riskGroup;
  return { fields, laudoDate: iso(raw.laudoDate), nextInspectionDate: iso(raw.nextInspectionDate) };
}

export async function extractWithNvidia(text: string, name: string, system: string): Promise<LaudoExtraction> {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) throw new NvidiaError("Leitura com IA não configurada.", 503);
  const base = {
    temperature: 0,
    max_tokens: 2048,
    messages: [
      { role: "system", content: `${system}\n\n${JSON_SHAPE}` },
      { role: "user", content: `Arquivo: ${name}\n\nTexto do documento:\n"""\n${text.slice(0, NVIDIA_MAX_TEXT_CHARS)}\n"""` },
    ],
  };

  const call = (payload: object) =>
    fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(120_000),
    });
  // Pede JSON puro; se o modelo não aceitar response_format, tenta sem.
  const callModel = async (model: string) => {
    const r = await call({ ...base, model, response_format: { type: "json_object" } });
    return r.status === 400 || r.status === 422 ? call({ ...base, model }) : r;
  };
  // Modelo aposentado/inexistente (404/410): tenta o próximo.
  const gone = (r: Response) => r.status === 404 || r.status === 410;

  const tried = new Set<string>();
  const queue = [workingModel, process.env.NVIDIA_MODEL, ...PREFERRED_MODELS].filter((m): m is string => Boolean(m));
  let res: Response | null = null;
  let listed = false;
  while (true) {
    const model = queue.find((m) => !tried.has(m));
    if (!model) {
      if (listed) break;
      listed = true;
      queue.push(...(await availableChatModels(key)));
      continue;
    }
    tried.add(model);
    res = await callModel(model);
    if (!gone(res)) {
      if (res.ok) workingModel = model;
      break;
    }
    console.warn("[LAUDO_NVIDIA_MODEL_GONE]", model, res.status);
    if (tried.size >= 12) break;
  }
  if (!res || gone(res)) throw new NvidiaError("Nenhum modelo de IA da NVIDIA disponível agora. Tente mais tarde.", 503);

  if (res.status === 401 || res.status === 403) throw new NvidiaError("Chave da IA (NVIDIA) inválida ou sem acesso a este modelo.", 503);
  if (res.status === 429) throw new NvidiaError("Limite gratuito da IA atingido. Espere um minuto e tente de novo.", 429);
  if (res.status === 402) throw new NvidiaError("Os créditos gratuitos da IA (NVIDIA) acabaram.", 503);
  if (!res.ok) {
    console.error("[LAUDO_NVIDIA_ERROR]", res.status, (await res.text().catch(() => "")).slice(0, 500));
    throw new NvidiaError("Falha na leitura com IA. Tente de novo.", 502);
  }
  const data = await res.json().catch(() => null);
  const content: unknown = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new NvidiaError("A IA não devolveu resposta. Tente de novo.", 502);
  return normalize(pickJson(content));
}
