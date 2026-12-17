"use client";

import { useEffect, useState } from "react";
import { Save, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  NR13_2027_REPORT_FIELDS,
  CALIBRATION_ROWS,
  CALIBRATION_COLUMNS,
  type ReportFieldDef,
} from "@/modules/report/templates/nr13/report-fields-2027";

interface ReportFieldsFormProps {
  reportId: string;
  readOnly?: boolean;
  /** Chamado depois de salvar, para recarregar a prévia do laudo. */
  onSaved?: () => void;
}

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 disabled:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";

/**
 * Dados do laudo que não vêm do cadastro nem da inspeção de campo
 * (válvula, manômetro, calibração, ultrassom...). Alimentam o template 2027.
 */
export function ReportFieldsForm({ reportId, readOnly, onSaved }: ReportFieldsFormProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/reports/${reportId}/report-fields`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Falha ao carregar os dados do laudo."))))
      .then((data) => { if (!cancelled) setValues(data.fields || {}); })
      .catch((err) => { if (!cancelled) setMessage({ ok: false, text: err.message }); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [reportId]);

  function set(key: string, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
  }

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/reports/${reportId}/report-fields`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields: values }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha ao salvar.");
      setValues(data.fields || {});
      setMessage({ ok: true, text: "Dados salvos. A prévia e o PDF já usam os novos valores." });
      onSaved?.();
    } catch (err: any) {
      setMessage({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  }

  function renderField(def: ReportFieldDef) {
    const id = `rf-${def.key}`;
    const placeholder = def.placeholder || def.defaultValue || "";
    return (
      <div key={def.key} className={def.wide ? "sm:col-span-2" : undefined}>
        <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          {def.label}
        </label>
        {def.options ? (
          <select
            id={id}
            className={inputClass}
            value={values[def.key] || ""}
            disabled={readOnly}
            onChange={(e) => set(def.key, e.target.value)}
          >
            <option value="">{def.defaultValue ? `Padrão (${def.defaultValue})` : "—"}</option>
            {def.options.map((opt) => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            className={inputClass}
            value={values[def.key] || ""}
            placeholder={placeholder}
            disabled={readOnly}
            maxLength={200}
            onChange={(e) => set(def.key, e.target.value)}
          />
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando dados do laudo…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
        Estes dados aparecem no laudo (layout 2027) mas não fazem parte do cadastro do equipamento nem da
        inspeção de campo. Campo vazio usa o valor indicado em cinza (padrão do modelo) ou “-”.
        {readOnly && <strong className="mt-2 block">Laudo publicado ou arquivado: somente leitura.</strong>}
      </div>

      {NR13_2027_REPORT_FIELDS.map((group) => (
        <section
          key={group.id}
          className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{group.title}</h3>
          {group.description && <p className="mb-4 mt-1 text-xs text-slate-500">{group.description}</p>}

          {group.calibrationGrid ? (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-slate-500">
                      <th className="py-2 pr-2">Pressão (kgf/cm²)</th>
                      {CALIBRATION_COLUMNS.map((col) => (
                        <th key={col.id} className="px-1 py-2">{col.label}</th>
                      ))}
                      <th className="px-1 py-2">Erro médio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CALIBRATION_ROWS.map((row) => (
                      <tr key={row.id}>
                        <td className="py-1 pr-2 font-medium text-slate-700 dark:text-slate-200">{row.nominal}</td>
                        {[...CALIBRATION_COLUMNS.map((c) => `cal_${row.id}${c.id}`), `erro_${row.id}`].map((key) => (
                          <td key={key} className="px-1 py-1">
                            <input
                              aria-label={group.fields.find((f) => f.key === key)?.label || key}
                              className={inputClass}
                              value={values[key] || ""}
                              placeholder={key.startsWith("erro_") ? "0,00%" : row.nominal}
                              disabled={readOnly}
                              maxLength={20}
                              onChange={(e) => set(key, e.target.value)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {group.fields.filter((f) => f.key === "erro_maximo").map(renderField)}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">{group.fields.map(renderField)}</div>
          )}
        </section>
      ))}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 p-4 backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
        <Button onClick={save} loading={saving} disabled={readOnly} icon={Save}>
          Salvar dados do laudo
        </Button>
        {message && (
          <span className={`flex items-center gap-1.5 text-sm ${message.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {message.ok ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
            {message.text}
          </span>
        )}
      </div>
    </div>
  );
}
