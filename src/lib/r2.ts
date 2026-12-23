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
  const keyLen = v("R2_ACCESS_KEY_ID").length;
  const secretLen = v("R2_SECRET_ACCESS_KEY").length;
  if (!/^[a-f0-9]{32}$/i.test(v("R2_ACCESS_KEY_ID"))) {
    problems.push(`R2_ACCESS_KEY_ID deve ser o "Access Key ID" do token (32 caracteres de 0-9 e a-f); o valor salvo tem ${keyLen}`);
  }
  if (v("R2_ACCESS_KEY_ID").toLowerCase() === accountId().toLowerCase()) {
    problems.push("R2_ACCESS_KEY_ID está igual ao Account ID; cole o \"Access Key ID\" do token (é outro código de 32 caracteres)");
  }
  if (!/^[a-f0-9]{64}$/i.test(v("R2_SECRET_ACCESS_KEY"))) {
    problems.push(`R2_SECRET_ACCESS_KEY deve ser o "Secret Access Key" do token (64 caracteres de 0-9 e a-f), não o "Token value"; o valor salvo tem ${secretLen}`);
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
  // O R2 exige o tamanho (Content-Length): Blob/File virariam envio em
  // pedaços sem tamanho e o R2 responde 411. Envia os bytes de uma vez.
  const bytes = body instanceof Uint8Array ? body : new Uint8Array(body instanceof ArrayBuffer ? body : await body.arrayBuffer());
  // Assina e envia os bytes direto (sem objeto Request), para o tamanho ir junto.
  const signed = await aws().sign(objectUrl(key), {
    method: "PUT",
    body: bytes as BodyInit,
    headers: { "Content-Type": contentType || "application/octet-stream" },
  });
  const headers = new Headers(signed.headers);
  headers.set("Content-Length", String(bytes.byteLength));
  const res = await fetch(signed.url, { method: "PUT", headers, body: bytes as BodyInit, cache: "no-store" });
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

/** URL assinada de leitura que força o download com o nome original do arquivo. */
export async function r2PresignDownload(key: string, filename: string, expiresSeconds = 600): Promise<string> {
  const url = new URL(objectUrl(key));
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const ascii = filename.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || "arquivo";
  url.searchParams.set("response-content-disposition", `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  const signed = await aws().sign(url.toString(), { method: "GET", aws: { signQuery: true } });
  return signed.url;
}

/** Link assinado para EXIBIR (imagem no laudo), sem forçar download. Funciona mesmo com o bucket privado. */
export async function r2PresignView(key: string, expiresSeconds = 3600): Promise<string> {
  const url = new URL(objectUrl(key));
  url.searchParams.set("X-Amz-Expires", String(expiresSeconds));
  const signed = await aws().sign(url.toString(), { method: "GET", aws: { signQuery: true } });
  return signed.url;
}

/** Sufixo aleatório para não sobrescrever arquivos com o mesmo nome. */
export function randomSuffix() {
  return Math.random().toString(36).slice(2, 10);
}

export type R2Check = { step: string; ok: boolean; detail: string };

/** Diagnóstico: grava, lê pelo endereço público e confere o CORS para o site. */
export async function r2Diagnose(origin: string): Promise<R2Check[]> {
  const checks: R2Check[] = [];
  const problem = r2ConfigProblem();
  checks.push({ step: "Variáveis R2_* na Vercel", ok: !problem, detail: problem || "formato certo" });
  if (problem) return checks;
  const key = `engeserv/_teste/conexao-${randomSuffix()}.txt`;

  // 1) Gravar com as chaves (confere Account ID, chave e segredo).
  const put = await aws().fetch(objectUrl(key), { method: "PUT", body: "teste", headers: { "Content-Type": "text/plain" } }).catch((e) => e as Error);
  if (put instanceof Error) {
    checks.push({ step: "Gravar no bucket com as chaves", ok: false, detail: `sem conexão com o R2 (${put.message}). Confira o R2_ACCOUNT_ID.` });
    return checks;
  }
  const putBody = put.ok ? "" : (await put.text().catch(() => "")).slice(0, 300);
  const code = putBody.match(/<Code>([^<]+)<\/Code>/)?.[1] || "";
  const hint: Record<string, string> = {
    SignatureDoesNotMatch: "o R2_SECRET_ACCESS_KEY não confere com a chave",
    InvalidAccessKeyId: "o R2_ACCESS_KEY_ID não existe (confira se copiou o Access Key ID do token)",
    NoSuchBucket: "o bucket do R2_BUCKET não existe nessa conta",
    AccessDenied: "o token não tem permissão de escrita nesse bucket (use Object Read & Write)",
    Unauthorized: "o R2 não reconhece esse par de chave e segredo (crie um token novo e copie os dois da mesma tela)",
  };
  checks.push({
    step: "Gravar no bucket com as chaves",
    ok: put.ok,
    detail: put.ok
      ? "ok"
      : `R2 respondeu ${put.status} ${code}${hint[code] ? `: ${hint[code]}` : ""}${putBody.match(/<Message>([^<]+)<\/Message>/)?.[1] ? ` (mensagem do R2: "${putBody.match(/<Message>([^<]+)<\/Message>/)![1]}")` : ""}. Chave usada termina em …${(process.env.R2_ACCESS_KEY_ID || "").trim().slice(-4)}.`,
  });
  if (!put.ok) return checks;

  // 2) Ler pelo endereço público.
  const pub = await fetch(r2PublicUrl(key), { cache: "no-store" }).catch(() => null);
  checks.push({
    step: "Abrir pelo endereço público (R2_PUBLIC_URL)",
    ok: Boolean(pub?.ok),
    detail: pub?.ok ? "ok" : pub ? `respondeu ${pub.status}: confira se o Public Development URL está ativado e se o R2_PUBLIC_URL é desse bucket` : "endereço público não responde",
  });

  // 3) CORS do envio direto (o navegador pergunta antes do PUT).
  const signed = await r2PresignPut(key);
  const pre = await fetch(signed, {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" },
  }).catch(() => null);
  const allow = pre?.headers.get("access-control-allow-origin") || "";
  const corsOk = Boolean(pre && pre.status < 300 && (allow === "*" || allow === origin));
  checks.push({
    step: "CORS para envio direto do site",
    ok: corsOk,
    detail: corsOk ? `ok para ${origin}` : `o bucket não libera ${origin} (resposta ${pre?.status ?? "nenhuma"}). Salve a regra de CORS do bucket com esse endereço em AllowedOrigins e PUT em AllowedMethods.`,
  });

  // 4) CORS para abrir/ler arquivos no navegador (leitura de laudos).
  const preGet = await fetch(r2PublicUrl(key), { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" } }).catch(() => null);
  const allowGet = preGet?.headers.get("access-control-allow-origin") || "";
  checks.push({
    step: "CORS para ler arquivos no site",
    ok: allowGet === "*" || allowGet === origin,
    detail: allowGet === "*" || allowGet === origin ? "ok" : "o bucket não libera leitura para o site (inclua GET em AllowedMethods)",
  });

  await r2Delete(key).catch(() => undefined);
  return checks;
}
