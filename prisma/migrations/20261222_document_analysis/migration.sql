-- Análise do conteúdo do PDF para ligar laudos/ARTs/prontuários ao vaso certo.
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "analysis" JSONB;
-- Reanalisar uma vez os documentos de vaso em PDF com o novo analisador.
UPDATE "client_documents" SET "datesCheckedAt" = NULL
WHERE "type" IN ('LAUDO', 'ART', 'PRONTUARIO')
  AND ("mimeType" = 'application/pdf' OR lower("originalName") LIKE '%.pdf');
