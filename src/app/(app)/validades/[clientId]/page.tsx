"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { SkeletonTable } from "@/components/ui/Skeleton";
import { AlertCircle, ArrowLeft } from "lucide-react";
import {
  StatCard,
  ValidadeTable,
  ValidadeCalendar,
  parseValidade,
  formatCnpj,
  type ValidadeItem,
} from "../components";

export default function ClienteValidadesPage() {
  const { clientId } = useParams<{ clientId: string }>();
  const [items, setItems] = useState<ValidadeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/validades?clientId=${encodeURIComponent(clientId)}`, { redirect: "manual" });
        if (res.status === 307 || res.status === 401) {
          window.location.href = "/login";
          return;
        }
        if (!res.ok) throw new Error("Erro ao carregar validades");
        const data = await res.json();
        const list: ValidadeItem[] = (data.validades || []).map(parseValidade);
        list.sort((a, b) => {
          if (!a.nextDueDate) return 1;
          if (!b.nextDueDate) return -1;
          return a.nextDueDate.getTime() - b.nextDueDate.getTime();
        });
        setItems(list);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [clientId]);

  const first = items[0];
  const name = first?.clientTradeName || first?.clientName || "Cliente";
  const nextDue = items.find((i) => i.nextDueDate)?.nextDueDate ?? null;
  // O calendário abre no mês do vencimento mais próximo que ainda não passou.
  const upcoming = items.find((i) => i.nextDueDate && i.nextDueDate.getTime() >= Date.now())?.nextDueDate ?? null;

  return (
    <div className="space-y-6">
      <Link href="/validades" className="inline-flex items-center gap-1 text-sm font-medium text-navy hover:underline">
        <ArrowLeft className="h-4 w-4" /> Validades
      </Link>

      {loading ? (
        <SkeletonTable rows={5} columns={6} />
      ) : error ? (
        <div className="flex flex-col items-center gap-3 p-12 text-rose-600">
          <AlertCircle className="h-8 w-8" />
          <p>{error}</p>
        </div>
      ) : items.length === 0 ? (
        <p className="text-sm text-slate-500">Este cliente não tem vasos cadastrados.</p>
      ) : (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-800">{name}</h1>
            <p className="text-sm text-slate-500">
              {first?.clientTradeName ? `${first.clientName} · ` : ""}CNPJ {formatCnpj(first?.clientCnpj)}
            </p>
            <Link href={`/clientes/${clientId}`} className="mt-1 inline-block text-sm font-medium text-navy hover:underline">
              Ver cadastro do cliente
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <StatCard label="Vasos" value={items.length} color="slate" />
            <StatCard label="Vencidos" value={items.filter((i) => i.status === "VENCIDO").length} color="rose" />
            <StatCard label="Vencem em 30 dias" value={items.filter((i) => i.status === "PROXIMO").length} color="amber" />
            <StatCard label="Em dia" value={items.filter((i) => i.status === "OK").length} color="emerald" />
            <StatCard label="Sem laudo" value={items.filter((i) => i.status === "SEM_DATA").length} color="slate" />
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-800">Laudos e validades</h2>
            <ValidadeTable items={items} />
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-800">Calendário do cliente</h2>
            <ValidadeCalendar items={items} initialMonth={upcoming || nextDue} />
          </section>
        </>
      )}
    </div>
  );
}
