"use client";

/**
 * Peças animadas do Portal do Cliente (framer-motion).
 * Respeitam "reduzir movimento" do sistema.
 */
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform, type Variants } from "framer-motion";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const ease = [0.22, 1, 0.36, 1] as const;

export function FadeIn({ children, delay = 0, className, y = 14 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, delay, ease }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: 0.05 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 16, scale: 0.98 },
  show: { opacity: 1, y: 0, scale: 1, transition: { duration: 0.5, ease } },
};

export function Stagger({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "ul" }) {
  const reduce = useReducedMotion();
  const Comp = as === "ul" ? motion.ul : motion.div;
  return (
    <Comp variants={container} initial={reduce ? false : "hidden"} animate="show" className={className}>
      {children}
    </Comp>
  );
}

export function StaggerItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const Comp = as === "li" ? motion.li : motion.div;
  return (
    <Comp variants={item} className={className}>
      {children}
    </Comp>
  );
}

/** Card com leve elevação ao passar o mouse. */
export function HoverCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div whileHover={{ y: -3 }} transition={{ type: "spring", stiffness: 320, damping: 24 }} className={className}>
      {children}
    </motion.div>
  );
}

export function CountUp({ value, duration = 1.1, suffix = "", className }: { value: number; duration?: number; suffix?: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0, margin: "0px 0px 200px 0px" });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setShown(value);
      return;
    }
    const controls = animate(0, value, { duration, ease, onUpdate: (v) => setShown(Math.round(v)) });
    return () => controls.stop();
  }, [inView, value, duration, reduce]);
  return (
    <span ref={ref} className={cn("tabular-nums", className)}>
      {shown}
      {suffix}
    </span>
  );
}

/** Anel do índice de conformidade (0–100). */
export function HealthRing({ value, size = 168, stroke = 14, label = "conformidade" }: { value: number; size?: number; stroke?: number; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const progress = useMotionValue(0);
  const dash = useTransform(progress, (p) => `${(p / 100) * c} ${c}`);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) {
      progress.set(value);
      return;
    }
    const controls = animate(progress, value, { duration: 1.4, ease, delay: 0.2 });
    return () => controls.stop();
  }, [value, progress, reduce]);
  const color = value >= 85 ? "#34d399" : value >= 60 ? "#fbbf24" : "#fb7185";
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="ring-grad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} />
        {value > 0 && (
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="url(#ring-grad)"
          strokeWidth={stroke}
          strokeLinecap="round"
          style={{ strokeDasharray: dash }}
        />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <CountUp value={value} suffix="%" className="text-4xl font-bold tracking-tight" />
        <span className="mt-0.5 text-xs uppercase tracking-[0.18em] text-white/60">{label}</span>
      </div>
    </div>
  );
}

/** Barra que mostra quanto do ciclo do laudo já foi consumido. */
export function CycleBar({ used, status, className }: { used: number | null; status: string; className?: string }) {
  const reduce = useReducedMotion();
  const pct = used === null ? 0 : Math.round(used * 100);
  const color =
    status === "VENCIDO" ? "bg-rose-500" : status === "PROXIMO" ? "bg-amber-400" : status === "OK" ? "bg-emerald-500" : "bg-slate-300";
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-slate-100", className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Ciclo do laudo consumido">
      <motion.div
        className={cn("h-full rounded-full", color)}
        initial={reduce ? false : { width: 0 }}
        animate={{ width: `${used === null ? 100 : Math.max(4, pct)}%` }}
        transition={{ duration: 1, ease, delay: 0.15 }}
        style={used === null ? { opacity: 0.35 } : undefined}
      />
    </div>
  );
}

/** Ponto pulsante (status ao vivo). */
export function PulseDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex h-2.5 w-2.5", className)} aria-hidden="true">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-current" />
    </span>
  );
}
