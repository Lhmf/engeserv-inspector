"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Botão de excluir com confirmação. Chama DELETE na URL dada e, ao terminar,
 * vai para `redirectTo` (ou recarrega a página atual).
 */
export function DeleteButton({
  url,
  confirmText,
  redirectTo,
  label = "Excluir",
  iconOnly = false,
  className,
  onDeleted,
}: {
  url: string;
  confirmText: string;
  redirectTo?: string;
  label?: string;
  iconOnly?: boolean;
  className?: string;
  /** Chamado depois de excluir (ex.: recarregar uma lista feita no navegador). */
  onDeleted?: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function run(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (busy || !window.confirm(confirmText)) return;
    setBusy(true);
    try {
      const res = await fetch(url, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        window.alert(data.error || "Não foi possível excluir.");
        return;
      }
      if (data.archived && data.message) window.alert(data.message);
      onDeleted?.();
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    } catch {
      window.alert("Sem conexão. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      title={label}
      aria-label={label}
      className={cn(
        iconOnly
          ? "inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"
          : "inline-flex min-h-11 items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50",
        "disabled:opacity-50",
        className,
      )}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      {!iconOnly && label}
    </button>
  );
}
