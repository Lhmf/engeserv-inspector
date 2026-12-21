"use client";

import { useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";

/** Pede a senha de login do administrador antes de uma ação em massa. */
export function PasswordConfirm({
  title,
  message,
  confirmLabel,
  danger = true,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: (password: string) => Promise<string | null>; // devolve erro ou null
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!password) return setError("Digite a sua senha de login.");
    setBusy(true);
    setError("");
    const problem = await onConfirm(password).catch(() => "Falha de conexão. Tente de novo.");
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" onClick={() => !busy && onClose()}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <ShieldAlert className={danger ? "h-6 w-6 shrink-0 text-rose-600" : "h-6 w-6 shrink-0 text-navy"} />
          <div>
            <h3 className="font-semibold text-slate-800">{title}</h3>
            <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{message}</p>
          </div>
        </div>
        <label className="mt-4 block text-sm font-medium text-slate-700">
          Senha de login do administrador
          <input type="password" autoFocus autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy" />
        </label>
        {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancelar</button>
          <button type="submit" disabled={busy} className={(danger ? "bg-rose-600 hover:bg-rose-700" : "bg-navy hover:bg-navy/90") + " inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
