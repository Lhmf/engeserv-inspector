import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';

const root = process.cwd();
const workdir = 'C:/Users/luizh/AppData/Local/Temp/opencode/prismadir';
const prismaCli = 'C:/Users/luizh/Documents/Codex/2026-07-19/new-chat/engeserv-inspector/node_modules/prisma/build/index.js';
const schemaPath = 'C:/Users/luizh/Documents/Codex/2026-07-19/new-chat/engeserv-inspector/prisma/schema.prisma';
const tsxCli = 'C:/Users/luizh/Documents/Codex/2026-07-19/new-chat/engeserv-inspector/node_modules/tsx/dist/cli.mjs';

function parseEnvFile(filePath) {
  const values = {};
  if (!fs.existsSync(filePath)) return values;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return '(URL inválida)';
  }
}

function isLocalDatabase(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  } catch {
    return false;
  }
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port });
    const finish = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

async function ensureLocalPostgres(url) {
  if (!isLocalDatabase(url)) return null;
  const parsed = new URL(url);
  const port = Number(parsed.port || 5432);
  if (await isPortOpen(port)) return null;

  const databaseDir = path.join(root, '.tmp', 'pg', `data-${port}`);
  const outputDir = path.join(root, '.tmp', 'pg');
  fs.mkdirSync(outputDir, { recursive: true });
  const postgres = new EmbeddedPostgres({
    databaseDir,
    port,
    user: decodeURIComponent(parsed.username || 'postgres'),
    password: decodeURIComponent(parsed.password || 'postgres'),
    persistent: true,
    onLog: (message) => console.log('[pg-test]', message),
    onError: (error) => console.error('[pg-test-error]', error),
  });
  if (!fs.existsSync(path.join(databaseDir, 'PG_VERSION'))) await postgres.initialise();
  await postgres.start();
  console.log(`PostgreSQL de teste iniciado em 127.0.0.1:${port}.`);
  return postgres;
}

const dotenvTest = parseEnvFile(path.join(root, '.env.test'));
const dotenvTestExample = parseEnvFile(path.join(root, '.env.test.example'));
const testUrl = process.env.TEST_DATABASE_URL || dotenvTest.TEST_DATABASE_URL || dotenvTestExample.TEST_DATABASE_URL;
if (!testUrl) {
  console.error('ERRO: TEST_DATABASE_URL ausente em .env.test ou no ambiente.');
  process.exit(1);
}

const productionLikeUrls = [
  process.env.POSTGRES_URL,
  process.env.DATABASE_URL,
  process.env.PRISMA_DATABASE_URL,
  parseEnvFile(path.join(root, '.env')).POSTGRES_URL,
  parseEnvFile(path.join(root, '.env')).DATABASE_URL,
  parseEnvFile(path.join(root, '.env.production')).POSTGRES_URL,
  parseEnvFile(path.join(root, '.env.production.local')).POSTGRES_URL,
].filter(Boolean);

if (productionLikeUrls.includes(testUrl)) {
  console.error('ERRO: TEST_DATABASE_URL aponta para uma URL já usada como produção/Preview.');
  console.error(`Host informado: ${safeHost(testUrl)}`);
  process.exit(1);
}

process.env.POSTGRES_URL = testUrl;
process.env.DATABASE_URL = testUrl;
process.env.PRISMA_DATABASE_URL = testUrl;

function run(command, args, label, cwd) {
  console.log(`\n[${label}] iniciando...`);
  if (!fs.existsSync(workdir)) fs.mkdirSync(workdir, { recursive: true });
  const result = spawnSync(command, args, {
    stdio: 'inherit',
    env: process.env,
    cwd: cwd || workdir,
    shell: true,
  });
  if (result.status !== 0) {
    console.error(`[${label}] falhou com codigo ${result.status}.`);
    process.exit(result.status ?? 1);
  }
}

const action = process.argv[2] || 'push';
const postgres = await ensureLocalPostgres(testUrl);
try {
  if (action === 'push') {
    run('node', [prismaCli, 'db', 'push', '--schema', schemaPath], 'prisma db push');
  } else if (action === 'seed') {
    run('node', [tsxCli, 'prisma/seed.ts'], 'db:seed', root);
  } else if (action === 'reset') {
    run('node', [prismaCli, 'db', 'push', '--schema', schemaPath, '--force-reset'], 'prisma db push --force-reset');
  } else {
    console.error(`Acao desconhecida: ${action}. Use push, seed ou reset.`);
    process.exitCode = 1;
  }
} finally {
  if (postgres) await postgres.stop().catch(() => {});
}
