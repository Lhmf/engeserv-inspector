-- Nome fantasia do cliente (lista de validades por cliente)
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "tradeName" TEXT;
