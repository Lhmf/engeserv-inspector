"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Crosshair, ExternalLink, Loader2, MapPin, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LatLng } from "./geo";

const LeafletMap = dynamic(() => import("./LeafletMap").then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className="h-80 w-full animate-pulse rounded-lg bg-slate-100" />,
});

type Precision = "endereco" | "rua" | "cep" | "bairro" | "cidade";
interface Result extends LatLng {
  label: string;
  precision: Precision;
}

const PRECISION: Record<Precision, { label: string; cls: string; hint?: string }> = {
  endereco: { label: "Endereço exato", cls: "bg-emerald-100 text-emerald-800" },
  rua: { label: "Rua", cls: "bg-blue-100 text-blue-800", hint: "Achei a rua; arraste o alfinete até o número/portão." },
  cep: { label: "CEP", cls: "bg-amber-100 text-amber-800", hint: "Ponto aproximado do CEP; ajuste o alfinete no satélite." },
  bairro: { label: "Bairro (aproximado)", cls: "bg-amber-100 text-amber-800", hint: "Ponto aproximado; ajuste o alfinete no satélite." },
  cidade: { label: "Cidade (aproximado)", cls: "bg-amber-100 text-amber-800", hint: "Só achei a cidade; aproxime e arraste o alfinete até a empresa." },
};

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30";

/**
 * Escolha da localização do cliente: sugestões enquanto digita, busca por
 * endereço/CEP (com tentativas mais simples quando o endereço completo não
 * é encontrado), link do Google Maps, coordenadas, GPS no local ou clique
 * no mapa. Depois de achar, o alfinete pode ser arrastado sobre o satélite.
 */
export function LocationPicker({
  value,
  onChange,
  defaultQuery = "",
}: {
  value: LatLng | null;
  onChange: (v: LatLng | null) => void;
  defaultQuery?: string;
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Result[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [results, setResults] = useState<Result[]>([]);
  const [chosen, setChosen] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const reqId = useRef(0);

  // sugestões enquanto digita
  useEffect(() => {
    const q = query.trim();
    if (q.length < 4 || /^https?:\/\//i.test(q)) {
      setSuggestions([]);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/geocode?suggest=1&q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (id === reqId.current) {
          setSuggestions(data.results || []);
          setActive(-1);
        }
      } catch {}
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  function choose(r: Result) {
    setChosen(r);
    onChange({ lat: r.lat, lng: r.lng });
    setOpen(false);
    setSuggestions([]);
    setMessage(null);
  }

  async function search() {
    const q = (query || defaultQuery).trim();
    setMessage(null);
    setResults([]);
    setOpen(false);
    if (q.length < 3) {
      setMessage("Digite o endereço (rua, número, cidade), o CEP, cole um link do Google Maps ou as coordenadas.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      const found: Result[] = data.results || [];
      if (!found.length) {
        setMessage(data.error || "Não encontrei esse endereço. Tente só rua e cidade, o CEP, ou clique no mapa no local da empresa.");
      } else {
        choose(found[0]);
        setResults(found.length > 1 ? found : []);
      }
    } catch {
      setMessage("Busca indisponível no momento. Tente de novo ou clique no mapa.");
    } finally {
      setBusy(false);
    }
  }

  function useGps() {
    if (!navigator.geolocation) {
      setMessage("Este aparelho não informa a localização.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setChosen({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: `GPS do aparelho (precisão ~${Math.round(pos.coords.accuracy)} m)`, precision: "endereco" });
        onChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setResults([]);
        setBusy(false);
      },
      () => {
        setMessage("Não foi possível obter a localização do aparelho (permissão negada?).");
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  const showSuggestions = open && suggestions.length > 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={cn(inputClass, "pl-9")}
            value={query}
            placeholder={defaultQuery ? `Buscar: ${defaultQuery}` : "Rua, número e cidade · CEP · link do Google Maps"}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && showSuggestions) {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, suggestions.length - 1));
              } else if (e.key === "ArrowUp" && showSuggestions) {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, -1));
              } else if (e.key === "Enter") {
                e.preventDefault();
                if (showSuggestions && active >= 0) choose(suggestions[active]);
                else search();
              } else if (e.key === "Escape") setOpen(false);
            }}
            role="combobox"
            aria-expanded={showSuggestions}
            aria-autocomplete="list"
            aria-label="Buscar localização"
          />
          {showSuggestions && (
            <ul className="absolute left-0 right-0 top-full z-[1000] mt-1 max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg" role="listbox">
              {suggestions.map((s, i) => (
                <li key={`${s.lat},${s.lng},${i}`} role="option" aria-selected={i === active}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(s)}
                    className={cn("flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50", i === active && "bg-slate-100")}
                  >
                    <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-navy" />
                    <span className="flex-1">{s.label}</span>
                    <span className={cn("whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold", PRECISION[s.precision].cls)}>
                      {PRECISION[s.precision].label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={search} disabled={busy} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-50 sm:flex-none">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Localizar
          </button>
          <button type="button" onClick={useGps} disabled={busy} title="Usar a localização deste aparelho (estando no cliente)" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Crosshair className="h-4 w-4" /> Estou no local
          </button>
        </div>
      </div>

      {message && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{message}</p>}

      {chosen && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <span className={cn("rounded px-1.5 py-0.5 text-[11px] font-semibold", PRECISION[chosen.precision].cls)}>{PRECISION[chosen.precision].label}</span>
          <span className="flex-1 text-slate-700">{chosen.label}</span>
          {PRECISION[chosen.precision].hint && <span className="w-full text-xs text-amber-700">{PRECISION[chosen.precision].hint}</span>}
        </div>
      )}

      {results.length > 1 && (
        <details className="rounded-lg border border-slate-200 text-sm">
          <summary className="cursor-pointer px-3 py-2 text-slate-600">Não é este? Ver outros {results.length - 1} resultado(s)</summary>
          <ul className="divide-y divide-slate-100 border-t border-slate-100">
            {results.map((r) => (
              <li key={`${r.lat},${r.lng}`}>
                <button type="button" className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50" onClick={() => choose(r)}>
                  <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-navy" />
                  <span className="flex-1">{r.label}</span>
                  <span className={cn("whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold", PRECISION[r.precision].cls)}>{PRECISION[r.precision].label}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      <LeafletMap
        className="h-80 w-full overflow-hidden rounded-lg border border-slate-200 sm:h-96"
        markers={value ? [{ id: "client", ...value, color: "#e11d48", title: "Localização do cliente" }] : []}
        editable
        onPick={(p) => {
          onChange(p);
          setChosen((c) => (c ? { ...c, ...p, label: "Ponto ajustado no mapa", precision: "endereco" } : { ...p, label: "Ponto marcado no mapa", precision: "endereco" }));
        }}
        zoomWhenSingle={18}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {value
            ? `${value.lat.toFixed(6)}, ${value.lng.toFixed(6)} — confira no satélite e arraste o alfinete até a entrada da empresa.`
            : "Nenhum ponto marcado. Busque o endereço ou clique no mapa."}
        </span>
        {value && (
          <span className="flex items-center gap-3">
            <a href={`https://www.google.com/maps?q=${value.lat},${value.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-navy hover:underline">
              <ExternalLink className="h-3.5 w-3.5" /> Conferir no Google Maps
            </a>
            <button
              type="button"
              onClick={() => {
                onChange(null);
                setChosen(null);
              }}
              className="inline-flex items-center gap-1 text-rose-600 hover:underline"
            >
              <X className="h-3.5 w-3.5" /> Remover ponto
            </button>
          </span>
        )}
      </div>
    </div>
  );
}
