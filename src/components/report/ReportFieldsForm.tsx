"use client";

import { useEffect, useState } from "react";
import { Save, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { NR13_2027_REPORT_FIELDS } from "@/modules/report/templates/nr13/report-fields-2027";
import { ReportFieldGroupEditor } from "./ReportFieldGroupEditor";

interface ReportFieldsFormProps {
  reportId: string;
  readOnly?: boolean;
  /** Chamado depois de salvar, para recarregar a prévia do laudo. */
  onSaved?: () => void;
}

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
        <ReportFieldGroupEditor key={group.id} group={group} values={values} onChange={set} readOnly={readOnly} />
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
