"use client";

import { MonitorLogo } from "@/components/portal/MonitorLogo";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import {
  CreditCard,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FolderOpen,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/portal/dashboard", label: "Visão geral", icon: LayoutDashboard },
  { href: "/portal/equipamentos", label: "Equipamentos", icon: Gauge },
  { href: "/portal/calendario", label: "Agenda", icon: CalendarClock, badge: "alerts" as const },
  { href: "/portal/documentos", label: "Documentos", icon: FolderOpen },
  { href: "/portal/recomendacoes", label: "Recomendações", icon: ClipboardCheck },
  { href: "/portal/frentes", label: "Unidades", icon: Building2 },
];

export type ShellClient = { name: string; logoUrl: string | null; place: string | null };

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <MonitorLogo className="h-9 w-9 shrink-0 drop-shadow-[0_8px_20px_rgba(34,211,238,0.35)]" />
      <div className="leading-tight">
        <p className="text-[15px] font-bold tracking-tight text-white">EngeServ Monitor</p>
        <p className="text-[11px] font-medium text-cyan-200/70">Monitoramento de equipamentos</p>
      </div>
    </div>
  );
}

function NavLinks({ alerts, onNavigate, billing }: { alerts: number; onNavigate?: () => void; billing?: boolean }) {
  const pathname = usePathname();
  return (
    <nav className="mt-8 space-y-1" aria-label="Portal">
      {[...NAV, ...(billing ? [{ href: "/portal/assinatura", label: "Assinatura", icon: CreditCard, badge: undefined }] : [])].map(({ href, label, icon: Icon, badge }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
              active ? "text-white" : "text-slate-300/80 hover:bg-white/5 hover:text-white",
            )}
          >
            {active && (
              <motion.span
                layoutId="portal-nav-active"
                className="absolute inset-0 rounded-xl bg-gradient-to-r from-cyan-500/25 to-blue-500/10 ring-1 ring-inset ring-cyan-300/25"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            )}
            <Icon className={cn("relative h-[18px] w-[18px]", active ? "text-cyan-300" : "text-slate-400 group-hover:text-slate-200")} aria-hidden="true" />
            <span className="relative">{label}</span>
            {badge === "alerts" && alerts > 0 && (
              <span className="relative ml-auto rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white shadow shadow-rose-500/40">{alerts}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function ClientCard({ client, onLogout }: { client: ShellClient; onLogout: () => void }) {
  return (
    <div className="rounded-2xl bg-white/[0.04] p-3 ring-1 ring-white/10">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
          {client.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={client.logoUrl} alt="" className="h-full w-full object-contain p-1" />
          ) : (
            <span className="text-sm font-bold text-slate-700">{client.name.slice(0, 2).toUpperCase()}</span>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">{client.name}</p>
          {client.place && <p className="truncate text-xs text-slate-400">{client.place}</p>}
        </div>
      </div>
      <button
        onClick={onLogout}
        className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-slate-300 ring-1 ring-white/10 transition hover:bg-white/5 hover:text-white"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
      </button>
    </div>
  );
}

export function PortalShell({ client, alerts, children, billing }: { client: ShellClient; alerts: number; children: ReactNode; billing?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  async function logout() {
    await fetch("/api/portal/logout", { method: "POST", credentials: "include" }).catch(() => null);
    router.replace("/portal/login");
    router.refresh();
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-[#07111f] bg-[radial-gradient(120%_60%_at_0%_0%,rgba(34,211,238,0.14),transparent_60%),radial-gradient(80%_50%_at_100%_100%,rgba(37,99,235,0.18),transparent_60%)] px-4 pb-4 pt-6">
      <Brand />
      <NavLinks alerts={alerts} billing={billing} onNavigate={() => setOpen(false)} />
      <div className="mt-auto pt-6">
        <ClientCard client={client} onLogout={logout} />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 bg-[radial-gradient(60%_40%_at_100%_0%,rgba(34,211,238,0.08),transparent_70%)]">
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 lg:block">{sidebar}</aside>

      {/* Celular: barra de topo + gaveta */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between bg-[#07111f] px-4 pt-[env(safe-area-inset-top)] lg:hidden">
        <Brand />
        <button onClick={() => setOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-xl text-white ring-1 ring-white/15" aria-label="Abrir menu">
          <Menu className="h-5 w-5" />
        </button>
      </header>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              className="fixed inset-y-0 left-0 z-50 w-[82%] max-w-xs lg:hidden"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 340, damping: 34 }}
              role="dialog"
              aria-label="Menu"
            >
              <button onClick={() => setOpen(false)} className="absolute right-3 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-xl text-slate-300" aria-label="Fechar menu">
                <X className="h-5 w-5" />
              </button>
              {sidebar}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <div className="lg:pl-72">
        <motion.main
          key={pathname}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-10 lg:pt-10"
        >
          {children}
        </motion.main>
      </div>
    </div>
  );
}
