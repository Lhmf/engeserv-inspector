-- Novo fluxo de inspeção: fotos obrigatórias, documentos e dados de campo.
-- O tipo PhotoCategory foi criado por "db push" (sem migração própria),
-- por isso cada valor só é adicionado se o tipo existir.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PhotoCategory') THEN
    ALTER TYPE "PhotoCategory" ADD VALUE IF NOT EXISTS 'VASO_LOCAL';
    ALTER TYPE "PhotoCategory" ADD VALUE IF NOT EXISTS 'MENOR_ESP_CASCO';
    ALTER TYPE "PhotoCategory" ADD VALUE IF NOT EXISTS 'MENOR_ESP_TAMPO';
    ALTER TYPE "PhotoCategory" ADD VALUE IF NOT EXISTS 'DOCUMENTO';
  END IF;
END
$$;

ALTER TABLE "inspections" ADD COLUMN IF NOT EXISTS "fieldData" JSONB;
ALTER TABLE "equipments" ADD COLUMN IF NOT EXISTS "lastHydroTestDate" TIMESTAMP(3);
