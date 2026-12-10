# Instruções de Deploy Vercel - EngeServ Inspector

## Status Atual
- ✅ Projeto conectado ao Vercel 
- ✅ Build command configurado: `prisma generate && npm run build`
- ✅ vercel.json configurado com DATABASE_URL -> @POSTGRES_URL
- ⏳ Banco de dados PostgreSQL NÃO provisionado
- ⏳ Variáveis de ambiente não configuradas

## Problemas a Resolver

### 1. Provisionar Banco de Dados PostgreSQL

**Opção A - Vercel Postgres (Recomendado)**
Acesse o dashboard do Vercel:
1. Vá para: https://vercel.com/dashboard
2. Selecione o projeto: `engeserv-inspector-main`
3. Clique em "Storage" -> "Create Database"
4. Selecione "PostgreSQL"
5. Escolha plano gratuito "Hobby"
6. Região: `US East (New York)`
7. Copie a string de conexão gerada

**Opção B - Neon.tech (Alternativa)**
1. Acesse: https://dashboard.neon.tech/
2. Crie conta/login
3. Crie projeto "engeserv-inspector"
4. Crie branch "main"
5. Clique em "Connect" -> "Connection Details"
6. Copie a Connection String

### 2. Adicionar Variáveis de Ambiente

Após provisionar o banco, adicione as variáveis:

```bash
# Adicionar POSTGRES_URL (URL do PostgreSQL) - este é o segredo que o Vercel usa
vercel env add POSTGRES_URL "<connection_string>" --environment production

# Adicionar AUTH_SECRET (chave aleatória de 32+ caracteres)
vercel env add AUTH_SECRET "<sua_chave_secreta_aleatoria_aqui>" --environment production

# Adicionar NEXTAUTH_URL
vercel env add NEXTAUTH_URL "https://engeserv-inspector-main.vercel.app" --environment production

# Adicionar NEXT_PUBLIC_BASE_URL
vercel env add NEXT_PUBLIC_BASE_URL "https://engeserv-inspector-main.vercel.app" --environment production

# Adicionar MANAGEMENT_CODE
vercel env add MANAGEMENT_CODE "LHMF1218ENGSERV2026" --environment production

# Adicionar STORAGE_PROVIDER
vercel env add STORAGE_PROVIDER "vercel-blob" --environment production
```

**Exemplo de AUTH_SECRET:**
```bash
# Gerar chave aleatória
openssl rand -base64 32
```

### 3. Executar Seed (Criar Admin)

Após o deploy, execute o seed para criar o admin:

```bash
# Via dashboard Vercel -> Functions -> /api/seed
# Ou via CLI:
vercel invoke engeserv-inspector-main --method POST /api/seed
```

### 4. Realizar Deploy

```bash
vercel --prod --yes
```

## Variáveis Necessárias

| Variável | Valor | Obrigatório |
|----------|-------|-------------|
| POSTGRES_URL | `postgresql://...` | Sim |
| AUTH_SECRET | Chave aleatória (32+ chars) | Sim |
| NEXTAUTH_URL | `https://engeserv-inspector-main.vercel.app` | Sim |
| NEXT_PUBLIC_BASE_URL | `https://engeserv-inspector-main.vercel.app` | Sim |
| MANAGEMENT_CODE | `LHMF1218ENGSERV2026` | Sim |
| STORAGE_PROVIDER | `vercel-blob` | Sim |
| BLOB_READ_WRITE_TOKEN | (gerado pelo Vercel Blob) | Sim |

## Script PowerShell para Automação

Execute este script no PowerShell:

```powershell
# 1. Gerar AUTH_SECRET aleatório
$AUTH_SECRET = [System.Convert]::ToBase64String((New-Object byte[] -ArgumentList 32 | ForEach-Object { Get-Random -Maximum 256 }))

# 2. Defina a connection string do seu banco (Neon ou Vercel Postgres)
$CONN_STRING = "postgresql://..." # SUBSTITUA PELA SUA URL REAL

# 3. Adicionar todas as variáveis
vercel env add POSTGRES_URL $CONN_STRING --environment production
vercel env add AUTH_SECRET $AUTH_SECRET --environment production
vercel env add NEXTAUTH_URL "https://engeserv-inspector-main.vercel.app" --environment production
vercel env add NEXT_PUBLIC_BASE_URL "https://engeserv-inspector-main.vercel.app" --environment production
vercel env add MANAGEMENT_CODE "LHMF1218ENGSERV2026" --environment production
vercel env add STORAGE_PROVIDER "vercel-blob" --environment production

# 4. Deploy
vercel --prod --yes
```

## Verificação Pós-Deploy

Após deploy bem-sucedido:
1. Acesse: https://engeserv-inspector-main.vercel.app
2. Clique em "Criar primeira conta" ou use o código: `LHMF1218ENGSERV2026`
3. Configure o primeiro Admin Master
4. Comece a usar o sistema

## Troubleshooting

**Erro: "DATABASE_URL references Secret POSTGRES_URL"**
- O segredo POSTGRES_URL deve existir no Vercel com a connection string
- Verifique: `vercel env ls`

**Erro: "P1001 Can't reach database server"**
- O banco não está provisionado ou URL incorreta
- Provisione o banco no Vercel Storage ou Neon

**Erro: "AUTH_SECRET not configured"**
- Adicione AUTH_SECRET com `vercel env add AUTH_SECRET`

**Build falha no Prisma**
- Certifique-se que POSTGRES_URL aponta para um PostgreSQL válido
- Execute `prisma generate` localmente primeiro para testar