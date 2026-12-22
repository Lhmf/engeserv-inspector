-- A leitura de PDF falhava na Vercel ("DOMMatrix is not defined") e marcou os documentos como lidos.
-- Reanalisar os documentos de vaso (e os "Outro" ainda sem data) com a leitura corrigida.
UPDATE "client_documents" SET "datesCheckedAt" = NULL
WHERE ("mimeType" = 'application/pdf' OR lower("originalName") LIKE '%.pdf')
  AND ("type" IN ('LAUDO', 'ART', 'PRONTUARIO') OR ("type" = 'OUTRO' AND "validUntil" IS NULL));
