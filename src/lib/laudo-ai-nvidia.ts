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
  "operatingTempC", "volumeLiters", "insideDiameterMm", "lengthMm", "totalLengthMm", "originalThicknessMm", "headNominalThicknessMm",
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
  "insideDiameterMm": número, "lengthMm": número, "totalLengthMm": número, "orientation": "Horizontal" | "Vertical",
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

/** Texto enviado à IA: o começo do laudo (onde ficam os dados do vaso) e os trechos com as palavras-chave. */
export const NVIDIA_SEND_CHARS = 28_000;
const KEYWORDS = /(PMTA|press[aã]o|TAG|identifica|fabricante|ano de fabrica|n[uú]mero de s[eé]rie|c[oó]digo de projeto|temperatura|volume|di[aâ]metro|comprimento|espessura|material|tampo|fluido|classe|grupo de potencial|categoria|ART\b|teste hidrost|pr[oó]xima inspe|data da inspe|emiss[aã]o)/i;
export function selectRelevantText(text: string, limit = NVIDIA_SEND_CHARS): string {
  if (text.length <= limit) return text;
  const head = text.slice(0, Math.floor(limit * 0.55));
  const lines = text.slice(head.length).split(/\n+/);
  const picked: string[] = [];
  let size = head.length;
  for (let i = 0; i < lines.length && size < limit; i++) {
    if (!KEYWORDS.test(lines[i])) continue;
    const chunk = lines.slice(Math.max(0, i - 1), i + 2).join("\n").trim();
    if (!chunk || picked.includes(chunk)) continue;
    picked.push(chunk);
    size += chunk.length + 5;
  }
  return `${head}\n[...]\n${picked.join("\n[...]\n")}`.slice(0, limit);
}

type Attempt = { status: number; body: string; content?: string };

export async function extractWithNvidia(text: string, name: string, system: string): Promise<LaudoExtraction> {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) throw new NvidiaError("Leitura com IA não configurada.", 503);
  const base = {
    temperature: 0,
    max_tokens: 4096,
    stream: true,
    // Pede para não "pensar" antes de responder (cada modelo entende um destes).
    chat_template_kwargs: { thinking: false, enable_thinking: false },
    messages: [
      { role: "system", content: `/no_think\n${system}\n\n${JSON_SHAPE}\nResponda direto, sem raciocínio.` },
      { role: "user", content: `Arquivo: ${name}\n\nTexto do documento:\n"""\n${selectRelevantText(text)}\n"""` },
    ],
  };

  const startedAt = Date.now();
  const BUDGET_MS = 250_000; // a rota tem 300 s
  const FIRST_TOKEN_MS = 30_000; // modelo que não começa a responder nisso está na fila: desiste
  const PARALLEL = 3;

  /** Chama um modelo com streaming; junta o texto da resposta. */
  const callOnce = async (model: string, payload: object, outer: AbortSignal): Promise<Attempt> => {
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    outer.addEventListener("abort", abort);
    let firstTimer: ReturnType<typeof setTimeout> | undefined;
    const left = BUDGET_MS - (Date.now() - startedAt);
    const totalTimer = setTimeout(abort, Math.max(1_000, left));
    try {
      firstTimer = setTimeout(abort, FIRST_TOKEN_MS);
      const r = await fetch(ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ ...payload, model }),
        signal: ctrl.signal,
      });
      if (!r.ok || !r.body) {
        clearTimeout(firstTimer);
        return { status: r.status, body: await r.text().catch(() => "") };
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let content = "";
      let reasoning = "";
      let gotToken = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith("data:")) continue;
          const data = t.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const delta = JSON.parse(data)?.choices?.[0]?.delta;
            if (typeof delta?.content === "string") content += delta.content;
            if (typeof delta?.reasoning_content === "string") reasoning += delta.reasoning_content;
            if (!gotToken && (delta?.content || delta?.reasoning_content)) {
              gotToken = true;
              clearTimeout(firstTimer);
            }
          } catch {
            /* linha incompleta */
          }
        }
      }
      clearTimeout(firstTimer);
      return { status: 200, body: "", content: content.includes("{") ? content : reasoning || content };
    } catch {
      return { status: 504, body: outer.aborted ? "cancelado" : "sem resposta a tempo" };
    } finally {
      clearTimeout(firstTimer);
      clearTimeout(totalTimer);
      outer.removeEventListener("abort", abort);
    }
  };

  // Modelo fora do ar: aposentado (404/410), "DEGRADED"/indisponível, erro do servidor (5xx) ou sem resposta.
  const unavailable = (a: Attempt) =>
    a.status === 404 || a.status === 410 || a.status >= 500 ||
    (a.status === 400 && /degraded|cannot be invoked|not found|no longer|unknown model|does not exist|not available|deprecated/i.test(a.body));

  /** Tenta um modelo; devolve os dados ou o motivo da falha. */
  const tryModel = async (model: string, outer: AbortSignal): Promise<{ model: string; out?: LaudoExtraction; fail?: Attempt }> => {
    let a = await callOnce(model, { ...base, response_format: { type: "json_object" } }, outer);
    // Parâmetro não aceito (response_format/chat_template_kwargs): tenta o pedido simples.
    if ((a.status === 400 || a.status === 422) && !unavailable(a)) {
      const { chat_template_kwargs: _drop, ...plain } = base;
      a = await callOnce(model, plain, outer);
    }
    if (a.status === 200) {
      try {
        if (!a.content || !a.content.includes("{")) throw new Error("vazio");
        return { model, out: normalize(pickJson(a.content)) };
      } catch {
        return { model, fail: { status: 502, body: `sem JSON: ${(a.content || "").slice(0, 120)}` } };
      }
    }
    return { model, fail: a };
  };

  const tried = new Set<string>(deadModels);
  const queue = [workingModel, process.env.NVIDIA_MODEL, ...PREFERRED_MODELS].filter((m): m is string => Boolean(m));
  let listed = false;
  let lastFail: Attempt | null = null;
  let rounds = 0;
  while (Date.now() - startedAt < BUDGET_MS - 10_000 && rounds < 6) {
    let batch = [...new Set(queue.filter((m) => !tried.has(m)))].slice(0, PARALLEL);
    if (!batch.length) {
      if (listed) break;
      listed = true;
      queue.push(...(await availableChatModels(key)));
      continue;
    }
    rounds++;
    batch.forEach((m) => tried.add(m));
    // Vários modelos ao mesmo tempo: vale a primeira resposta boa.
    const ctrl = new AbortController();
    const winner = await new Promise<{ model: string; out: LaudoExtraction } | null>((resolve) => {
      let pending = batch.length;
      for (const model of batch) {
        tryModel(model, ctrl.signal).then((r) => {
          if (r.out) {
            ctrl.abort();
            resolve({ model: r.model, out: r.out });
            return;
          }
          if (r.fail && !ctrl.signal.aborted) {
            lastFail = r.fail;
            console.warn("[LAUDO_NVIDIA_MODEL_UNAVAILABLE]", model, r.fail.status, r.fail.body.slice(0, 160));
            if (r.fail.status === 404 || r.fail.status === 410 || (r.fail.status === 400 && unavailable(r.fail))) deadModels.add(model);
            if (workingModel === model) workingModel = null;
          }
          if (--pending === 0) resolve(null);
        });
      }
    });
    if (winner) {
      workingModel = winner.model;
      console.log("[LAUDO_NVIDIA_OK]", winner.model, Math.round((Date.now() - startedAt) / 1000), "s");
      return winner.out;
    }
    const f = lastFail as Attempt | null;
    if (f && (f.status === 401 || f.status === 403 || f.status === 402 || f.status === 429)) break;
    batch = [];
  }

  const f = lastFail as Attempt | null;
  console.error("[LAUDO_NVIDIA_NONE]", tried.size, "modelos", Math.round((Date.now() - startedAt) / 1000), "s", f?.status, f?.body.slice(0, 200));
  if (f?.status === 401 || f?.status === 403) throw new NvidiaError("Chave da IA (NVIDIA) inválida ou sem acesso a estes modelos.", 503);
  if (f?.status === 429) throw new NvidiaError("Limite gratuito da IA atingido. Espere um minuto e tente de novo.", 429);
  if (f?.status === 402) throw new NvidiaError("Os créditos gratuitos da IA (NVIDIA) acabaram.", 503);
  throw new NvidiaError("A IA da NVIDIA está lenta ou fora do ar agora. Tente de novo em alguns minutos, ou use a leitura rápida.", 503);
}
