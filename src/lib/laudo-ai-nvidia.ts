/**
 * Leitura de laudo com a IA da NVIDIA (API Catalog, chave "nvapi-...").
 *
 * A API é compatível com o formato "chat completions". Ela recebe só o TEXTO
 * do laudo (o navegador extrai o texto do PDF); PDF escaneado não funciona
 * por aqui. Modelo configurável em NVIDIA_MODEL; se o modelo for aposentado
 * pela NVIDIA ou estiver fora do ar, tenta os próximos da lista e os que a conta oferece.
 */
import { LAUDO_FIELD_KEYS, parseBrNumber, type LaudoExtraction, type LaudoFieldKey } from "@/lib/laudo-extract";

const ENDPOINT = process.env.NVIDIA_API_URL || "https://integrate.api.nvidia.com/v1/chat/completions";
const MODELS_ENDPOINT = ENDPOINT.replace(/\/chat\/completions$/, "/models");
/** Ordem de preferência; a NVIDIA aposenta modelos, então há reservas. */
const PREFERRED_MODELS = [
  // Catálogo da NVIDIA em dez/2026 (os rápidos primeiro).
  "qwen/qwen4-35b-a3b",
  "z-ai/glm-5.3-flash",
  "minimaxai/minimax-m3.1-flash",
  "nvidia/nemotron-3.5-lightning-30b-a3b",
  "moonshotai/kimi-k3.1-pro",
  "nvidia/nemotron-3-ultra-550b-a55b",
  "stepfun-ai/step-5-preview",
  "google/gemma-3-12b-it",
];
/** Último modelo que respondeu (vale enquanto a função estiver quente). */
let workingModel: string | null = null;
/** Modelos que a NVIDIA recusou (aposentados/fora do ar) nesta instância. */
const deadModels = new Set<string>();

/** Modelos de chat disponíveis na conta, para quando os da lista saírem do ar. */
async function availableChatModels(key: string): Promise<string[]> {
  const res = await fetch(MODELS_ENDPOINT, { headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res?.ok) return [];
  const data = await res.json().catch(() => null);
  const ids: string[] = Array.isArray(data?.data) ? data.data.map((m: { id?: unknown }) => String(m.id || "")) : [];
  // Qualquer modelo de texto; tira os que não conversam (embeddings, guardas, visão, etc.).
  const bad = /(embed|rerank|guard|safety|reward|retriev|clip|vlm|-vl-|\bvl\b|ocr|audio|translate|video|detector|calibration|decider|decision|gliner|pii|starcoder|coder|cosmos|omni|-base\b|tiny|-1b|-3b|-4b|nano|bolt)/i;
  const chat = ids.filter((id) => id && !bad.test(id));
  const fast = /(flash|lightning|a3b|mini|small|12b|8b)/i;
  return chat.sort((x, y) => Number(fast.test(y)) - Number(fast.test(x)));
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
    max_tokens: 8192,
    messages: [
      { role: "system", content: `${system}\n\n${JSON_SHAPE}` },
      { role: "user", content: `Arquivo: ${name}\n\nTexto do documento:\n"""\n${text.slice(0, NVIDIA_MAX_TEXT_CHARS)}\n"""` },
    ],
  };

  const startedAt = Date.now();
  const BUDGET_MS = 240_000; // a rota tem 300 s; sobra tempo para responder
  type Attempt = { status: number; body: string };
  const call = async (payload: object): Promise<Attempt> => {
    const left = BUDGET_MS - (Date.now() - startedAt);
    if (left < 5_000) return { status: 504, body: "timeout" };
    try {
      const r = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(Math.min(75_000, left)),
      });
      return { status: r.status, body: await r.text().catch(() => "") };
    } catch {
      return { status: 504, body: "timeout" };
    }
  };
  // Modelo fora do ar: aposentado (404/410), "DEGRADED"/indisponível (400 com
  // essa mensagem), erro do servidor (5xx) ou sem resposta: tenta o próximo.
  const unavailable = (a: Attempt) =>
    a.status === 404 || a.status === 410 || a.status >= 500 ||
    (a.status === 400 && /degraded|cannot be invoked|not found|no longer|unknown model|does not exist|not available|deprecated/i.test(a.body));
  // Pede JSON puro; se o modelo não aceitar response_format, tenta sem.
  const callModel = async (model: string) => {
    const a = await call({ ...base, model, response_format: { type: "json_object" } });
    return (a.status === 400 || a.status === 422) && !unavailable(a) ? call({ ...base, model }) : a;
  };

  const tried = new Set<string>(deadModels);
  const queue = [workingModel, process.env.NVIDIA_MODEL, ...PREFERRED_MODELS].filter((m): m is string => Boolean(m));
  let res: Attempt | null = null;
  let listed = false;
  let attempts = 0;
  while (attempts < 25 && Date.now() - startedAt < BUDGET_MS) {
    const model = queue.find((m) => !tried.has(m));
    if (!model) {
      if (listed) break;
      listed = true;
      queue.push(...(await availableChatModels(key)));
      continue;
    }
    tried.add(model);
    attempts++;
    res = await callModel(model);
    if (!unavailable(res)) {
      if (res.status >= 200 && res.status < 300) {
        workingModel = model;
        if (res.body) {
          // resposta boa, mas sem JSON utilizável: tenta outro modelo
          const content = (() => {
            try {
              const msg = JSON.parse(res.body)?.choices?.[0]?.message;
              const c = typeof msg?.content === "string" ? msg.content : "";
              // Modelos que "pensam" às vezes põem a resposta em reasoning_content.
              return c.includes("{") ? c : typeof msg?.reasoning_content === "string" ? msg.reasoning_content : c;
            } catch {
              return null;
            }
          })();
          if (typeof content === "string" && content.includes("{")) {
            try {
              const out = normalize(pickJson(content));
              console.log("[LAUDO_NVIDIA_OK]", model, attempts, "tentativa(s)");
              return out;
            } catch {
              console.warn("[LAUDO_NVIDIA_BAD_JSON]", model);
              workingModel = null;
              continue;
            }
          }
          console.warn("[LAUDO_NVIDIA_EMPTY]", model, res.body.slice(0, 200));
          workingModel = null;
          continue;
        }
      }
      break;
    }
    console.warn("[LAUDO_NVIDIA_MODEL_UNAVAILABLE]", model, res.status, res.body.slice(0, 160));
    if (res.status === 404 || res.status === 410 || res.status === 400) deadModels.add(model);
    if (workingModel === model) workingModel = null;
  }
  if (!res || unavailable(res) || (res.status >= 200 && res.status < 300)) {
    console.error("[LAUDO_NVIDIA_NONE]", attempts, "tentativas", Math.round((Date.now() - startedAt) / 1000), "s", res?.status, res?.body.slice(0, 200));
    throw new NvidiaError("Nenhum modelo de IA da NVIDIA respondeu agora. Tente de novo em alguns minutos.", 503);
  }

  if (res.status === 401 || res.status === 403) throw new NvidiaError("Chave da IA (NVIDIA) inválida ou sem acesso a este modelo.", 503);
  if (res.status === 429) throw new NvidiaError("Limite gratuito da IA atingido. Espere um minuto e tente de novo.", 429);
  if (res.status === 402) throw new NvidiaError("Os créditos gratuitos da IA (NVIDIA) acabaram.", 503);
  console.error("[LAUDO_NVIDIA_ERROR]", res.status, res.body.slice(0, 500));
  throw new NvidiaError("Falha na leitura com IA. Tente de novo.", 502);
}
