"use client";

/**
 * Etapas do fluxo de inspeção (v2).
 *
 * Regra do fluxo: o que é do vaso fica na ficha do equipamento; a inspeção
 * coleta só o que muda a cada visita (exames, estanqueidade, fotos, medições,
 * condições e documentos). Válvula de segurança e manômetro ficam na ficha
 * do vaso (Equipment.deviceData). Os dados de campo usam as mesmas chaves
 * dos campos complementares do laudo (report-fields-2027), então seguem
 * direto para o laudo gerado.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isPdf, pdfToImages } from "@/lib/pdf-to-images";
import { compressImage } from "@/components/CameraCapture";
import { LEAK_TEST_GROUP, sanitizeDeviceFields } from "@/modules/report/templates/nr13/report-fields-2027";
import { ReportFieldGroupEditor, reportFieldInputClass } from "@/components/report/ReportFieldGroupEditor";
import { pointNumber, missingRequiredFieldMeasurementPoints } from "@/modules/report/measurements/field-requirements";

export type FieldData = Record<string, string>;

// ----------------------------------------------------------------
// Fotos e documentos
// ----------------------------------------------------------------

export interface PhotoSlot {
  category: string;
  label: string;
  hint?: string;
}

/** Fotos que todo laudo precisa (mesma ordem das páginas 7 a 10 do laudo). */
export const REQUIRED_PHOTOS: PhotoSlot[] = [
  { category: "VISTA_GERAL", label: "Vaso", hint: "O vaso inteiro, de frente" },
  { category: "VASO_LOCAL", label: "Vaso no local", hint: "Onde o vaso está instalado (até 2 fotos)" },
  { category: "PLACA", label: "Placa de identificação", hint: "De frente e legível" },
  { category: "VALVULA", label: "Válvula de segurança", hint: "Até 2 fotos vão para o laudo" },
  { category: "MANOMETRO", label: "Manômetro", hint: "Até 2 fotos vão para o laudo" },
  { category: "ULTRASSOM", label: "Medição por ultrassom", hint: "Pode ser um esquema dos pontos" },
  { category: "MENOR_ESP_CASCO", label: "Menor espessura do casco", hint: "Aparelho mostrando a leitura" },
  { category: "MENOR_ESP_TAMPO", label: "Menor espessura dos tampos", hint: "Aparelho mostrando a leitura" },
];

/** Fotos extras, só quando houver o que registrar. */
export const EXTRA_PHOTOS: PhotoSlot[] = [
  { category: "CORROSAO", label: "Corrosão" },
  { category: "SOLDA", label: "Solda" },
  { category: "TRINCA", label: "Trinca" },
  { category: "REPARO", label: "Reparo" },
];

export const PHOTO_LABELS: Record<string, string> = Object.fromEntries(
  [...REQUIRED_PHOTOS, ...EXTRA_PHOTOS].map((p) => [p.category, p.label])
);

/**
 * Documentos anexados ao laudo. O nome ("Anexo II - ...") decide em qual
 * anexo do laudo a imagem entra.
 */
export const DOCUMENT_TYPES = [
  { key: "ultrassom", label: "Certificado do aparelho de ultrassom", annex: "Anexo II", caption: "Anexo II - Certificado de calibração do aparelho de ultrassom" },
  { key: "manometro", label: "Certificado do manômetro padrão (digital)", annex: "Anexo III", caption: "Anexo III - Certificado do manômetro padrão" },
  { key: "bomba", label: "Laudo da bomba de teste", annex: "Anexo IV", caption: "Anexo IV - Laudo da bomba de teste" },
  { key: "cert_manometro", label: "Certificado de calibração do manômetro do vaso", annex: "Anexo V", caption: "Anexo V - Certificado de calibração do manômetro" },
  { key: "cert_psv", label: "Certificado de calibração da válvula de segurança (PSV)", annex: "Anexo VI", caption: "Anexo VI - Certificado de calibração da PSV" },
  { key: "art", label: "ART", annex: "Anexo VII", caption: "Anexo VII - ART" },
  { key: "outro", label: "Outro documento", annex: "", caption: "Documento" },
] as const;

// ----------------------------------------------------------------
// Etapa 1: Início
// ----------------------------------------------------------------

const INSPECTION_TYPES = [
  { value: "PERIODICA", label: "Periódica", hint: "Inspeção de rotina no prazo" },
  { value: "EXTRAORDINARIA", label: "Extraordinária", hint: "Após dano, reparo, parada longa..." },
  { value: "INICIAL", label: "Inicial", hint: "Vaso novo, antes de operar" },
];

const EXAMS = [
  { key: "exame_visual_externo", label: "Exame visual externo", defaultValue: "SIM" },
  { key: "exame_interno", label: "Exame interno", defaultValue: "SIM" },
  { key: "medicao_ultrassom", label: "Medição de espessura por ultrassom", defaultValue: "SIM" },
  { key: "teste_hidrostatico", label: "Teste hidrostático", defaultValue: "NÃO" },
];

/** Texto do tipo de inspeção executada (laudo, item 4) a partir dos exames. */
export function inspectionScopeText(fieldData: FieldData): string {
  const yes = (key: string, def: string) => (fieldData[key] || def) === "SIM";
  const external = yes("exame_visual_externo", "SIM");
  const internal = yes("exame_interno", "SIM");
  if (external && internal) return "INSPEÇÃO EXTERNA E INTERNA";
  if (internal) return "INSPEÇÃO INTERNA";
  return "INSPEÇÃO EXTERNA";
}

const VESSEL_FIELDS: Array<{ key: string; label: string; unit?: string; required?: boolean }> = [
  { key: "manufacturer", label: "Fabricante", required: true },
  { key: "manufactureYear", label: "Ano de fabricação", required: true },
  { key: "serialNumber", label: "Nº de série", required: true },
  { key: "designCode", label: "Código de projeto", required: true },
  { key: "mawpBar", label: "PMTA", unit: "bar", required: true },
  { key: "operatingPressureBar", label: "Pressão de operação", unit: "bar", required: true },
  { key: "designPressureBar", label: "Pressão de projeto", unit: "bar", required: true },
  { key: "hydroTestPressureBar", label: "PTH", unit: "bar", required: true },
  { key: "volumeLiters", label: "Volume", unit: "L", required: true },
  { key: "fluidType", label: "Fluido", required: true },
  { key: "operatingTempC", label: "Temp. de operação", unit: "°C" },
  { key: "originalThicknessMm", label: "Esp. nominal casco", unit: "mm", required: true },
  { key: "headNominalThicknessMm", label: "Esp. nominal tampos", unit: "mm", required: true },
  { key: "minThicknessMm", label: "Esp. mínima admissível", unit: "mm", required: true },
  { key: "nr13Category", label: "Categoria NR-13", required: true },
];

function vesselValue(equipment: any, key: string) {
  const v = equipment?.[key];
  return v === null || v === undefined || v === "" ? null : String(v);
}

export function missingVesselFields(equipment: any): string[] {
  return VESSEL_FIELDS.filter((f) => f.required && !vesselValue(equipment, f.key)).map((f) => f.label);
}

function DevicesSummary({ equipment }: { equipment: any }) {
  const d = sanitizeDeviceFields(equipment?.deviceData);
  const items = [
    { label: "Válvula – pressão de calibração", value: d.pressao_psv && `${d.pressao_psv} kgf/cm²` },
    { label: "Válvula – certificado", value: d.numero_certificado_psv },
    { label: "Manômetro – escala", value: d.escala_manometro },
    { label: "Manômetro – certificado", value: d.numero_certificado_manometro },
  ];
  const missing = !d.pressao_psv || !d.escala_manometro;
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase text-slate-500">Válvula de segurança e manômetro</p>
          <p className="text-sm text-slate-500">Vêm da ficha do vaso (placa e certificados).</p>
        </div>
        {equipment?.id && (
          <Link
            href={`/equipamentos/${equipment.id}/editar`}
            className="inline-flex min-h-11 items-center rounded-lg border border-navy/30 px-4 py-2 text-sm font-medium text-navy hover:bg-navy/5"
          >
            {missing ? "Cadastrar na ficha" : "Atualizar na ficha"}
          </Link>
        )}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        {items.map((i) => (
          <div key={i.label}>
            <dt className="text-xs text-slate-500">{i.label}</dt>
            <dd className={cn("font-medium", i.value ? "text-slate-800" : "text-amber-600")}>{i.value || "não informado"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function StepStart({
  inspection,
  type,
  setType,
  fieldData,
  setField,
}: {
  inspection: any;
  type: string;
  setType: (t: string) => void;
  fieldData: FieldData;
  setField: (key: string, value: string) => void;
}) {
  const equipment = inspection?.equipment || {};
  const missing = missingVesselFields(equipment);
  const thValue = fieldData.teste_hidrostatico || "NÃO";

  return (
    <div className="space-y-6">
      {/* Vaso */}
      <section className="rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase text-slate-500">Vaso inspecionado</p>
            <h3 className="text-lg font-semibold text-slate-800">
              {equipment.tag || "—"}
              {equipment.description ? <span className="font-normal text-slate-500"> · {equipment.description}</span> : null}
            </h3>
            <p className="text-sm text-slate-500">{equipment.client?.companyName}</p>
          </div>
          {equipment.id && (
            <Link
              href={`/equipamentos/${equipment.id}/editar`}
              className={cn(
                "inline-flex min-h-11 items-center rounded-lg px-4 py-2 text-sm font-medium",
                missing.length ? "bg-amber-500 text-white hover:bg-amber-600" : "border border-navy/30 text-navy hover:bg-navy/5"
              )}
            >
              {missing.length ? "Completar ficha do vaso" : "Editar ficha do vaso"}
            </Link>
          )}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
          {VESSEL_FIELDS.map((f) => {
            const v = vesselValue(equipment, f.key);
            return (
              <div key={f.key}>
                <dt className="text-xs text-slate-500">{f.label}</dt>
                <dd className={cn("font-medium", v ? "text-slate-800" : "text-amber-600")}>
                  {v ? `${v}${f.unit ? ` ${f.unit}` : ""}` : "não informado"}
                </dd>
              </div>
            );
          })}
        </dl>

        {missing.length > 0 ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <span>
              Faltam dados na ficha do vaso: <strong>{missing.join(", ")}</strong>. Confira com a placa e complete a
              ficha; esses dados não mudam a cada inspeção e são exigidos para gerar o laudo.
            </span>
          </div>
        ) : (
          <p className="mt-4 flex items-center gap-2 text-sm text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Ficha do vaso completa. Confira se os dados batem com a placa.
          </p>
        )}
      </section>

      {/* Válvula e manômetro (ficha do vaso) */}
      <DevicesSummary equipment={equipment} />

      {/* Tipo */}
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Tipo de inspeção</h3>
        <div className="grid gap-2 sm:grid-cols-3">
          {INSPECTION_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => setType(t.value)}
              className={cn(
                "min-h-16 rounded-xl border-2 p-3 text-left transition-colors",
                type === t.value ? "border-navy bg-navy/5" : "border-slate-200 hover:border-slate-300"
              )}
            >
              <span className="block font-semibold text-slate-800">{t.label}</span>
              <span className="block text-xs text-slate-500">{t.hint}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Exames */}
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-800">Exames que serão feitos</h3>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {EXAMS.map((exam) => {
            const value = fieldData[exam.key] || exam.defaultValue;
            return (
              <div key={exam.key} className="flex items-center justify-between gap-3 p-3">
                <span className="text-sm text-slate-700">{exam.label}</span>
                <div className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label={exam.label}>
                  {["SIM", "NÃO"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={value === opt}
                      onClick={() => setField(exam.key, opt)}
                      className={cn(
                        "min-h-11 min-w-16 px-4 text-sm font-medium",
                        value === opt
                          ? opt === "SIM" ? "bg-navy text-white" : "bg-slate-600 text-white"
                          : "bg-white text-slate-600 hover:bg-slate-50"
                      )}
                    >
                      {opt === "SIM" ? "Sim" : "Não"}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-3">
          <ReportFieldGroupEditor group={LEAK_TEST_GROUP} values={fieldData} onChange={setField} />
        </div>
        {thValue === "SIM" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="data_hidrostatico" className="mb-1 block text-xs font-medium text-slate-600">Data do teste hidrostático</label>
              <input
                id="data_hidrostatico"
                className={reportFieldInputClass}
                placeholder="dd/mm/aaaa"
                value={fieldData.data_hidrostatico || ""}
                onChange={(e) => setField("data_hidrostatico", e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="proxima_hidrostatico" className="mb-1 block text-xs font-medium text-slate-600">Próximo teste hidrostático</label>
              <input
                id="proxima_hidrostatico"
                className={reportFieldInputClass}
                placeholder="dd/mm/aaaa"
                value={fieldData.proxima_hidrostatico || ""}
                onChange={(e) => setField("proxima_hidrostatico", e.target.value)}
              />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

// ----------------------------------------------------------------
// Etapa 3: Medições (mapa do laudo, 18 pontos)
// ----------------------------------------------------------------

const REGIONS = [
  { id: "sup", title: "Tampo superior / direito", points: [11, 12, 13, 14] },
  { id: "casco", title: "Casco", points: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
  { id: "inf", title: "Tampo inferior / esquerdo", points: [15, 16, 17, 18] },
];

const label = (n: number) => `PM-${String(n).padStart(2, "0")}`;

function parseMm(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function StepMeasurementMap({
  measurements,
  setMeasurements,
  minThickness,
}: {
  measurements: any[];
  setMeasurements: (m: any[]) => void;
  minThickness?: number | null;
}) {
  // Texto digitado por ponto (aceita vírgula). Pontos de fora do mapa ficam guardados.
  const initial = useMemo(() => {
    const byNumber: Record<number, string> = {};
    const others: any[] = [];
    for (const m of measurements) {
      const n = pointNumber(m.point);
      if (n !== null && byNumber[n] === undefined) {
        byNumber[n] = m.thicknessMm === null || m.thicknessMm === undefined ? "" : String(m.thicknessMm).replace(".", ",");
      } else if (m.point) {
        others.push(m);
      }
    }
    return { byNumber, others };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [values, setValues] = useState<Record<number, string>>(initial.byNumber);
  const others = initial.others;

  useEffect(() => {
    const rows = Object.entries(values)
      .map(([n, v]) => ({ point: label(Number(n)), thicknessMm: parseMm(v), angleDeg: null, notes: "" }))
      .filter((r) => r.thicknessMm !== null);
    setMeasurements([...rows, ...others]);
  }, [values, others, setMeasurements]);

  const missing = missingRequiredFieldMeasurementPoints(
    Object.entries(values).filter(([, v]) => parseMm(v) !== null).map(([n]) => label(Number(n)))
  );

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-lg font-semibold text-slate-800">Medição de espessura por ultrassom</h3>
        <p className="text-sm text-slate-500">
          Digite a espessura (mm) de cada ponto. A numeração é a mesma do mapa do laudo. Mínimo: 5 pontos no casco e 4
          nos tampos.
          {minThickness ? ` Espessura mínima do vaso: ${String(minThickness).replace(".", ",")} mm.` : ""}
        </p>
      </div>

      {REGIONS.map((region) => {
        const nums = region.points.map((n) => parseMm(values[n])).filter((n): n is number => n !== null);
        const regionMin = nums.length ? Math.min(...nums) : null;
        return (
          <section key={region.id} className="rounded-xl border border-slate-200 p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h4 className="font-semibold text-slate-800">{region.title}</h4>
              <span className="text-sm text-slate-500">
                {nums.length}/{region.points.length} medidos
                {regionMin !== null && (
                  <> · menor: <strong className="text-slate-800">{regionMin.toFixed(2).replace(".", ",")} mm</strong></>
                )}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {region.points.map((n) => {
                const v = parseMm(values[n]);
                const danger = v !== null && minThickness ? v <= minThickness : false;
                const warn = v !== null && minThickness ? v <= minThickness * 1.2 : false;
                const isMin = v !== null && regionMin !== null && v === regionMin;
                return (
                  <label key={n} className="block">
                    <span className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600">
                      P{n}
                      {isMin && <span className="rounded bg-navy/10 px-1 text-[10px] text-navy">menor</span>}
                    </span>
                    <input
                      inputMode="decimal"
                      value={values[n] ?? ""}
                      onChange={(e) => setValues((prev) => ({ ...prev, [n]: e.target.value.replace(/[^\d.,]/g, "") }))}
                      placeholder="mm"
                      aria-label={`Ponto ${n} (${region.title}) em mm`}
                      className={cn(
                        reportFieldInputClass,
                        "text-center text-base",
                        danger ? "border-rose-400 bg-rose-50" : warn ? "border-amber-400 bg-amber-50" : ""
                      )}
                    />
                  </label>
                );
              })}
            </div>
          </section>
        );
      })}

      {others.length > 0 && (
        <p className="text-xs text-slate-500">
          {others.length} medição(ões) antiga(s) com outra numeração foram mantidas.
        </p>
      )}

      {missing.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <span>{missing.join(" · ")}</span>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" /> Medições mínimas completas.
        </p>
      )}
    </div>
  );
}

// ----------------------------------------------------------------
// Etapa 5: Documentos e revisão
// ----------------------------------------------------------------

export function DocumentsPanel({
  inspectionId,
  photos,
  setPhotos,
  onDelete,
}: {
  inspectionId: string;
  photos: any[];
  setPhotos: (p: any[]) => void;
  onDelete: (photoId: string) => Promise<void>;
}) {
  const [docType, setDocType] = useState<string>(DOCUMENT_TYPES[0].key);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const documents = photos.filter((p) => p.category === "DOCUMENTO");

  async function upload(files: File[]) {
    const type = DOCUMENT_TYPES.find((d) => d.key === docType) || DOCUMENT_TYPES[0];
    setUploading(true);
    setError(null);
    const added: any[] = [];
    try {
      // PDF: cada página vira uma imagem (é assim que entra no anexo do laudo).
      const pages: File[] = [];
      for (const file of files) {
        if (isPdf(file)) {
          const images = await pdfToImages(file, (n, total) => setProgress(`Convertendo ${file.name}: página ${n} de ${total}...`));
          pages.push(...images);
        } else {
          pages.push(file);
        }
      }
      // Uma página por envio, para não estourar o limite de tamanho do servidor.
      for (let i = 0; i < pages.length; i += 1) {
        setProgress(pages.length > 1 ? `Enviando página ${i + 1} de ${pages.length}...` : "Enviando...");
        let file: File = pages[i];
        if (file.size > 3.5 * 1024 * 1024 && file.type.startsWith("image/")) {
          const blob = await compressImage(file, 0.85, 1800);
          file = new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
        }
        const form = new FormData();
        form.append("files", file);
        form.append("category", "DOCUMENTO");
        form.append("caption", pages.length > 1 ? `${type.caption} (pág. ${i + 1})` : type.caption);
        form.append("order", String(1000 + documents.length + added.length));
        const res = await fetch(`/api/inspections/${inspectionId}/photos`, { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Falha ao enviar o documento.");
        added.push(...(data.photos || []));
      }
    } catch (e: any) {
      setError(e?.message || "Falha ao enviar o documento.");
    } finally {
      if (added.length) setPhotos([...photos, ...added]);
      setUploading(false);
      setProgress(null);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <h3 className="font-semibold text-slate-800">Documentos do laudo</h3>
      <p className="mb-3 text-sm text-slate-500">
        Certificados e ART entram como anexos do laudo. Pode enviar o PDF do certificado (cada página vira uma folha do anexo) ou fotos das páginas. O certificado da PSV e o do manômetro do vaso entram no lugar das folhas preenchidas automaticamente.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <select
          value={docType}
          onChange={(e) => setDocType(e.target.value)}
          className={cn(reportFieldInputClass, "sm:max-w-sm")}
          aria-label="Tipo de documento"
        >
          {DOCUMENT_TYPES.map((d) => (
            <option key={d.key} value={d.key}>{d.label}{d.annex ? ` (${d.annex})` : ""}</option>
          ))}
        </select>
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length) upload(files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-50"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Enviar documento
        </button>
      </div>
      {progress && <p className="mt-2 text-sm text-slate-500">{progress}</p>}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}

      {documents.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 p-2">
              {/\.blob\.vercel-storage\.com\//.test(d.url) ? (
                <span className="flex h-12 w-12 items-center justify-center rounded border-2 border-dashed border-rose-300 bg-rose-50 text-center text-[9px] font-semibold leading-tight text-rose-700" title="Ficou no armazenamento antigo e não abre mais. Apague e envie de novo.">Perdido</span>
              ) : (
                <img src={d.url} alt={d.caption || "Documento"} className="h-12 w-12 rounded border border-slate-200 object-cover" />
              )}
              <span className="flex-1 text-sm text-slate-700">
                <FileText className="mr-1 inline h-4 w-4 text-slate-400" />
                {d.caption || "Documento"}
              </span>
              <button
                type="button"
                onClick={() => onDelete(d.id)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50"
                aria-label="Remover documento"
                title="Remover documento"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export interface Pending {
  level: "erro" | "aviso";
  text: string;
  step: number;
}

/** O que falta para enviar a inspeção (erro bloqueia o envio; aviso não). */
export function inspectionPendencies({
  inspection,
  photos,
  measurements,
  fieldData,
}: {
  inspection: any;
  photos: any[];
  measurements: any[];
  fieldData: FieldData;
}): Pending[] {
  const out: Pending[] = [];
  const missingVessel = missingVesselFields(inspection?.equipment);
  if (missingVessel.length) out.push({ level: "aviso", step: 1, text: `Ficha do vaso incompleta: ${missingVessel.join(", ")}` });

  for (const slot of REQUIRED_PHOTOS) {
    if (!photos.some((p) => p.category === slot.category)) {
      out.push({ level: "aviso", step: 2, text: `Foto faltando: ${slot.label}` });
    }
  }

  const measured = measurements
    .filter((m) => m.point && Number.isFinite(Number(m.thicknessMm)) && Number(m.thicknessMm) > 0)
    .map((m) => String(m.point));
  for (const text of missingRequiredFieldMeasurementPoints(measured)) {
    out.push({ level: "erro", step: 3, text: `Medições: ${text}` });
  }

  const devices = { ...fieldData, ...sanitizeDeviceFields(inspection?.equipment?.deviceData) };
  if (!devices.pressao_psv) out.push({ level: "aviso", step: 1, text: "Válvula de segurança sem pressão de calibração na ficha do vaso" });
  if (!devices.escala_manometro) out.push({ level: "aviso", step: 1, text: "Manômetro sem escala na ficha do vaso" });
  if (!fieldData.pressao_teste) out.push({ level: "aviso", step: 1, text: "Pressão do teste de estanqueidade não informada" });

  if (!photos.some((p) => p.category === "DOCUMENTO" && /anexo vii/i.test(p.caption || ""))) {
    out.push({ level: "aviso", step: 5, text: "ART não anexada" });
  }
  return out;
}
