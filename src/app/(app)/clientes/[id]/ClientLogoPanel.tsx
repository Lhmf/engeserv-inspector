"use client";

import { useState } from "react";
import { ImageUp } from "lucide-react";
import { CLIENT_LOGO_PREFIX } from "@/lib/client-logo";

type LogoDocument = {
  id: string;
  url: string;
  originalName: string;
  createdAt: string;
} | null;

export function ClientLogoPanel({
  clientId,
  initialLogo,
}: {
  clientId: string;
  initialLogo: LogoDocument;
}) {
  const [logo, setLogo] = useState<LogoDocument>(initialLogo);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSaving(true);
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File)) {
      setSaving(false);
      setError("Selecione um arquivo de imagem.");
      return;
    }
    form.set("type", "OUTRO");
    form.set("file", file, CLIENT_LOGO_PREFIX + file.name);
    const response = await fetch(`/api/clientes/${clientId}/documents`, {
      method: "POST",
      body: form,
    });
    const data = await response.json();
    setSaving(false);
    if (!response.ok) {
      setError(data.error || "Não foi possível salvar a logo.");
      return;
    }
    setLogo({
      id: data.document.id,
      url: data.document.url,
      originalName: data.document.originalName,
      createdAt: data.document.createdAt,
    });
    event.currentTarget.reset();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">Logo do cliente</h2>
          <p className="text-sm text-slate-500">Usada na capa, no certificado e no laudo.</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="flex h-24 w-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-2">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo.url} alt="Logo do cliente" className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-center text-xs text-slate-400">Nenhuma logo cadastrada</span>
          )}
        </div>

        <form onSubmit={submit} className="flex flex-1 flex-wrap items-end gap-3">
          <label className="text-sm font-medium text-slate-700">
            Arquivo da logo
            <input
              name="file"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              required
              className="mt-1 block w-full max-w-xs text-sm"
            />
          </label>
          <button
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-brand disabled:opacity-60"
          >
            <ImageUp className="h-4 w-4" />
            {saving ? "Enviando..." : "Salvar logo"}
          </button>
        </form>
      </div>

      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
    </section>
  );
}
