-- Biblioteca de documentos do cliente: novos tipos e metadados.
ALTER TYPE "ClientDocumentType" ADD VALUE IF NOT EXISTS 'CERTIFICADO';
ALTER TYPE "ClientDocumentType" ADD VALUE IF NOT EXISTS 'PRONTUARIO';
ALTER TYPE "ClientDocumentType" ADD VALUE IF NOT EXISTS 'PROJETO';
ALTER TYPE "ClientDocumentType" ADD VALUE IF NOT EXISTS 'FOTO';
ALTER TYPE "ClientDocumentType" ADD VALUE IF NOT EXISTS 'CONTRATO';

ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "equipmentId" TEXT;
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "folder" TEXT;
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "documentDate" TIMESTAMP(3);
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "notes" TEXT;

CREATE INDEX IF NOT EXISTS "client_documents_equipmentId_idx" ON "client_documents"("equipmentId");

DO $$ BEGIN
  ALTER TABLE "client_documents" ADD CONSTRAINT "client_documents_equipmentId_fkey"
    FOREIGN KEY ("equipmentId") REFERENCES "equipments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
