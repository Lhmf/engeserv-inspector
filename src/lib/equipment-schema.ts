import { z } from "zod";
import { sanitizeDeviceFields } from "@/modules/report/templates/nr13/report-fields-2027";

/**
 * Ficha do vaso (dados que não mudam a cada inspeção). Um só esquema para
 * cadastrar e editar: todo campo técnico aceita vazio (null).
 */
export const EQUIPMENT_TYPES = [
  "CALDEIRA",
  "VASO_DE_PRESSAO",
  "SILO",
  "TANQUE",
  "TUBULACAO",
  "COMPRESSOR",
  "TROCADOR_DE_CALOR",
  "REATOR",
  "OUTRO",
] as const;

const text = z.string().trim().max(200).optional().nullable().transform((v) => (v ? v : null));
const num = z.number().finite().optional().nullable();
const positive = z.number().finite().positive("Informe um valor maior que zero.").optional().nullable();

export const equipmentDataSchema = z.object({
  description: text,
  manufacturer: text,
  manufactureYear: z.number().int().min(1900).max(2100).optional().nullable(),
  serialNumber: text,
  designCode: text,
  artNumber: text,
  installationLocation: text,
  // projeto
  designPressureBar: positive,
  designTempC: num,
  operatingPressureBar: num,
  operatingTempC: num,
  mawpBar: positive,
  hydroTestPressureBar: positive,
  lastHydroTestDate: z
    .string()
    .optional()
    .nullable()
    .transform((v, ctx) => {
      if (!v) return null;
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Data do último teste hidrostático inválida." });
        return z.NEVER;
      }
      return d;
    }),
  jointEfficiency: z.number().min(0).max(1, "Eficiência de solda entre 0 e 1 (ex.: 0,7).").optional().nullable(),
  corrosionAllowanceMm: num,
  // dimensões
  orientation: text,
  insideDiameterMm: positive,
  lengthMm: positive,
  totalLengthMm: positive,
  volumeLiters: positive,
  headType: text,
  jointType: text,
  // materiais e espessuras
  bodyMaterial: text,
  headMaterial: text,
  originalThicknessMm: positive,
  headNominalThicknessMm: positive,
  minThicknessMm: positive,
  // operação e classificação
  fluidType: text,
  fluidClass: text,
  riskGroup: z.number().int().min(1).max(5).optional().nullable(),
  nr13Category: text,
  // válvula de segurança, manômetro e calibração
  deviceData: z
    .record(z.unknown())
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : sanitizeDeviceFields(v ?? {}))),
});

export const createEquipmentSchema = equipmentDataSchema.extend({
  clientId: z.string().cuid("Cliente inválido."),
  tag: z.string().trim().min(1, "TAG é obrigatória.").max(50),
  type: z.enum(EQUIPMENT_TYPES),
});

export const updateEquipmentSchema = equipmentDataSchema.partial().extend({
  tag: z.string().trim().min(1, "TAG é obrigatória.").max(50).optional(),
  type: z.enum(EQUIPMENT_TYPES).optional(),
  active: z.boolean().optional(),
});
