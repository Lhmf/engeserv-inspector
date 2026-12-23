"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin } from "lucide-react";
import { AddressFields, type AddressValue } from "@/components/client/AddressFields";

/** Endereço completo do cliente: é o que sai no laudo e nos certificados. */
export function ClientAddressPanel({ clientId, initial }: { clientId: string; initial: AddressValue }) {
  const router = useRouter();
  const [value, setValue] = useState<AddressValue>(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const changed = JSON.stringify(value) !== JSON.stringify(initial);

  async function save() {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/clientes/${clientId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(value),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Não foi possível salvar.");
      setMsg({ ok: true, text: "Endereço salvo. Já aparece nos laudos deste cliente." });
      router.refresh();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <MapPin className="h-5 w-5 text-navy" />
        <div>
          <h2 className="font-semibold text-slate-800">Endereço do cliente (laudo e certificados)</h2>
          <p className="text-xs text-slate-500">Digite o CEP para preencher rua, bairro, cidade e UF. Esses dados saem no laudo.</p>
        </div>
      </div>
      <AddressFields value={value} onChange={setValue} />
      <div className="mt-3 flex items-center gap-3">
        <button
          onClick={save}
          disabled={saving || !changed}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-40"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />} Salvar endereço
        </button>
        {msg && <span className={msg.ok ? "text-sm text-emerald-700" : "text-sm text-rose-600"}>{msg.text}</span>}
      </div>
    </section>
  );
}
