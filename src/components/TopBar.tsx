"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { LogoutButton } from "@/components/LogoutButton";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useOnline } from "@/lib/useOnline";
import { ChevronDown, Menu, X, Bell, Moon, Sun, Settings, WifiOff } from "lucide-react";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { fetchApprovals } from "@/lib/approval-actions";

const ROLE_LABEL: Record<string, string> = {
  ADMIN_MASTER: "Administrador Master",
  GESTOR: "Gestor",
  FUNCIONARIO: "Funcionário",
};

export function TopBar({ name, role, email, sidebarCollapsed, onToggleSidebar, onToggleMobile }: {
  name: string;
  role: string;
  email?: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  onToggleMobile?: () => void;
}) {
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const online = useOnline();

  // Inicializa o estado a partir da classe aplicada (já resolvida no head)
  useEffect(() => {
    if (document.documentElement.classList.contains("dark")) {
      setDarkMode(true);
    }
  }, []);

  function toggleDark() {
    setDarkMode((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle("dark", next);
      try {
        localStorage.setItem("engeserv-theme", next ? "dark" : "light");
      } catch (_) {}
      return next;
    });
  }

  // Pendências reais da central de aprovações (substitui os exemplos fixos).
  const pathname = usePathname();
  const [approvals, setApprovals] = useState<any>(null);
  useEffect(() => {
    fetchApprovals().then(setApprovals);
  }, [pathname]);
  const notifications: Array<{ id: string; title: string; description: string; href: string; unread: boolean }> = approvals
    ? [
        ...(approvals.canApprove
          ? approvals.waiting.map((i: any) => ({ id: `w-${i.id}`, title: "Inspeção aguardando aprovação", description: `${i.tag} · ${i.clientName} · ${i.inspectorName}`, href: `/inspecoes/${i.id}`, unread: true }))
          : []),
        ...approvals.ready.map((i: any) => ({ id: `r-${i.id}`, title: "Aprovada: gerar laudo", description: `${i.tag} · ${i.clientName}`, href: "/aprovacoes", unread: approvals.canApprove })),
        ...approvals.reports.map((r: any) => ({ id: `l-${r.id}`, title: `Laudo ${r.reportNumber} em andamento`, description: `${r.tag} · ${r.clientName}`, href: `/reports/${r.id}`, unread: approvals.canApprove })),
        ...approvals.rejected.map((i: any) => ({ id: `x-${i.id}`, title: "Inspeção rejeitada", description: `${i.tag} · ${i.rejectionReason || ""}`, href: `/inspecoes/${i.id}`, unread: !approvals.canApprove })),
      ].slice(0, 8)
    : [];

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/80 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur-sm transition-all duration-300 sm:py-3 dark:border-slate-800 dark:bg-[#0d1526]/80">

      <div className="flex items-center gap-4">
        <button
          onClick={() => (onToggleMobile ? onToggleMobile() : onToggleSidebar())}
          className="lg:hidden inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          aria-label="Abrir menu"
        >
          <Menu className="w-6 h-6" />
        </button>

        <button
          onClick={onToggleSidebar}
          className="hidden lg:inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
          aria-label={sidebarCollapsed ? "Expandir menu lateral" : "Colapsar menu lateral"}
        >
          {sidebarCollapsed ? <ChevronDown className="w-5 h-5" /> : <X className="w-5 h-5" />}
        </button>

        <div className="hidden sm:flex sm:items-center sm:gap-2 sm:px-3 sm:py-1.5 rounded-lg bg-slate-50 border border-slate-200">
          <span className="text-xs font-medium text-slate-600">EngeServ Inspector</span>
          <span className="w-px h-5 bg-slate-200 mx-2" />
          <span className="text-xs text-slate-500">MVP 1.0</span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Online/Offline indicator */}
        <span
          className={cn(
            "hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors",
            online
              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
              : "bg-amber-50 text-amber-700 border-amber-200"
          )}
          aria-live="polite"
        >
          <span className={cn("w-1.5 h-1.5 rounded-full", online ? "bg-emerald-500" : "bg-amber-500")} />
          {online ? "Online" : "Offline"}
        </span>

        {/* Notifications */}
        <div className="relative">
          <button
            onClick={() => { setNotificationsOpen(!notificationsOpen); setUserMenuOpen(false); }}
            className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
            aria-label="Notificações"
          >
            <Bell className="w-5 h-5" />
            {notifications.some(n => n.unread) && (
              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
                {notifications.filter(n => n.unread).length}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-200 shadow-lg py-2 z-50 animate-in fade-in slide-in-from-top-2 dark:bg-[#141e34] dark:border-slate-700">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between dark:border-slate-700">
                <h3 className="font-semibold text-slate-800 dark:text-slate-100">Notificações</h3>
                <span className="text-xs text-slate-500">{notifications.length} pendência(s)</span>
              </div>
              <div className="max-h-96 overflow-y-auto">
                {notifications.length === 0 && (
                  <p className="px-4 py-6 text-center text-sm text-slate-500">Nenhuma pendência no momento.</p>
                )}
                {notifications.map((notif) => (
                  <Link
                    href={notif.href}
                    onClick={() => setNotificationsOpen(false)}
                    key={notif.id}
                    className={cn("block px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-700/50 last:border-0", notif.unread && "bg-blue-50/50 dark:bg-blue-900/30")}
                  >
                    <div className="flex items-start gap-3">
                      <div className={cn("w-2 h-2 mt-2 rounded-full flex-shrink-0", notif.unread ? "bg-navy dark:bg-brand" : "bg-slate-300 dark:bg-slate-600")} />
                      <div className="flex-1 min-w-0">
                        <p className={cn("text-sm font-medium text-slate-800 dark:text-slate-100", notif.unread && "font-semibold")}>{notif.title}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{notif.description}</p>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
              <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-700">
                <Link href="/aprovacoes" onClick={() => setNotificationsOpen(false)} className="block text-center text-sm text-navy hover:text-brand dark:text-brand font-medium">
                  Abrir central de aprovações
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Theme Toggle */}
        <button
          onClick={toggleDark}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"
          aria-label={darkMode ? "Modo claro" : "Modo escuro"}
        >
          {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>

        {/* User Menu */}
        <div className="relative">
          <button
            onClick={() => { setUserMenuOpen(!userMenuOpen); setNotificationsOpen(false); }}
            className="flex min-h-11 items-center gap-2 p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Menu do usuário"
            aria-expanded={userMenuOpen}
          >
            <UserAvatar name={name} email={email} size="sm" showStatus status="online" />
            <span className="hidden sm:block text-sm font-medium text-slate-700 dark:text-slate-200 truncate max-w-[140px]">{name}</span>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>

          {userMenuOpen && (
            <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-2rem)] bg-white rounded-xl border border-slate-200 shadow-lg py-2 z-50 animate-in fade-in slide-in-from-top-2 dark:bg-[#141e34] dark:border-slate-700">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700">
                <p className="font-medium text-slate-800 dark:text-slate-100">{name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{email}</p>
                <span className="inline-block mt-1.5 px-2 py-0.5 text-[10px] font-medium bg-navy/10 text-navy rounded-full">
                  {ROLE_LABEL[role] ?? role}
                </span>
              </div>
              <nav className="py-1">
                <Link href="/perfil" className="flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                  Perfil
                </Link>
                <Link href="/configuracoes" className="flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors">
                  <Settings className="w-4 h-4" />
                  Configurações
                </Link>
                <hr className="my-1 border-slate-200 dark:border-slate-700" />
                <LogoutButton className="flex items-center gap-3 w-full px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-900/20 transition-colors bg-transparent border-none cursor-pointer">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" /></svg>
                  Sair
                </LogoutButton>
              </nav>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}