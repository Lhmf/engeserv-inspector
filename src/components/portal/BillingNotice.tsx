import Link from "next/link";
import { AlertTriangle, CreditCard, Lock } from "lucide-react";
import type { PortalAccess } from "@/lib/subscription";
import { MonitorLogo } from "./MonitorLogo";
import { PortalLogoutButton } from "./PortalLogoutButton";

const fmt = (d: Date | null) => (d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "");

/** Faixa no topo do portal durante a carência ou antes do 1º pagamento. */
export function BillingBanner({ access }: { access: PortalAccess }) {
  if (access.state !== "CARENCIA" && !(access.state === "PENDENTE" && access.daysLeft !== null && access.daysLeft <= 7)) return null;
  const late = access.state === "CARENCIA";
  return (
    <div className={`mb-5 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm ring-1 ${late ? "bg-rose-50 text-rose-900 ring-rose-200" : "bg-amber-50 text-amber-900 ring-amber-200"}`} role="status">
      <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
      <p className="flex-1">
        {late
          ? <>Sua mensalidade venceu em <b>{fmt(access.dueDate)}</b>. O acesso ao portal será bloqueado em <b>{access.daysLeft} dia(s)</b> se o pagamento não for identificado.</>
          : <>Sua assinatura vence em <b>{fmt(access.dueDate)}</b>.</>}
      </p>
      {access.payUrl ? (
        <a href={access.payUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800">
          <CreditCard className="h-4 w-4" aria-hidden="true" /> Pagar agora
        </a>
      ) : (
        <Link href="/portal/assinatura" className="font-semibold underline">Ver assinatura</Link>
      )}
    </div>
  );
}

/** Tela mostrada no lugar do portal quando o acesso está bloqueado. */
export function BlockedScreen({ access, clientName }: { access: PortalAccess; clientName: string }) {
  const canceled = access.state === "CANCELADA";
  const manual = access.state === "BLOQUEADO_MANUAL";
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#071426] px-4 py-10 text-white">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-cyan-500/20 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-48 right-0 h-[480px] w-[480px] rounded-full bg-blue-600/25 blur-3xl" aria-hidden="true" />
      <div className="relative w-full max-w-md rounded-3xl bg-white/[0.06] p-7 shadow-2xl ring-1 ring-white/10 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <MonitorLogo className="h-10 w-10" />
          <p className="text-lg font-bold">EngeServ Monitor</p>
        </div>
        <div className="mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight">Acesso suspenso</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">
          {canceled
            ? `A assinatura do portal de ${clientName} foi cancelada. Fale com a EngeServ para reativar.`
            : manual
              ? `O acesso de ${clientName} ao portal está suspenso. Fale com a EngeServ.`
              : `Não identificamos o pagamento da mensalidade${access.dueDate ? ` com vencimento em ${fmt(access.dueDate)}` : ""}. Assim que o pagamento for confirmado, o acesso volta automaticamente — no Pix, em poucos minutos.`}
        </p>
        {access.payUrl && !canceled && !manual && (
          <a href={access.payUrl} target="_blank" rel="noreferrer" className="mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-blue-600 font-semibold text-white shadow-lg shadow-cyan-500/30 hover:brightness-110">
            <CreditCard className="h-5 w-5" aria-hidden="true" /> Pagar agora (Pix, boleto ou cartão)
          </a>
        )}
        <p className="mt-4 text-xs text-slate-400">Já pagou? Aguarde a confirmação e atualize esta página.</p>
        <div className="mt-6 border-t border-white/10 pt-4">
          <PortalLogoutButton />
        </div>
      </div>
    </main>
  );
}
