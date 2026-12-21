/**
 * Cloudflare R2 (compatível com S3) — armazenamento dos arquivos do app.
 *
 * Variáveis de ambiente:
 *   R2_ACCOUNT_ID         id da conta Cloudflare
 *   R2_ACCESS_KEY_ID      chave de API do R2 (Object Read & Write no bucket)
 *   R2_SECRET_ACCESS_KEY  segredo da chave
 *   R2_BUCKET             nome do bucket
 *   R2_PUBLIC_URL         endereço público do bucket (https://pub-xxxx.r2.dev ou domínio próprio)
 *
 * Os arquivos são servidos pelo endereço público; o envio é feito direto do
 * navegador para o R2 com uma URL assinada (sem passar pelo servidor do app).
 */
import { AwsClient } from "aws4fetch";

export function r2Configured(): boolean {
  return Boolean(
    process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET && process.env.R2_PUBLIC_URL,
  );
}

/** Confere se as variáveis do R2 têm o formato certo; devolve o problema em português ou null. */
export function r2ConfigProblem(): string | null {
  if (!r2Configured()) return null;
  const acc = process.env.R2_ACCOUNT_ID!.trim();
  if (!process.env.R2_ENDPOINT && !/^[a-f0-9]{32}$/i.test(acc)) {
    return "R2_ACCOUNT_ID inválido: deve ser o código de 32 letras/números da conta Cloudflare (aparece na página do R2, em Account Details), não o nome do campo.";
  }
  if (!/^https?:\/\/[^\s]+$/.test(process.env.R2_PUBLIC_URL!.trim())) {
    return "R2_PUBLIC_URL inválido: deve ser o endereço completo, como https://pub-xxxx.r2.dev.";
  }
  if (/\s/.test(process.env.R2_BUCKET!.trim())) return "R2_BUCKET inválido: o nome do bucket não tem espaços.";
  if (/\s/.test(process.env.R2_ACCESS_KEY_ID!.trim()) || /\s/.test(process.env.R2_SECRET_ACCESS_KEY!.trim())) {
    return "R2_ACCESS_KEY_ID ou R2_SECRET_ACCESS_KEY inválido: parece ter o nome do campo ou espaços em vez da chave.";
  }
  return null;
}

/** Há algum armazenamento de arquivos configurado (R2 ou Vercel Blob)? */
export function storageConfigured(): boolean {
  return r2Configured() || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

let client: AwsClient | null = null;
function aws(): AwsClient {
  if (!client) {
    client = new AwsClient({
      accessKeyId: process.env.R2_ACCESS_KEY_ID!.trim(),
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!.trim(),
      service: "s3",
      region: "auto",
    });
  }
  return client;
}

/** Codifica cada parte do caminho (mantém as barras). */
function encodeKey(key: string) {
  return key.split("/").map(encodeURIComponent).join("/");
}

function objectUrl(key: string) {
  const endpoint = process.env.R2_ENDPOINT || `https://${process.env.R2_ACCOUNT_ID!.trim()}.r2.cloudflarestorage.com`;
  return `${endpoint.replace(/\/+$/, "")}/${process.env.R2_BUCKET!.trim()}/${encodeKey(key)}`;
}

export function r2PublicUrl(key: string) {
  return `${process.env.R2_PUBLIC_URL!.trim().replace(/\/+$/, "")}/${encodeKey(key)}`;
}

/** Se a URL é de um arquivo deste bucket, devolve a chave (caminho) dele. */
export function r2KeyFromUrl(url: string): string | null {
  const base = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "");
  if (!base || !url.startsWith(`${base}/`)) return null;
  try {
    return decodeURIComponent(url.slice(base.length + 1).split("?")[0]);
  } catch {
    return null;
  }
}

export async function r2Put(key: string, body: Blob | ArrayBuffer | Uint8Array, contentType: string): Promise<string> {
  const res = await aws().fetch(objectUrl(key), {
    method: "PUT",
    body: body as BodyInit,
    headers: { "Content-Type": contentType || "application/octet-stream" },
  });
  if (!res.ok) throw new Error(`Falha ao gravar no armazenamento (${res.status}).`);
  return r2PublicUrl(key);
}

export async function r2Delete(key: string): Promise<void> {
  await aws().fetch(objectUrl(key), { method: "DELETE" });
}

export async function r2Head(key: string): Promise<{ size: number; contentType: string } | null> {
  const res = await aws().fetch(objectUrl(key), { method: "HEAD" });
  if (!res.ok) return null;
  return { size: Number(res.headers.get("content-length") || 0), contentType: res.headers.get("content-type") || "" };
}

/** URL assinada para o navegador enviar o arquivo direto ao R2 (PUT). */
export async function r2PresignPut(key: string, expiresSeconds = 3600): Promise<string> {
  const url = new URL(objectUrl(key));
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await aws().sign(url.toString(), { method: "PUT", aws: { signQuery: true } });
  return signed.url;
}

/** Sufixo aleatório para não sobrescrever arquivos com o mesmo nome. */
export function randomSuffix() {
  return Math.random().toString(36).slice(2, 10);
}
