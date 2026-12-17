"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MapPin, Save } from "lucide-react";
import { LocationPicker } from "@/components/map/LocationPicker";
import type { LatLng } from "@/components/map/geo";

export function ClientLocationPanel({
  clientId,
  initial,
  address,
}: {
  clientId: string;
  initial: LatLng | null;
  address: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState<LatLng | null>(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(initial);

  async function save() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/clientes/${clientId}/location`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude: value?.lat ?? null, longitude: value?.lng ?? null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Não foi possível salvar.");
      setMessage({ ok: true, text: value ? "Localização salva. O cliente já aparece no mapa do dashboard." : "Localização removida." });
      router.refresh();
    } catch (e: any) {
      setMessage({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-5 w-5 text-navy" />
          <h2 className="font-semibold text-slate-800">Localização no mapa</h2>
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving || !dirty}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar localização
        </button>
      </div>
      <LocationPicker value={value} onChange={setValue} defaultQuery={address} />
      {message && <p className={message.ok ? "mt-2 text-sm text-emerald-700" : "mt-2 text-sm text-rose-600"}>{message.text}</p>}
    </section>
  );
}
