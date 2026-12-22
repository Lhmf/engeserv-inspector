-- Marca quando o servidor tentou ler a data/vencimento do PDF.
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "datesCheckedAt" TIMESTAMP(3);
