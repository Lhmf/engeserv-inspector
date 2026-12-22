"use client";

import { useState } from "react";
import { Globe, Loader2 } from "lucide-react";

/** Libera no portal os laudos, ARTs e prontuários do cliente que ainda estão ocultos. */
export function PortalReleaseButton({ clientId, hidden, onDone }: { clientId?: string; hidden: number | string[]; onDone?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const count = Array.isArray(hidden) ? hidden.length : hidden;
  if (!count && !msg) return null;

  async function release() {
    setBusy(true);
    const res = await fetch("/api/biblioteca/portal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Array.isArray(hidden) ? { ids: hidden, visible: true } : { clientId, visible: true }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `${data.updated} documento(s) liberado(s) no portal.` : data.error || "Não foi possível liberar.");
    if (res.ok) onDone?.();
  }

  if (msg) return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <span className="flex-1">
        <b>{count}</b> laudo(s), ART(s) ou prontuário(s) não aparecem no portal do cliente (estão ocultos).
      </span>
      <button onClick={release} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-navy px-3 py-1.5 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-60">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />} Liberar no portal
      </button>
    </div>
  );
}
