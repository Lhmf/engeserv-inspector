"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Map as MapIcon, Maximize2, Minimize2, MapPinOff, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MapMarker } from "./LeafletMap";

const LeafletMap = dynamic(() => import("./LeafletMap").then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-slate-100" />,
});

export interface ClientPin {
  id: string;
  name: string;
  city: string | null;
  lat: number;
  lng: number;
  vessels: number;
  vencidos: number;
  proximos: number;
  semLaudo: number;
  nextDueDate: string | null;
}

export const PIN_LEGEND = [
  { key: "vencido", label: "Laudo vencido", color: "#dc2626" },
  { key: "proximo", label: "Vence em até 30 dias", color: "#f59e0b" },
  { key: "ok", label: "Em dia", color: "#10b981" },
  { key: "sem", label: "Sem laudo no sistema", color: "#64748b" },
] as const;

function pinColor(c: ClientPin) {
  if (c.vencidos > 0) return PIN_LEGEND[0].color;
  if (c.proximos > 0) return PIN_LEGEND[1].color;
  if (c.vessels > 0 && c.semLaudo < c.vessels) return PIN_LEGEND[2].color;
  return PIN_LEGEND[3].color;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

function popup(c: ClientPin) {
  const due = c.nextDueDate ? new Date(c.nextDueDate).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—";
  const situation =
    c.vencidos > 0
      ? `<span style="color:#dc2626;font-weight:600">${c.vencidos} vaso(s) com laudo vencido</span>`
      : c.proximos > 0
        ? `<span style="color:#b45309;font-weight:600">${c.proximos} vaso(s) vencendo</span>`
        : `<span style="color:#047857;font-weight:600">Em dia</span>`;
  return `<div style="font-family:inherit;font-size:13px;line-height:1.45">
    <div style="font-weight:700;font-size:14px;color:#0f172a">${esc(c.name)}</div>
    ${c.city ? `<div style="color:#64748b">${esc(c.city)}</div>` : ""}
    <div style="margin-top:6px">${c.vessels} vaso(s) · próximo vencimento: <b>${due}</b></div>
    <div>${situation}</div>
    <div style="margin-top:8px;display:flex;gap:10px">
      <a href="/validades/${c.id}" style="color:#1e3a5f;font-weight:600">Ver validades</a>
      <a href="/clientes/${c.id}" style="color:#1e3a5f;font-weight:600">Cadastro</a>
    </div>
  </div>`;
}

export function ClientsMap({ clients, withoutLocation }: { clients: ClientPin[]; withoutLocation: Array<{ id: string; name: string }> }) {
  const [expanded, setExpanded] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [expanded]);

  const markers: MapMarker[] = clients.map((c) => ({
    id: c.id,
    lat: c.lat,
    lng: c.lng,
    color: pinColor(c),
    title: c.name,
    popupHtml: popup(c),
  }));

  return (
    <>
      {expanded && <div className="fixed inset-0 z-[60] bg-slate-900/60" onClick={() => setExpanded(false)} />}
      <section
        className={cn(
          "flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#141e34]",
          expanded && "fixed inset-3 z-[70] sm:inset-6"
        )}
      >
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-sky-50 p-2 text-sky-700"><MapIcon className="h-5 w-5" /></div>
            <div>
              <h2 className="font-semibold text-slate-800 dark:text-slate-100">Mapa de clientes</h2>
              <p className="text-xs text-slate-500">{clients.length} no mapa · clique em um ponto para ver vasos e vencimentos</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              {PIN_LEGEND.map((l) => (
                <li key={l.key} className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} /> {l.label}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              aria-label={expanded ? "Fechar mapa expandido" : "Expandir mapa"}
            >
              {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              {expanded ? "Fechar" : "Expandir"}
            </button>
          </div>
        </header>
        <div className={cn("relative flex w-full", expanded ? "min-h-0 flex-1" : "h-[420px]")}>
          {expanded && (
            <aside className="hidden w-72 flex-shrink-0 flex-col border-r border-slate-200 bg-white md:flex dark:border-slate-800 dark:bg-[#141e34]">
              <div className="relative p-3">
                <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Procurar cliente ou cidade"
                  className="w-full min-h-10 rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30"
                  aria-label="Procurar cliente no mapa"
                />
              </div>
              <ul className="flex-1 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
                {clients
                  .filter((c) => `${c.name} ${c.city || ""}`.toLowerCase().includes(filter.toLowerCase()))
                  .map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setFocusId(c.id + ":" + Date.now())}
                        className={cn("flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800", focusId?.startsWith(c.id + ":") && "bg-slate-100 dark:bg-slate-800")}
                      >
                        <span className="mt-1 h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: pinColor(c) }} />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">{c.name}</span>
                          <span className="block text-xs text-slate-500">{[c.city, `${c.vessels} vaso(s)`].filter(Boolean).join(" · ")}</span>
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </aside>
          )}
          <div className="relative min-w-0 flex-1">
          <LeafletMap
            markers={markers}
            className="absolute inset-0"
            showLabels={expanded || markers.length <= 25}
            scrollZoom={expanded}
            focusId={focusId}
          />
          {clients.length === 0 && (
            <div className="pointer-events-none absolute inset-0 z-[500] flex items-center justify-center">
              <div className="pointer-events-auto max-w-sm rounded-xl bg-white/95 p-4 text-center text-sm text-slate-600 shadow-lg">
                Nenhum cliente com localização ainda. Abra um cliente e use <b>Localização no mapa</b> para marcar o endereço.
              </div>
            </div>
          )}
          </div>
        </div>
        {withoutLocation.length > 0 && (
          <footer className="flex flex-wrap items-center gap-2 border-t border-slate-100 p-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-300">
            <MapPinOff className="h-4 w-4 text-slate-400" />
            <span>{withoutLocation.length} cliente(s) sem localização:</span>
            {withoutLocation.slice(0, 6).map((c) => (
              <Link key={c.id} href={`/clientes/${c.id}`} className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
                {c.name}
              </Link>
            ))}
            {withoutLocation.length > 6 && <Link href="/clientes" className="text-navy hover:underline">e mais {withoutLocation.length - 6}</Link>}
          </footer>
        )}
      </section>
    </>
  );
}
