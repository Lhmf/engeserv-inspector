import { NextRequest, NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import * as z from "zod/v4";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { LAUDO_FIELD_KEYS, type LaudoExtraction } from "@/lib/laudo-extract";
import { extractWithNvidia, NvidiaError, NVIDIA_MAX_TEXT_CHARS } from "@/lib/laudo-ai-nvidia";

/**
 * Leitura de laudo/prontuário antigo com IA: recebe um documento da biblioteca
 * (docId) ou um PDF/imagem enviado agora e devolve os dados do vaso.
 * Nada é gravado aqui: o usuário confere e aplica na ficha.
 */

export const maxDuration = 300;
export const dynamic = "force-dynamic";

// O PDF vai em base64 (+33%) e a requisição à IA aceita até 32 MB.
const MAX_BYTES = 22 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

const str = z.string().nullable();
const num = z.number().nullable();

const ExtractionSchema = z.object({
  tag: str.describe("TAG / identificação do vaso, ex.: VP-01"),
  description: str.describe("Descrição do equipamento, ex.: Reservatório de ar comprimido"),
  manufacturer: str,
  manufactureYear: z.number().int().nullable(),
  serialNumber: str,
  designCode: str.describe("Código de projeto/construção, ex.: ASME Sec. VIII Div. 1"),
  installationLocation: str,
  designPressureBar: num,
  designTempC: num,
  mawpBar: num.describe("PMTA em bar"),
  hydroTestPressureBar: num.describe("Pressão de teste hidrostático em bar"),
  lastHydroTestDate: str.describe("Data do último teste hidrostático, aaaa-mm-dd"),
  operatingPressureBar: num,
  operatingTempC: num,
  volumeLiters: num,
  insideDiameterMm: num,
  lengthMm: num.describe("Comprimento entre soldas (costado) em mm"),
  totalLengthMm: num.describe("Comprimento total do vaso em mm"),
  orientation: z.enum(["Horizontal", "Vertical"]).nullable(),
  headType: z.enum(["Semieliptico", "Semiesferico", "Torisferico", "Plano", "Cone"]).nullable(),
  bodyMaterial: str,
  headMaterial: str,
  originalThicknessMm: num.describe("Espessura nominal do casco/costado em mm"),
  headNominalThicknessMm: num.describe("Espessura nominal dos tampos em mm"),
  minThicknessMm: num.describe("Espessura mínima admissível/requerida em mm"),
  fluidType: str,
  fluidClass: z.enum(["A", "B", "C", "D"]).nullable(),
  riskGroup: z.number().int().nullable().describe("Grupo de potencial de risco, 1 a 5"),
  nr13Category: z.enum(["I", "II", "III", "IV", "V"]).nullable(),
  artNumber: str.describe("Número da ART do laudo/equipamento"),
  laudoDate: str.describe("Data da inspeção ou emissão do laudo, aaaa-mm-dd"),
  nextInspectionDate: str.describe("Data da próxima inspeção (a mais próxima, externa ou interna), aaaa-mm-dd"),
});

const SYSTEM = `Você lê laudos técnicos de inspeção NR-13 e prontuários de vasos de pressão (documentos brasileiros) e extrai os dados do equipamento.

Regras:
- Preencha só o que está escrito no documento. Se um dado não aparece ou está ilegível, use null. Não estime nem calcule valores que o documento não traz.
- Se o documento trata de mais de um vaso, use o vaso principal (o do título/identificação do laudo).
- Converta as unidades: pressões para bar (1 kgf/cm² = 0,980665 bar; 1 psi = 0,0689476 bar; 1 MPa = 10 bar), temperaturas para °C, volume para litros (1 m³ = 1000 L), dimensões e espessuras para mm. Arredonde pressões a 2 casas.
- Datas no formato aaaa-mm-dd.
- Textos curtos, como aparecem no documento (sem rótulos).`;

function isImageType(t: string): t is ImageType {
  return (IMAGE_TYPES as readonly string[]).includes(t);
}

/** Qual IA está configurada: Claude (lê o PDF inteiro) ou NVIDIA (só texto). */
function provider(): "claude" | "nvidia" | null {
  if (process.env.ANTHROPIC_API_KEY) return "claude";
  if (process.env.NVIDIA_API_KEY) return "nvidia";
  return null;
}

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const p = provider();
  // needsText: o navegador extrai o texto do PDF e envia só o texto.
  return NextResponse.json({ ai: Boolean(p), provider: p, needsText: p === "nvidia", maxTextChars: NVIDIA_MAX_TEXT_CHARS });
}

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const p = provider();
  if (!p) {
    return NextResponse.json({ error: "Leitura com IA não configurada (falta a chave da IA no servidor)." }, { status: 503 });
  }

  if (p === "nvidia") {
    const body = await req.json().catch(() => null);
    const text = typeof body?.text === "string" ? body.text : "";
    if (text.replace(/\s/g, "").length < 40) {
      return NextResponse.json({ error: "Este PDF não tem texto (provavelmente é escaneado). A IA configurada só lê PDF com texto." }, { status: 400 });
    }
    try {
      const result = await extractWithNvidia(text, String(body?.name || "documento"), SYSTEM);
      return NextResponse.json({ ...result, truncated: text.length > NVIDIA_MAX_TEXT_CHARS });
    } catch (error) {
      if (error instanceof NvidiaError) return NextResponse.json({ error: error.message }, { status: error.status });
      console.error("[LAUDO_NVIDIA_ERROR]", error);
      return NextResponse.json({ error: "Falha na leitura com IA. Tente de novo." }, { status: 502 });
    }
  }

  let bytes: ArrayBuffer;
  let mediaType: string;
  let name: string;
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const body = await req.json().catch(() => null);
    const doc = body?.docId
      ? await prisma.clientDocument.findUnique({ where: { id: String(body.docId) }, select: { url: true, mimeType: true, originalName: true, sizeBytes: true } })
      : null;
    if (!doc) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
    if (doc.sizeBytes > MAX_BYTES) return NextResponse.json({ error: "Arquivo grande demais para a leitura com IA (máx. 22 MB)." }, { status: 413 });
    const res = await fetch(doc.url).catch(() => null);
    if (!res?.ok) return NextResponse.json({ error: "Não foi possível abrir o arquivo guardado." }, { status: 502 });
    bytes = await res.arrayBuffer();
    mediaType = (res.headers.get("content-type") || doc.mimeType || "").split(";")[0];
    name = doc.originalName;
  } else {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Envie o PDF do laudo." }, { status: 400 });
    if (file.size > MAX_BYTES) return NextResponse.json({ error: "Arquivo grande demais para a leitura com IA (máx. 22 MB)." }, { status: 413 });
    bytes = await file.arrayBuffer();
    mediaType = file.type;
    name = file.name;
  }
  if (/\.pdf$/i.test(name) && !isImageType(mediaType)) mediaType = "application/pdf";

  const data = Buffer.from(bytes).toString("base64");
  let source: Anthropic.Beta.BetaContentBlockParam;
  if (mediaType === "application/pdf") {
    source = { type: "document", source: { type: "base64", media_type: "application/pdf", data } };
  } else if (isImageType(mediaType)) {
    source = { type: "image", source: { type: "base64", media_type: mediaType, data } };
  } else {
    return NextResponse.json({ error: "A leitura com IA aceita PDF ou imagem (JPG, PNG)." }, { status: 400 });
  }

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      // Se o modelo recusar, o próprio servidor da API tenta outro modelo.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(ExtractionSchema) },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [source, { type: "text", text: `Arquivo: ${name}\nExtraia os dados do vaso deste documento.` }],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json({ error: "A IA não conseguiu ler este documento." }, { status: 422 });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return NextResponse.json({ error: "A IA não devolveu uma resposta completa. Tente de novo." }, { status: 502 });
    }

    const out = response.parsed_output;
    const fields: LaudoExtraction["fields"] = {};
    for (const key of LAUDO_FIELD_KEYS) {
      const v = out[key];
      if (v !== null && v !== undefined && v !== "") fields[key] = v;
    }
    const iso = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    if (typeof fields.lastHydroTestDate === "string" && !iso(fields.lastHydroTestDate)) delete fields.lastHydroTestDate;
    const result: LaudoExtraction = { fields, laudoDate: iso(out.laudoDate), nextInspectionDate: iso(out.nextInspectionDate) };
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Muitas leituras ao mesmo tempo. Tente de novo em um minuto." }, { status: 429 });
    }
    if (error instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "Chave da IA inválida no servidor." }, { status: 503 });
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("[LAUDO_IA_400]", error.message);
      return NextResponse.json({ error: "A IA não aceitou este arquivo (PDF protegido, corrompido ou grande demais)." }, { status: 400 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("[LAUDO_IA_ERROR]", error.status, error.message);
      return NextResponse.json({ error: "Falha na leitura com IA. Tente de novo." }, { status: 502 });
    }
    throw error;
  }
}
