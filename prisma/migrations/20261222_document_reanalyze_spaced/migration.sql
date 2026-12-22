-- Leitura de PDFs com texto quebrado ("0 1 / 1 2 / 2 0 2 7"): reanalisar uma vez os documentos de vaso.
UPDATE "client_documents" SET "datesCheckedAt" = NULL
WHERE "type" IN ('LAUDO', 'ART', 'PRONTUARIO')
  AND ("mimeType" = 'application/pdf' OR lower("originalName") LIKE '%.pdf');
