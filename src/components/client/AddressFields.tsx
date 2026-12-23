"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

export type AddressValue = {
  address: string;
  addressNumber: string;
  neighborhood: string;
  zipCode: string;
  city: string;
  state: string;
};

export const EMPTY_ADDRESS: AddressValue = { address: "", addressNumber: "", neighborhood: "", zipCode: "", city: "", state: "" };

const input = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand";

function formatCep(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

/** Endereço do cliente em campos separados (vão para o laudo e os certificados). O CEP preenche o resto. */
export function AddressFields({ value, onChange }: { value: AddressValue; onChange: (v: AddressValue) => void }) {
  const [looking, setLooking] = useState(false);
  const [cepMsg, setCepMsg] = useState<string | null>(null);
  const set = (k: keyof AddressValue, v: string) => onChange({ ...value, [k]: v });

  async function lookup(cep: string) {
    const digits = cep.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setLooking(true);
    setCepMsg(null);
    try {
      // ViaCEP; se falhar, BrasilAPI (mesmos dados, nomes de campo diferentes).
      let d: { logradouro?: string; bairro?: string; localidade?: string; uf?: string } | null = null;
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        const j = await res.json();
        if (res.ok && !j.erro) d = j;
      } catch {}
      if (!d) {
        const res = await fetch(`https://brasilapi.com.br/api/cep/v1/${digits}`);
        const j = await res.json();
        if (res.ok && j.city) d = { logradouro: j.street, bairro: j.neighborhood, localidade: j.city, uf: j.state };
      }
      if (!d) throw new Error();
      onChange({
        ...value,
        zipCode: formatCep(digits),
        address: d.logradouro || value.address,
        neighborhood: d.bairro || value.neighborhood,
        city: d.localidade || value.city,
        state: (d.uf || value.state || "").toUpperCase(),
      });
    } catch {
      setCepMsg("CEP não encontrado. Preencha os campos à mão.");
    } finally {
      setLooking(false);
    }
  }

  return (
    <div className="grid gap-3 sm:grid-cols-6">
      <div className="sm:col-span-2">
        <label className="mb-1 block text-sm font-medium text-slate-700">CEP</label>
        <div className="relative">
          <input
            value={value.zipCode}
            inputMode="numeric"
            placeholder="00000-000"
            onChange={(e) => {
              const v = formatCep(e.target.value);
              set("zipCode", v);
              if (v.replace(/\D/g, "").length === 8) lookup(v);
            }}
            className={input}
          />
          {looking && <Loader2 className="absolute right-2 top-2.5 h-4 w-4 animate-spin text-slate-400" />}
        </div>
        {cepMsg && <p className="mt-1 text-xs text-amber-700">{cepMsg}</p>}
      </div>
      <div className="sm:col-span-3">
        <label className="mb-1 block text-sm font-medium text-slate-700">Endereço (rua, rodovia, fazenda)</label>
        <input value={value.address} onChange={(e) => set("address", e.target.value)} className={input} />
      </div>
      <div className="sm:col-span-1">
        <label className="mb-1 block text-sm font-medium text-slate-700">Número</label>
        <input value={value.addressNumber} onChange={(e) => set("addressNumber", e.target.value)} placeholder="S/N" className={input} />
      </div>
      <div className="sm:col-span-2">
        <label className="mb-1 block text-sm font-medium text-slate-700">Bairro</label>
        <input value={value.neighborhood} onChange={(e) => set("neighborhood", e.target.value)} className={input} />
      </div>
      <div className="sm:col-span-3">
        <label className="mb-1 block text-sm font-medium text-slate-700">Cidade</label>
        <input value={value.city} onChange={(e) => set("city", e.target.value)} className={input} />
      </div>
      <div className="sm:col-span-1">
        <label className="mb-1 block text-sm font-medium text-slate-700">UF</label>
        <input value={value.state} maxLength={2} onChange={(e) => set("state", e.target.value.toUpperCase())} className={input} />
      </div>
    </div>
  );
}
