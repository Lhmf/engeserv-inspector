-- Localização do cliente no mapa do dashboard.
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION;
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;
