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
/** Account ID: aceita o código ou o endereço da API S3 (https://<id>.r2.cloudflarestorage.com). */
function accountId() {
  const raw = (process.env.R2_ACCOUNT_ID || "").trim();
  return raw.match(/([a-f0-9]{32})\.r2\.cloudflarestorage\.com/i)?.[1] ?? raw;
}

export function r2ConfigProblem(): string | null {
  if (!r2Configured()) return null;
  const v = (k: string) => (process.env[k] || "").trim();
  const problems: string[] = [];
  if (!process.env.R2_ENDPOINT && !/^[a-f0-9]{32}$/i.test(accountId())) {
    problems.push("R2_ACCOUNT_ID deve ser o código de 32 letras/números da conta (página do R2 → Account Details → Account ID)");
  }
  if (!/^[A-Za-z0-9]{20,}$/.test(v("R2_ACCESS_KEY_ID"))) {
    problems.push("R2_ACCESS_KEY_ID deve ser a chave longa (32 letras/números) mostrada ao criar o token do R2");
  }
  if (!/^[A-Za-z0-9+/=_-]{30,}$/.test(v("R2_SECRET_ACCESS_KEY"))) {
    problems.push("R2_SECRET_ACCESS_KEY deve ser o segredo longo (64 letras/números) mostrado ao criar o token do R2");
  }
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(v("R2_BUCKET"))) problems.push("R2_BUCKET deve ser só o nome do bucket, ex.: engeserv-arquivos");
  if (!/^https:\/\/[^\s]+$/.test(v("R2_PUBLIC_URL")) && !process.env.R2_ENDPOINT) {
    problems.push("R2_PUBLIC_URL deve ser o endereço completo, ex.: https://pub-xxxx.r2.dev");
  }
  return problems.length ? `Corrija na Vercel: ${problems.join("; ")}.` : null;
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
  const endpoint = process.env.R2_ENDPOINT || `https://${accountId()}.r2.cloudflarestorage.com`;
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
