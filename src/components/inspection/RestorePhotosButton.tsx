"use client";

import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { compressImage } from "@/components/CameraCapture";

const ORDER_TEXT =
  "1 vista geral/desenho, 2 vaso no local, 3 placa, 4 e 5 válvula, 6 e 7 manômetro, 8 esquema do ultrassom, 9 menor espessura do casco, 10 menor espessura dos tampos";

/** Repõe as 10 fotos do laudo de uma vez, na ordem do nome dos arquivos. */
export function RestorePhotosButton({ inspectionId, onDone }: { inspectionId: string; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  async function run(list: File[]) {
    const files = [...list].sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
    if (files.length !== 10) {
      alert(`Escolha as 10 fotos de uma vez (você escolheu ${files.length}). Ordem: ${ORDER_TEXT}.`);
      return;
    }
    if (!confirm("As fotos atuais do laudo serão substituídas por estas 10, na ordem do nome dos arquivos. Continuar?")) return;
    try {
      for (let i = 0; i < files.length; i++) {
        setBusy(`Enviando ${i + 1} de 10...`);
        const f = files[i];
        const blob = f.size > 1_500_000 ? await compressImage(f, 0.82, 2000).catch(() => f) : f;
        const form = new FormData();
        form.append("file", blob instanceof File ? blob : new File([blob], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
        const res = await fetch(`/api/inspections/${inspectionId}/photos/restore?index=${i}`, { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`Foto ${i + 1} (${f.name}): ${data.error || `falha no envio (código ${res.status})`}`);
      }
      onDone();
      alert("Pronto: as 10 fotos foram repostas no laudo.");
    } catch (e: any) {
      alert(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-navy/30 bg-blue-50 p-3 text-sm text-slate-700">
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-navy px-4 py-2 font-semibold text-white hover:bg-navy/90">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
        {busy || "Repor as 10 fotos do laudo"}
        <input type="file" accept="image/*" multiple className="hidden" disabled={!!busy}
          onChange={(e) => { const f = Array.from(e.target.files || []); e.target.value = ""; if (f.length) run(f); }} />
      </label>
      <span>Escolha as 10 fotos juntas, com nomes 01 a 10 na ordem do laudo.</span>
    </div>
  );
}
