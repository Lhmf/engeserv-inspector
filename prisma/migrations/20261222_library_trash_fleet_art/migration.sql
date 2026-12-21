-- ART de frota: vasos adicionais cobertos pelo mesmo documento.
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "linkedEquipmentIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Lixeira da biblioteca.
CREATE TABLE IF NOT EXISTS "client_document_trash" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedById" TEXT NOT NULL,
    "deletedByName" TEXT NOT NULL,
    CONSTRAINT "client_document_trash_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "client_document_trash_deletedAt_idx" ON "client_document_trash"("deletedAt");
