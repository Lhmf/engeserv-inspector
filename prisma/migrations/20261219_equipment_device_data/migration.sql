-- Válvula de segurança, manômetro e calibração passam a ficar na ficha do vaso.
ALTER TABLE "equipments" ADD COLUMN IF NOT EXISTS "deviceData" JSONB;
