"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Lock, RefreshCw, Search, Unlock, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Payment = { id: string; asaasPaymentId: string; valueCents: number; status: string; dueDate: string; paidAt: string | null; invoiceUrl: string | null; billingType: string | null };
type Sub = {
  id: string; status: string; priceCents: number; billingType: string; graceDays: number; manualOverride: string | null; billingEmail: string | null;
  nextDueDate: string | null; paidUntil: string | null; overdueSince: string | null; lastSyncAt: string | null; payments: Payment[];
};
type Access = { allowed: boolean; state: string; daysLeft: number | null; payUrl: string | null };
type Row = { id: string; companyName: string; tradeName: string | null; cnpj: string | null; contactEmail: string | null; subscription: Sub | null; access: Access };
type Data = { asaas: { configured: boolean; env: string; webhookToken: boolean; cron: boolean }; clients: Row[] };

const brl = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—");
const BILLING_LABEL: Record<string, string> = { UNDEFINED: "Cliente escolhe (Pix, boleto ou cartão)", PIX: "Pix", BOLETO: "Boleto", CREDIT_CARD: "Cartão de crédito" };
const STATUS: Record<string, { label: string; cls: string }> = {
  PENDENTE: { label: "Aguardando 1º pagamento", cls: "bg-amber-100 text-amber-800" },
  ATIVA: { label: "Em dia", cls: "bg-emerald-100 text-emerald-700" },
  ATRASADA: { label: "Em atraso", cls: "bg-rose-100 text-rose-700" },
  CANCELADA: { label: "Cancelada", cls: "bg-slate-200 text-slate-600" },
};
const ACCESS: Record<string, string> = {
  SEM_ASSINATURA: "Liberado (sem assinatura)",
  LIBERADO_MANUAL: "Liberado manualmente",
  BLOQUEADO_MANUAL: "Bloqueado manualmente",
  ATIVA: "Liberado",
  PENDENTE: "Liberado · aguardando 1º pagamento",
  CARENCIA: "Liberado · em carência",
  BLOQUEADO_ATRASO: "Bloqueado por atraso",
  CANCELADA: "Bloqueado · cancelada",
};
const PAY_STATUS: Record<string, string> = { PENDING: "Aguardando", RECEIVED: "Pago", CONFIRMED: "Pago", RECEIVED_IN_CASH: "Pago", OVERDUE: "Vencido", REFUNDED: "Estornado", DELETED: "Removido" };

const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-navy focus:outline-none focus:ring-1 focus:ring-navy";

function nextMonthIso() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString().slice(0, 10);
}

export function SubscriptionsAdmin() {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Row | null>(null);
  const load = useCallback(async () => {
    const res = await fetch("/api/assinaturas", { cache: "no-store" });
    if (res.ok) {
      const d: Data = await res.json();
      setData(d);
      setOpen((cur) => (cur ? d.clients.find((c) => c.id === cur.id) || null : null));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.clients || []).filter((c) => !q || [c.companyName, c.tradeName, c.cnpj].some((v) => v?.toLowerCase().includes(q)));
  }, [data, query]);
  const subs = (data?.clients || []).map((c) => c.subscription).filter(Boolean) as Sub[];
  const mrr = subs.filter((s) => s.status !== "CANCELADA").reduce((a, s) => a + s.priceCents, 0);
  const blocked = (data?.clients || []).filter((c) => !c.access.allowed).length;

  if (!data) return <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</div>;

  return (
    <div className="space-y-4">
      <AsaasStatus asaas={data.asaas} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Assinaturas ativas", String(subs.filter((s) => s.status !== "CANCELADA").length)],
          ["Receita mensal prevista", brl(mrr)],
          ["Em atraso", String(subs.filter((s) => s.status === "ATRASADA").length)],
          ["Portais bloqueados", String(blocked)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-sm text-slate-500">{l}</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">{v}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 p-3">
          <Search className="h-4 w-4 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar cliente ou CNPJ" className="flex-1 text-sm outline-none" aria-label="Buscar cliente" />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 text-left">Cliente</th>
                <th className="px-3 py-2 text-left">Assinatura</th>
                <th className="px-3 py-2 text-left">Valor</th>
                <th className="px-3 py-2 text-left">Próx. vencimento</th>
                <th className="px-3 py-2 text-left">Portal</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((c) => {
                const s = c.subscription;
                return (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2"><p className="font-medium text-slate-800">{c.tradeName || c.companyName}</p><p className="text-xs text-slate-500">{c.cnpj || "sem CNPJ"}</p></td>
                    <td className="px-3 py-2">{s ? <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS[s.status]?.cls)}>{STATUS[s.status]?.label || s.status}</span> : <span className="text-xs text-slate-400">Sem assinatura</span>}</td>
                    <td className="px-3 py-2 text-slate-700">{s ? brl(s.priceCents) : "—"}</td>
                    <td className="px-3 py-2 text-slate-600">{s ? fmt(s.nextDueDate) : "—"}</td>
                    <td className="px-3 py-2">
                      <span className={cn("inline-flex items-center gap-1 text-xs font-medium", c.access.allowed ? "text-emerald-700" : "text-rose-700")}>
                        {c.access.allowed ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                        {ACCESS[c.access.state] || c.access.state}
                        {c.access.state === "CARENCIA" && c.access.daysLeft !== null ? ` (${c.access.daysLeft}d)` : ""}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <button onClick={() => setOpen(c)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                        {s && s.status !== "CANCELADA" ? "Gerenciar" : "Criar assinatura"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {open && <Manage row={open} onClose={() => setOpen(null)} onChanged={load} asaasReady={data.asaas.configured} />}
    </div>
  );
}

function AsaasStatus({ asaas }: { asaas: Data["asaas"] }) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const items = [
    { ok: asaas.configured, text: asaas.configured ? `Asaas conectado (${asaas.env === "production" ? "produção — cobranças reais" : "sandbox — modo teste"})` : "Falta ASAAS_API_KEY na Vercel" },
    { ok: asaas.webhookToken, text: asaas.webhookToken ? "Token do webhook configurado" : "Falta ASAAS_WEBHOOK_TOKEN na Vercel" },
    { ok: asaas.cron, text: asaas.cron ? "Conferência diária ativa" : "Falta CRON_SECRET na Vercel (conferência diária)" },
  ];
  const allOk = items.every((i) => i.ok);
  return (
    <div className={cn("rounded-xl border p-4 text-sm", allOk ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50")}>
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.text} className="flex items-center gap-2">
            {i.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-amber-600" />}
            {i.text}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-slate-600">
        Webhook no Asaas (Integrações → Webhooks): <code className="rounded bg-white px-1">{origin}/api/webhooks/asaas</code> · eventos de cobrança · token igual a ASAAS_WEBHOOK_TOKEN.
      </p>
    </div>
  );
}

function Manage({ row, onClose, onChanged, asaasReady }: { row: Row; onClose: () => void; onChanged: () => Promise<void>; asaasReady: boolean }) {
  const s = row.subscription && row.subscription.status !== "CANCELADA" ? row.subscription : null;
  const [form, setForm] = useState({
    price: s ? (s.priceCents / 100).toFixed(2).replace(".", ",") : "",
    billingType: s?.billingType || "UNDEFINED",
    firstDueDate: nextMonthIso(),
    graceDays: String(s?.graceDays ?? 5),
    billingEmail: s?.billingEmail || row.contactEmail || "",
  });
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const cents = Math.round(Number(form.price.replace(/\./g, "").replace(",", ".")) * 100);

  async function act(action: string, extra: Record<string, unknown> = {}, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(action);
    setError("");
    const res = await fetch("/api/assinaturas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, clientId: row.id, ...extra }) });
    const d = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) return setError(d.error || "Não foi possível concluir.");
    await onChanged();
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="Assinatura do cliente">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-800">{row.tradeName || row.companyName}</h3>
            <p className="text-sm text-slate-500">{row.cnpj || "Sem CNPJ cadastrado"} · Portal: {ACCESS[row.access.state] || row.access.state}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Fechar"><X className="h-5 w-5" /></button>
        </div>

        {!s ? (
          <div className="mt-4 space-y-3">
            {!asaasReady && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">Configure o Asaas na Vercel antes (ASAAS_API_KEY).</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium text-slate-700">Valor mensal (R$)<input value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="Ex.: 490,00" inputMode="decimal" className={cn(input, "mt-1")} /></label>
              <label className="text-sm font-medium text-slate-700">1º vencimento<input type="date" value={form.firstDueDate} onChange={(e) => set("firstDueDate", e.target.value)} className={cn(input, "mt-1")} /></label>
              <label className="text-sm font-medium text-slate-700">Forma de pagamento
                <select value={form.billingType} onChange={(e) => set("billingType", e.target.value)} className={cn(input, "mt-1")}>
                  {Object.entries(BILLING_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Carência antes de bloquear (dias)<input type="number" min={0} max={60} value={form.graceDays} onChange={(e) => set("graceDays", e.target.value)} className={cn(input, "mt-1")} /></label>
              <label className="text-sm font-medium text-slate-700 sm:col-span-2">E-mail do financeiro (recebe a cobrança)<input type="email" value={form.billingEmail} onChange={(e) => set("billingEmail", e.target.value)} className={cn(input, "mt-1")} /></label>
            </div>
            <p className="text-xs text-slate-500">O Asaas envia a cobrança por e-mail todo mês. Se não pagar até o vencimento + carência, o portal bloqueia sozinho; ao pagar, libera sozinho.</p>
            {error && <p className="text-sm text-rose-600">{error}</p>}
            <div className="flex justify-end">
              <button
                disabled={!!busy || !asaasReady || !(cents >= 500)}
                onClick={() => act("criar", { priceCents: cents, billingType: form.billingType, firstDueDate: form.firstDueDate, graceDays: Number(form.graceDays), billingEmail: form.billingEmail })}
                className="inline-flex items-center gap-2 rounded-lg bg-navy px-5 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50"
              >
                {busy === "criar" && <Loader2 className="h-4 w-4 animate-spin" />} Criar assinatura {cents >= 500 ? `de ${brl(cents)}/mês` : ""}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-sm sm:grid-cols-2">
              <p>Situação: <b>{STATUS[s.status]?.label || s.status}</b></p>
              <p>Valor: <b>{brl(s.priceCents)}/mês</b> · {BILLING_LABEL[s.billingType]}</p>
              <p>Próximo vencimento: <b>{fmt(s.nextDueDate)}</b></p>
              <p>Pago até: <b>{fmt(s.paidUntil)}</b></p>
              {s.overdueSince && <p className="text-rose-700">Em atraso desde {fmt(s.overdueSince)}</p>}
              <p className="text-xs text-slate-500">Conferido com o Asaas: {s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleString("pt-BR") : "—"}</p>
            </div>

            <div>
              <p className="text-sm font-semibold text-slate-700">Acesso ao portal</p>
              <div className="mt-2 inline-flex rounded-lg border border-slate-200 p-0.5">
                {[[null, "Automático (pelos pagamentos)"], ["LIBERADO", "Liberar sempre"], ["BLOQUEADO", "Bloquear"]].map(([v, l]) => (
                  <button key={String(v)} onClick={() => act("acesso", { override: v })} disabled={!!busy}
                    className={cn("rounded-md px-3 py-1.5 text-xs font-semibold", s.manualOverride === v ? "bg-navy text-white" : "text-slate-600 hover:bg-slate-100")}>
                    {l}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm font-medium text-slate-700">Valor mensal (R$)<input value={form.price} onChange={(e) => set("price", e.target.value)} inputMode="decimal" className={cn(input, "mt-1")} /></label>
              <label className="text-sm font-medium text-slate-700">Forma
                <select value={form.billingType} onChange={(e) => set("billingType", e.target.value)} className={cn(input, "mt-1")}>
                  {Object.entries(BILLING_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium text-slate-700">Carência (dias)<input type="number" min={0} max={60} value={form.graceDays} onChange={(e) => set("graceDays", e.target.value)} className={cn(input, "mt-1")} /></label>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <div className="flex gap-2">
                <button onClick={() => act("ajustar", { priceCents: cents, billingType: form.billingType, graceDays: Number(form.graceDays) })} disabled={!!busy || !(cents >= 500)} className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-navy/90 disabled:opacity-50">
                  {busy === "ajustar" ? "Salvando…" : "Salvar ajustes"}
                </button>
                <button onClick={() => act("sincronizar")} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                  <RefreshCw className={cn("h-4 w-4", busy === "sincronizar" && "animate-spin")} /> Conferir com o Asaas
                </button>
              </div>
              <button onClick={() => act("cancelar", {}, "Cancelar a assinatura? O Asaas para de cobrar e o portal deste cliente fica bloqueado.")} disabled={!!busy} className="rounded-lg border border-rose-300 px-3 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50">
                Cancelar assinatura
              </button>
            </div>
            {error && <p className="text-sm text-rose-600">{error}</p>}

            <div>
              <p className="text-sm font-semibold text-slate-700">Cobranças</p>
              {s.payments.length ? (
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                  {s.payments.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="w-24 text-slate-600">{fmt(p.dueDate)}</span>
                      <span className="w-24 font-medium text-slate-800">{brl(p.valueCents)}</span>
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", ["RECEIVED", "CONFIRMED", "RECEIVED_IN_CASH"].includes(p.status) ? "bg-emerald-100 text-emerald-700" : p.status === "OVERDUE" ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600")}>
                        {PAY_STATUS[p.status] || p.status}
                      </span>
                      {p.paidAt && <span className="text-xs text-slate-500">pago em {fmt(p.paidAt)}</span>}
                      {p.invoiceUrl && <a href={p.invoiceUrl} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-navy hover:underline">Fatura <ExternalLink className="h-3 w-3" /></a>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-slate-500">Nenhuma cobrança ainda.</p>}
            </div>
          </div>
        )}
        {row.subscription?.status === "CANCELADA" && !s && (
          <p className="mt-3 text-xs text-slate-500">A assinatura anterior está cancelada (portal bloqueado). Crie uma nova acima, ou <button className="font-medium text-navy hover:underline" onClick={() => act("remover", {}, "Remover a cobrança deste cliente? O portal volta a ficar liberado como cortesia.")}>remova a cobrança</button> para liberar como cortesia.</p>
        )}
      </div>
    </div>
  );
}
