"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Crosshair, Loader2, MapPin, Search, X } from "lucide-react";
import { geocodeAddress, parseCoordinates, type GeocodeResult, type LatLng } from "./geo";

const LeafletMap = dynamic(() => import("./LeafletMap").then((m) => m.LeafletMap), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse rounded-lg bg-slate-100" />,
});

const inputClass =
  "w-full min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/30";

/**
 * Escolha da localização do cliente: busca por endereço, link do Google Maps,
 * coordenadas, GPS do celular (no local da inspeção) ou clique no mapa.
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
  const [results, setResults] = useState<GeocodeResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function search() {
    const q = (query || defaultQuery).trim();
    setMessage(null);
    setResults([]);
    if (!q) {
      setMessage("Digite um endereço, cole um link do Google Maps ou as coordenadas.");
      return;
    }
    const coords = parseCoordinates(q);
    if (coords) {
      onChange(coords);
      return;
    }
    setBusy(true);
    try {
      const found = await geocodeAddress(q);
      if (!found.length) setMessage("Endereço não encontrado. Tente com cidade e estado, ou clique no mapa.");
      else if (found.length === 1) onChange(found[0]);
      else setResults(found);
    } catch (e: any) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  function useGps() {
    if (!navigator.geolocation) {
      setMessage("Este navegador não informa a localização.");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setBusy(false);
      },
      () => {
        setMessage("Não foi possível obter a localização do aparelho (permissão negada?).");
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000 }
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          className={inputClass}
          value={query}
          placeholder={defaultQuery ? `Buscar: ${defaultQuery}` : "Endereço, link do Google Maps ou -23.55, -46.63"}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
          aria-label="Buscar localização"
        />
        <div className="flex gap-2">
          <button type="button" onClick={search} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-navy px-4 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Localizar
          </button>
          <button type="button" onClick={useGps} disabled={busy} title="Usar a localização deste aparelho (estando no cliente)" className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <Crosshair className="h-4 w-4" /> Estou no local
          </button>
        </div>
      </div>

      {results.length > 1 && (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
          {results.map((r) => (
            <li key={`${r.lat},${r.lng}`}>
              <button
                type="button"
                className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-slate-50"
                onClick={() => {
                  onChange(r);
                  setResults([]);
                }}
              >
                <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-navy" /> {r.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {message && <p className="text-sm text-amber-700">{message}</p>}

      <LeafletMap
        className="h-64 w-full overflow-hidden rounded-lg border border-slate-200"
        markers={value ? [{ id: "client", ...value, color: "#1e3a5f", title: "Localização do cliente" }] : []}
        editable
        onPick={onChange}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          {value
            ? `Marcado em ${value.lat.toFixed(5)}, ${value.lng.toFixed(5)} — arraste o ponto ou clique no mapa para ajustar.`
            : "Nenhum ponto marcado. Busque o endereço ou clique no mapa."}
        </span>
        {value && (
          <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-1 text-rose-600 hover:underline">
            <X className="h-3.5 w-3.5" /> Remover ponto
          </button>
        )}
      </div>
    </div>
  );
}
