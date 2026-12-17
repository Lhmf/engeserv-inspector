"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonTable, SkeletonKpiCard } from "@/components/ui/Skeleton";
import { formatDate, cn } from "@/lib/utils";
import { AlertCircle, ChevronRight, Search } from "lucide-react";
import { StatCard, formatCnpj } from "./components";

interface ClienteValidade {
  clientId: string;
  cnpj: string | null;
  tradeName: string | null;
  companyName: string;
  vessels: number;
  nextDueDate: Date | null;
  vencidos: number;
  semLaudo: number;
  proximos: number;
  situacao: "OK" | "NC";
}

export default function ValidadesPage() {
  const router = useRouter();
  const [clientes, setClientes] = useState<ClienteValidade[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [situacao, setSituacao] = useState<"all" | "OK" | "NC">("all");

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/validades", { redirect: "manual" });
        if (res.status === 307 || res.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!res.ok) throw new Error("Erro ao carregar validades");
        const data = await res.json();
        setClientes(
          (data.clientes || []).map((c: any) => ({ ...c, nextDueDate: c.nextDueDate ? new Date(c.nextDueDate) : null }))
        );
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return clientes.filter((c) => {
      if (situacao !== "all" && c.situacao !== situacao) return false;
      if (!term) return true;
      return (
        (c.tradeName || "").toLowerCase().includes(term) ||
        c.companyName.toLowerCase().includes(term) ||
        (digits.length > 0 && (c.cnpj || "").replace(/\D/g, "").includes(digits))
      );
    });
  }, [clientes, search, situacao]);

  const totalVasos = clientes.reduce((n, c) => n + c.vessels, 0);
  const nc = clientes.filter((c) => c.situacao === "NC").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-800">Validades</h1>
        <p className="text-sm text-slate-500">Vencimento dos laudos por cliente. Clique em um cliente para ver os laudos e o calendário dele.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Clientes" value={clientes.length} color="slate" />
        <StatCard label="Vasos" value={totalVasos} color="slate" />
        <StatCard label="Clientes OK" value={clientes.length - nc} color="emerald" />
        <StatCard label="Clientes N/C" value={nc} color="rose" />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por CNPJ ou nome..."
              aria-label="Buscar cliente"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-4 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
            />
          </div>
          <select
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as any)}
            aria-label="Filtrar por situação"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand sm:w-48"
          >
            <option value="all">Todas as situações</option>
            <option value="OK">OK</option>
            <option value="NC">N/C</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <SkeletonKpiCard key={i} />)}
          </div>
          <SkeletonTable rows={6} columns={5} />
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 p-12 text-rose-600">
          <AlertCircle className="h-8 w-8" />
          <p>{error}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <EmptyState title="Nenhum cliente encontrado" description="Tente ajustar a busca" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {/* Celular */}
          <div className="divide-y divide-slate-100 md:hidden">
            {filtered.map((c) => (
              <Link key={c.clientId} href={`/validades/${c.clientId}`} className="flex items-center gap-3 p-4 hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-800">{c.tradeName || c.companyName}</p>
                  <p className="text-xs text-slate-500">{formatCnpj(c.cnpj)}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    {c.vessels} vaso(s) · vence {c.nextDueDate ? formatDate(c.nextDueDate) : "—"}
                  </p>
                </div>
                <SituacaoBadge situacao={c.situacao} />
                <ChevronRight className="h-5 w-5 text-slate-400" />
              </Link>
            ))}
          </div>

          {/* Computador */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">CNPJ</th>
                  <th className="px-4 py-3 text-left">Nome fantasia</th>
                  <th className="px-4 py-3 text-center">Vasos</th>
                  <th className="px-4 py-3 text-left">Próximo vencimento</th>
                  <th className="px-4 py-3 text-center">Situação</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr
                    key={c.clientId}
                    onClick={() => router.push(`/validades/${c.clientId}`)}
                    className="cursor-pointer hover:bg-slate-50"
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatCnpj(c.cnpj)}</td>
                    <td className="px-4 py-3">
                      <Link href={`/validades/${c.clientId}`} className="font-medium text-slate-800 hover:text-navy" onClick={(e) => e.stopPropagation()}>
                        {c.tradeName || c.companyName}
                      </Link>
                      {c.tradeName && <p className="max-w-[320px] truncate text-xs text-slate-400">{c.companyName}</p>}
                    </td>
                    <td className="px-4 py-3 text-center font-medium text-slate-700">{c.vessels}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                      {c.nextDueDate ? formatDate(c.nextDueDate) : "—"}
                    </td>
                    <td className="px-4 py-3 text-center"><SituacaoBadge situacao={c.situacao} /></td>
                    <td className="px-4 py-3 text-right"><ChevronRight className="inline h-5 w-5 text-slate-400" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="text-xs text-slate-500">
        N/C: o cliente tem algum vaso com laudo vencido ou ainda sem laudo aprovado.
      </p>
    </div>
  );
}

function SituacaoBadge({ situacao }: { situacao: "OK" | "NC" }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-12 items-center justify-center rounded-full px-3 py-1 text-xs font-bold",
        situacao === "OK" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
      )}
    >
      {situacao === "OK" ? "OK" : "N/C"}
    </span>
  );
}
