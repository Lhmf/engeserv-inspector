-- Biblioteca: vencimento do laudo (Validades) e visibilidade no portal do cliente.
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "validUntil" TIMESTAMP(3);
ALTER TABLE "client_documents" ADD COLUMN IF NOT EXISTS "visibleToClient" BOOLEAN NOT NULL DEFAULT false;
