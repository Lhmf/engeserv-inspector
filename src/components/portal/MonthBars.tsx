"use client";

import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** Barras animadas: vencimentos por mês nos próximos 12 meses. */
export function MonthBars({ months }: { months: Array<{ key: string; label: string; year: number; count: number }> }) {
  const reduce = useReducedMotion();
  const max = Math.max(1, ...months.map((m) => m.count));
  return (
    <div className="mt-5 grid grid-cols-12 items-end gap-1.5 sm:gap-3" role="list" aria-label="Vencimentos por mês">
      {months.map((m, i) => (
        <div key={m.key} role="listitem" className="flex flex-col items-center gap-1.5" aria-label={`${m.label} ${m.year}: ${m.count} vencimento(s)`}>
          <span className={cn("text-xs font-semibold tabular-nums", m.count ? "text-slate-900" : "text-slate-300")}>{m.count}</span>
          <div className="flex h-28 w-full items-end overflow-hidden rounded-lg bg-slate-100">
            <motion.div
              className={cn("w-full rounded-lg", i < 2 ? "bg-gradient-to-t from-amber-500 to-amber-300" : "bg-gradient-to-t from-blue-600 to-cyan-400")}
              initial={reduce ? false : { height: 0 }}
              animate={{ height: `${m.count ? Math.max(10, (m.count / max) * 100) : 0}%` }}
              transition={{ duration: 0.9, delay: 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          <span className="text-[11px] capitalize text-slate-500">{m.label}</span>
        </div>
      ))}
    </div>
  );
}
