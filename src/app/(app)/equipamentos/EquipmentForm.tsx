"use client";

/**
 * Ficha do vaso: tudo o que é do equipamento e não muda a cada inspeção.
 * O mesmo formulário cadastra (mode="create") e edita (mode="edit").
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, ChevronUp, Gauge, Loader2, Save } from "lucide-react";
import { ReportFieldGroupEditor } from "@/components/report/ReportFieldGroupEditor";
import { EQUIPMENT_DEVICE_GROUPS, sanitizeDeviceFields } from "@/modules/report/templates/nr13/report-fields-2027";
import { cn } from "@/lib/utils";
import { LaudoReader, type LaudoSource } from "@/components/equipment/LaudoReader";

type Kind = "text" | "int" | "decimal" | "date" | "select" | "textarea";

interface FieldDef {
  key: string;
  label: string;
  kind: Kind;
  unit?: string;
  placeholder?: string;
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  /** Exigido para gerar o laudo (mostra o aviso "necessário para o laudo"). */
  forReport?: boolean;
  wide?: boolean;
}

interface Block {
  title: string;
  description?: string;
  fields: FieldDef[];
}

const TYPE_OPTIONS = [
  ["VASO_DE_PRESSAO", "Vaso de pressão"],
  ["CALDEIRA", "Caldeira"],
  ["TROCADOR_DE_CALOR", "Trocador de calor"],
  ["REATOR", "Reator"],
  ["TANQUE", "Tanque"],
  ["SILO", "Silo"],
  ["TUBULACAO", "Tubulação"],
  ["COMPRESSOR", "Compressor"],
  ["OUTRO", "Outro"],
].map(([value, label]) => ({ value, label }));

const opts = (...values: string[]) => values.map((v) => ({ value: v, label: v }));

const BLOCKS: Block[] = [
  {
    title: "Identificação",
    fields: [
      { key: "tag", label: "TAG", kind: "text", required: true, placeholder: "Ex.: VP-01" },
      { key: "type", label: "Tipo", kind: "select", required: true, options: TYPE_OPTIONS },
      { key: "description", label: "Descrição", kind: "text", placeholder: "Ex.: Reservatório de ar comprimido", wide: true },
      { key: "manufacturer", label: "Fabricante", kind: "text", forReport: true },
      { key: "manufactureYear", label: "Ano de fabricação", kind: "int", placeholder: "Ex.: 2012", forReport: true },
      { key: "serialNumber", label: "Nº de série", kind: "text", forReport: true },
      { key: "installationLocation", label: "Local de instalação", kind: "text", placeholder: "Ex.: Casa de compressores" },
    ],
  },
  {
    title: "Projeto e construção",
    description: "Dados da placa e do prontuário do vaso.",
    fields: [
      { key: "designCode", label: "Código de projeto", kind: "text", placeholder: "Ex.: ASME SEC. VIII Div. 1", forReport: true },
      { key: "designPressureBar", label: "Pressão de projeto", kind: "decimal", unit: "bar", forReport: true },
      { key: "designTempC", label: "Temperatura de projeto", kind: "decimal", unit: "°C" },
      { key: "mawpBar", label: "PMTA", kind: "decimal", unit: "bar", forReport: true },
      { key: "hydroTestPressureBar", label: "Pressão de teste hidrostático (PTH)", kind: "decimal", unit: "bar", forReport: true },
      { key: "lastHydroTestDate", label: "Último teste hidrostático", kind: "date" },
      { key: "jointEfficiency", label: "Eficiência de solda", kind: "decimal", placeholder: "Ex.: 0,7" },
      { key: "corrosionAllowanceMm", label: "Sobrespessura de corrosão", kind: "decimal", unit: "mm" },
    ],
  },
  {
    title: "Dimensões",
    fields: [
      { key: "orientation", label: "Posição", kind: "select", options: opts("Horizontal", "Vertical") },
      { key: "insideDiameterMm", label: "Diâmetro interno", kind: "decimal", unit: "mm" },
      { key: "lengthMm", label: "Comprimento entre soldas", kind: "decimal", unit: "mm" },
      { key: "totalLengthMm", label: "Comprimento total", kind: "decimal", unit: "mm" },
      { key: "volumeLiters", label: "Volume", kind: "decimal", unit: "litros", forReport: true },
      { key: "headType", label: "Tipo de tampo", kind: "select", options: opts("Semieliptico", "Semiesferico", "Torisferico", "Plano", "Cone") },
      { key: "jointType", label: "Tipo de união", kind: "select", options: opts("Soldada", "Rebitada", "Flangeada", "Parafusada") },
    ],
  },
  {
    title: "Materiais e espessuras",
    fields: [
      { key: "bodyMaterial", label: "Material do casco", kind: "text", placeholder: "Ex.: SA-285 Gr. C" },
      { key: "headMaterial", label: "Material dos tampos", kind: "text", placeholder: "Ex.: SA-285 Gr. C" },
      { key: "originalThicknessMm", label: "Espessura nominal do casco", kind: "decimal", unit: "mm", forReport: true },
      { key: "headNominalThicknessMm", label: "Espessura nominal dos tampos", kind: "decimal", unit: "mm", forReport: true },
      { key: "minThicknessMm", label: "Espessura mínima admissível", kind: "decimal", unit: "mm", forReport: true },
    ],
  },
  {
    title: "Operação e fluido",
    fields: [
      { key: "operatingPressureBar", label: "Pressão de trabalho", kind: "decimal", unit: "bar", forReport: true },
      { key: "operatingTempC", label: "Temperatura de operação", kind: "decimal", unit: "°C" },
      { key: "fluidType", label: "Fluido", kind: "text", placeholder: "Ex.: Ar comprimido", forReport: true },
      { key: "fluidClass", label: "Classe do fluido", kind: "select", options: opts("A", "B", "C", "D") },
    ],
  },
  {
    title: "Classificação NR-13",
    fields: [
      { key: "riskGroup", label: "Grupo de potencial de risco", kind: "select", options: opts("1", "2", "3", "4", "5") },
      { key: "nr13Category", label: "Categoria", kind: "select", options: opts("I", "II", "III", "IV", "V"), forReport: true },
      { key: "artNumber", label: "Nº da ART do equipamento", kind: "text" },
    ],
  },
];

const ALL_FIELDS = BLOCKS.flatMap((b) => b.fields);

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30";

function toFormValue(field: FieldDef, value: unknown): string {
  if (value === null || value === undefined) return "";
  if (field.kind === "date") return String(value).slice(0, 10);
  if (field.kind === "decimal") return String(value).replace(".", ",");
  return String(value);
}

function toPayloadValue(field: FieldDef, raw: string): unknown {
  const v = raw.trim();
  if (!v) return null;
  if (field.kind === "int") return Number.parseInt(v, 10);
  // Aceita "12,5", "1.234,5", "1.850" (milhar) e "12.5".
  if (field.kind === "decimal") {
    if (v.includes(",")) return Number(v.replace(/\./g, "").replace(",", "."));
    if (/^\d{1,3}(\.\d{3})+$/.test(v)) return Number(v.replace(/\./g, ""));
    return Number(v);
  }
  if (field.key === "riskGroup") return Number.parseInt(v, 10);
  return v;
}

export default function EquipmentForm({
  mode,
  equipment,
  clientName,
  initialClientId,
  initialDocId,
}: {
  mode: "create" | "edit";
  equipment?: Record<string, any>;
  clientName?: string;
  /** Vindo da biblioteca: cliente e laudo já escolhidos para preencher a ficha. */
  initialClientId?: string;
  initialDocId?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(ALL_FIELDS.map((f) => [f.key, toFormValue(f, equipment?.[f.key])]))
  );
  const [devices, setDevices] = useState<Record<string, string>>(() => sanitizeDeviceFields(equipment?.deviceData));
  const [showCalibration, setShowCalibration] = useState(() =>
    Object.keys(sanitizeDeviceFields(equipment?.deviceData)).some((k) => k.startsWith("cal_") || k.startsWith("erro_"))
  );
  const [clientId, setClientId] = useState(equipment?.clientId || initialClientId || "");
  const [laudoSource, setLaudoSource] = useState<LaudoSource | null>(null);
  const [clients, setClients] = useState<Array<{ id: string; companyName: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (mode !== "create") return;
    fetch("/api/clientes")
      .then((r) => (r.ok ? r.json() : { clientes: [] }))
      .then((d) => setClients((d.clientes || []).filter((c: any) => c.active)))
      .catch(() => {});
  }, [mode]);

  const set = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));
  const missingForReport = ALL_FIELDS.filter((f) => f.forReport && !values[f.key]?.trim()).map((f) => f.label);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const payload: Record<string, unknown> = {};
    for (const f of ALL_FIELDS) {
      const v = toPayloadValue(f, values[f.key] || "");
      if (typeof v === "number" && !Number.isFinite(v)) {
        setError(`Valor inválido em "${f.label}".`);
        return;
      }
      payload[f.key] = v;
    }
    if (typeof payload.tag === "string") payload.tag = payload.tag.toUpperCase();
    if (mode === "create") payload.clientId = clientId;
    payload.deviceData = devices;

    setSaving(true);
    try {
      const res = await fetch(mode === "create" ? "/api/equipamentos" : `/api/equipamentos/${equipment!.id}`, {
        method: mode === "create" ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Não foi possível salvar.");
      const id = data.equipamento?.id || equipment?.id;
      // Liga o laudo lido ao vaso e grava as datas lidas, se o documento não tinha.
      if (id && laudoSource?.docId && (laudoSource.linkEquipment || laudoSource.fillDate || laudoSource.fillValidUntil)) {
        await fetch(`/api/clientes/${clientId}/documents/${laudoSource.docId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...(laudoSource.linkEquipment ? { equipmentId: id } : {}),
            ...(laudoSource.fillDate ? { documentDate: laudoSource.laudoDate } : {}),
            ...(laudoSource.fillValidUntil ? { validUntil: laudoSource.nextInspectionDate } : {}),
          }),
        }).catch(() => {});
      }
      router.push(id ? `/equipamentos/${id}` : "/equipamentos");
      router.refresh();
    } catch (err: any) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">
            {mode === "create" ? "Novo vaso" : `Ficha do vaso ${equipment?.tag || ""}`}
          </h1>
          <p className="text-sm text-slate-500">
            Dados que não mudam a cada inspeção. São usados em todos os laudos deste vaso.
          </p>
        </div>
        <Link
          href={mode === "create" ? "/equipamentos" : `/equipamentos/${equipment?.id}`}
          className="inline-flex min-h-11 items-center rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200"
        >
          Cancelar
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-3 text-base font-semibold text-slate-800">Cliente</h2>
        {mode === "create" ? (
          <select required value={clientId} onChange={(e) => setClientId(e.target.value)} className={cn(inputClass, "max-w-md")} aria-label="Cliente">
            <option value="">— Selecione o cliente —</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.companyName}</option>
            ))}
          </select>
        ) : (
          <p className="text-sm text-slate-700">{clientName}</p>
        )}
      </section>

      <LaudoReader
        clientId={clientId}
        equipmentId={equipment?.id}
        initialDocId={initialDocId}
        values={values}
        toFormValue={(key, value) => {
          const field = ALL_FIELDS.find((f) => f.key === key);
          return field ? toFormValue(field, value) : String(value ?? "");
        }}
        onApply={(patch) => setValues((prev) => ({ ...prev, ...patch }))}
        onSource={setLaudoSource}
      />

      {BLOCKS.map((block) => (
        <section key={block.title} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-base font-semibold text-slate-800">{block.title}</h2>
          {block.description && <p className="mt-0.5 text-xs text-slate-500">{block.description}</p>}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {block.fields.map((f) => {
              const id = `eq-${f.key}`;
              const empty = !values[f.key]?.trim();
              return (
                <div key={f.key} className={f.wide ? "sm:col-span-2" : undefined}>
                  <label htmlFor={id} className="mb-1 flex items-baseline justify-between gap-2 text-sm font-medium text-slate-700">
                    <span>
                      {f.label}
                      {f.unit && <span className="font-normal text-slate-400"> ({f.unit})</span>}
                      {f.required && <span className="text-rose-500"> *</span>}
                    </span>
                    {f.forReport && empty && <span className="text-[11px] font-normal text-amber-600">necessário para o laudo</span>}
                  </label>
                  {f.kind === "select" ? (
                    <select id={id} required={f.required} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} className={inputClass}>
                      <option value="">—</option>
                      {f.options!.map((o) => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={id}
                      type={f.kind === "date" ? "date" : "text"}
                      inputMode={f.kind === "int" ? "numeric" : f.kind === "decimal" ? "decimal" : undefined}
                      required={f.required}
                      value={values[f.key]}
                      placeholder={f.placeholder}
                      onChange={(e) => set(f.key, f.key === "tag" ? e.target.value.toUpperCase() : e.target.value)}
                      className={inputClass}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {/* Válvula de segurança, manômetro e calibração */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-navy/10 p-2 text-navy"><Gauge className="h-5 w-5" /></div>
          <div>
            <h2 className="text-base font-semibold text-slate-800">Válvula de segurança e manômetro</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dados da placa e dos certificados de calibração. Ficam no vaso e seguem para todos os laudos;
              atualize quando a válvula ou o manômetro forem trocados ou recalibrados.
            </p>
          </div>
        </div>
        <div className="mt-4 space-y-4">
          {EQUIPMENT_DEVICE_GROUPS.filter((g) => !g.calibrationGrid).map((group) => (
            <ReportFieldGroupEditor
              key={group.id}
              group={group}
              values={devices}
              onChange={(key, value) => setDevices((prev) => ({ ...prev, [key]: value }))}
            />
          ))}
          <button
            type="button"
            onClick={() => setShowCalibration((v) => !v)}
            className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
            aria-expanded={showCalibration}
          >
            Calibração do manômetro (leituras do certificado)
            {showCalibration ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showCalibration &&
            EQUIPMENT_DEVICE_GROUPS.filter((g) => g.calibrationGrid).map((group) => (
              <ReportFieldGroupEditor
                key={group.id}
                group={group}
                values={devices}
                onChange={(key, value) => setDevices((prev) => ({ ...prev, [key]: value }))}
                showHeader={false}
              />
            ))}
        </div>
      </section>

      <div className="sticky bottom-0 z-10 -mx-2 flex flex-wrap items-center gap-3 rounded-t-xl border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-navy px-6 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50 sm:flex-none"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {mode === "create" ? "Cadastrar vaso" : "Salvar ficha"}
        </button>
        {error ? (
          <span className="text-sm text-rose-600">{error}</span>
        ) : missingForReport.length > 0 ? (
          <span className="text-xs text-amber-700">
            Pode salvar assim. Para gerar o laudo faltam: {missingForReport.join(", ")}.
          </span>
        ) : (
          <span className="text-xs text-emerald-700">Ficha completa para o laudo.</span>
        )}
      </div>
    </form>
  );
}

