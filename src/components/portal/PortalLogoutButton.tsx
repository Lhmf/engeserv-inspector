"use client";

import { LogOut } from "lucide-react";

export function PortalLogoutButton() {
  async function logout() {
    await fetch("/api/portal/logout", { method: "POST", credentials: "include" }).catch(() => null);
    window.location.href = "/portal/login";
  }
  return (
    <button onClick={logout} className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white">
      <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
    </button>
  );
}
