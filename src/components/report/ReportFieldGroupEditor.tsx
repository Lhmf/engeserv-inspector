"use client";

import {
  CALIBRATION_ROWS,
  CALIBRATION_COLUMNS,
  type ReportFieldDef,
  type ReportFieldGroup,
} from "@/modules/report/templates/nr13/report-fields-2027";

export const reportFieldInputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30 disabled:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";

interface FieldProps {
  def: ReportFieldDef;
  value: string;
  onChange: (key: string, value: string) => void;
  readOnly?: boolean;
}

/** Um campo complementar do laudo: lista de opções ou texto livre. */
export function ReportFieldInput({ def, value, onChange, readOnly }: FieldProps) {
  const id = `rf-${def.key}`;
  return (
    <div className={def.wide ? "sm:col-span-2" : undefined}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
        {def.label}
      </label>
      {def.options ? (
        <select
          id={id}
          className={reportFieldInputClass}
          value={value}
          disabled={readOnly}
          onChange={(e) => onChange(def.key, e.target.value)}
        >
          <option value="">{def.defaultValue ? `Padrão (${def.defaultValue})` : "—"}</option>
          {def.options.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          className={reportFieldInputClass}
          value={value}
          placeholder={def.placeholder || def.defaultValue || ""}
          disabled={readOnly}
          maxLength={200}
          onChange={(e) => onChange(def.key, e.target.value)}
        />
      )}
    </div>
  );
}

interface GroupProps {
  group: ReportFieldGroup;
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  readOnly?: boolean;
  /** Mostra título e descrição do grupo (padrão: sim). */
  showHeader?: boolean;
}

/** Um grupo de campos complementares, incluindo a tabela de calibração. */
export function ReportFieldGroupEditor({ group, values, onChange, readOnly, showHeader = true }: GroupProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      {showHeader && (
        <>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{group.title}</h3>
          {group.description && <p className="mb-4 mt-1 text-xs text-slate-500">{group.description}</p>}
        </>
      )}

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
                          className={reportFieldInputClass}
                          value={values[key] || ""}
                          placeholder={key.startsWith("erro_") ? "0,00%" : row.nominal}
                          disabled={readOnly}
                          maxLength={20}
                          onChange={(e) => onChange(key, e.target.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields
              .filter((f) => f.key === "erro_maximo")
              .map((def) => (
                <ReportFieldInput key={def.key} def={def} value={values[def.key] || ""} onChange={onChange} readOnly={readOnly} />
              ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {group.fields.map((def) => (
            <ReportFieldInput key={def.key} def={def} value={values[def.key] || ""} onChange={onChange} readOnly={readOnly} />
          ))}
        </div>
      )}
    </section>
  );
}
