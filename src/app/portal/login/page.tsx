"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BellRing, Building2, Eye, EyeOff, FolderOpen, Gauge, KeyRound, Loader2, ShieldCheck } from "lucide-react";

const ease = [0.22, 1, 0.36, 1] as const;

const FEATURES = [
  { icon: Gauge, title: "Status em tempo real", text: "Cada equipamento com a validade do laudo e o prazo restante." },
  { icon: BellRing, title: "Alertas de vencimento", text: "Saiba com antecedência o que vence nos próximos meses." },
  { icon: FolderOpen, title: "Documentos centralizados", text: "Laudos, prontuários e certificados sempre à mão." },
];

const DEMO = [
  { tag: "VP-01", label: "Vaso de pressão", status: "Em dia", color: "bg-emerald-400", pct: 32 },
  { tag: "CAL-02", label: "Caldeira", status: "Vence em 41 dias", color: "bg-amber-400", pct: 88 },
  { tag: "VP-07", label: "Vaso de pressão", status: "Em dia", color: "bg-emerald-400", pct: 55 },
];

function LivePreview() {
  const reduce = useReducedMotion();
  return (
    <div className="relative mx-auto mt-10 w-full max-w-md">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 0.35, ease }}
        className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10 backdrop-blur-md"
      >
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200/80">Conformidade</p>
          <span className="flex items-center gap-1.5 text-xs text-emerald-300">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            ao vivo
          </span>
        </div>
        <div className="mt-3 flex items-end gap-2">
          <span className="text-4xl font-bold text-white">92%</span>
          <span className="mb-1 text-sm text-slate-300">dos equipamentos em dia</span>
        </div>
        <div className="mt-4 space-y-2.5">
          {DEMO.map((d, i) => (
            <motion.div
              key={d.tag}
              initial={reduce ? false : { opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.6 + i * 0.12, ease }}
              className="rounded-xl bg-white/[0.05] px-3 py-2.5 ring-1 ring-white/5"
            >
              <div className="flex items-center justify-between text-sm">
                <span className="font-semibold text-white">
                  {d.tag} <span className="font-normal text-slate-400">· {d.label}</span>
                </span>
                <span className="text-xs text-slate-300">{d.status}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <motion.div
                  className={`h-full rounded-full ${d.color}`}
                  initial={reduce ? false : { width: 0 }}
                  animate={{ width: `${d.pct}%` }}
                  transition={{ duration: 1.2, delay: 0.9 + i * 0.12, ease }}
                />
              </div>
            </motion.div>
          ))}
        </div>
      </motion.div>
      <motion.div
        aria-hidden="true"
        className="absolute -right-6 -top-6 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-xl shadow-cyan-500/30"
        animate={reduce ? undefined : { y: [0, -8, 0] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
      >
        NR-13
      </motion.div>
    </div>
  );
}

export default function PortalLoginPage() {
  const [primeiroNome, setPrimeiroNome] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const reduce = useReducedMotion();

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const resp = await fetch("/api/portal/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ primeiroNome: primeiroNome.trim(), cnpj: cnpj.trim() }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data.success) {
        router.replace("/portal/dashboard");
        router.refresh();
        return;
      }
      setError(data.error ?? "Empresa ou código de acesso inválidos.");
    } catch {
      setError("Não foi possível entrar agora. Verifique a conexão e tente de novo.");
    }
    setLoading(false);
  }

  return (
    <div className="flex min-h-screen bg-[#07111f]">
      {/* Apresentação do produto */}
      <section className="relative hidden flex-1 overflow-hidden px-12 py-12 lg:flex lg:flex-col xl:px-20">
        <div className="pointer-events-none absolute -left-40 -top-40 h-[520px] w-[520px] rounded-full bg-cyan-500/20 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-48 right-0 h-[520px] w-[520px] rounded-full bg-blue-600/25 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" aria-hidden="true" />

        <div className="relative flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 shadow-lg shadow-cyan-500/30">
            <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />
          </div>
          <p className="text-lg font-bold text-white">EngeServ Monitor</p>
        </div>

        <div className="relative my-auto max-w-xl">
          <motion.h1
            initial={reduce ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease }}
            className="text-4xl font-bold leading-tight tracking-tight text-white xl:text-5xl"
          >
            Seus equipamentos <span className="bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">sob controle</span>, o tempo todo.
          </motion.h1>
          <motion.p
            initial={reduce ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1, ease }}
            className="mt-4 text-lg text-slate-300"
          >
            Validade dos laudos, documentos e recomendações técnicas dos seus equipamentos NR-13 em um só lugar.
          </motion.p>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f, i) => (
              <motion.li
                key={f.title}
                initial={reduce ? false : { opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.6, delay: 0.2 + i * 0.1, ease }}
                className="flex gap-3"
              >
                <span className="mt-0.5 rounded-lg bg-white/[0.07] p-2 text-cyan-300 ring-1 ring-white/10">
                  <f.icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block font-semibold text-white">{f.title}</span>
                  <span className="block text-sm text-slate-400">{f.text}</span>
                </span>
              </motion.li>
            ))}
          </ul>
          <LivePreview />
        </div>
        <p className="relative text-xs text-slate-500">© {new Date().getFullYear()} EngeServ · Inspeções e engenharia</p>
      </section>

      {/* Acesso */}
      <section className="flex w-full items-center justify-center bg-slate-50 px-5 py-10 lg:w-[480px] lg:rounded-l-[2rem] xl:w-[540px]">
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease }}
          className="w-full max-w-sm"
        >
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 shadow-lg shadow-cyan-500/30">
              <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />
            </div>
            <div>
              <p className="text-lg font-bold text-slate-900">EngeServ Monitor</p>
              <p className="text-xs text-slate-500">Monitoramento de equipamentos</p>
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Acesse sua conta</h2>
          <p className="mt-1.5 text-sm text-slate-500">Área exclusiva para clientes EngeServ.</p>

          {error && (
            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} className="mt-5 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200" role="alert">
              {error}
            </motion.div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label htmlFor="empresa" className="mb-1.5 block text-sm font-medium text-slate-700">
                Empresa
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="empresa"
                  value={primeiroNome}
                  onChange={(e) => setPrimeiroNome(e.target.value)}
                  autoComplete="username"
                  placeholder="Primeiro nome da empresa"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-4 text-base text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/15"
                  required
                />
              </div>
            </div>
            <div>
              <label htmlFor="codigo" className="mb-1.5 block text-sm font-medium text-slate-700">
                Código de acesso
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <input
                  id="codigo"
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  type={show ? "text" : "password"}
                  inputMode="numeric"
                  autoComplete="current-password"
                  placeholder="6 primeiros dígitos do CNPJ"
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-12 text-base text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-4 focus:ring-cyan-500/15"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                  aria-label={show ? "Ocultar código" : "Mostrar código"}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <motion.button
              type="submit"
              disabled={loading}
              whileTap={{ scale: 0.98 }}
              className="group flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 text-base font-semibold text-white shadow-lg shadow-cyan-600/25 transition hover:shadow-cyan-600/40 disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Entrando…
                </>
              ) : (
                <>
                  Entrar <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </>
              )}
            </motion.button>
          </form>
          <p className="mt-6 text-center text-xs text-slate-500">
            Primeiro acesso? Use o primeiro nome da empresa e os 6 primeiros dígitos do CNPJ. Dúvidas, fale com a EngeServ.
          </p>
        </motion.div>
      </section>
    </div>
  );
}
