"use client";

/**
 * Mapa (Leaflet) carregado só no navegador.
 * - Satélite (Esri World Imagery) com nomes de ruas e cidades por cima, ou
 *   mapa de ruas (CARTO/OpenStreetMap); a escolha fica salva no aparelho.
 * - Marcadores em forma de alfinete, com o nome do cliente.
 */

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { BRAZIL_CENTER, type LatLng } from "./geo";

export interface MapMarker extends LatLng {
  id: string;
  color: string;
  title: string;
  popupHtml?: string;
}

type Base = "satelite" | "mapa";
const BASE_KEY = "engeserv-map-base";

const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const ESRI_ATTR = "Imagens &copy; Esri, Maxar, Earthstar Geographics";

function pinHtml(color: string, size: number) {
  return `<svg width="${size}" height="${Math.round(size * 1.33)}" viewBox="0 0 24 32" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))">
    <path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.8 12 32 12 32s12-11.2 12-20.1C24 5.3 18.6 0 12 0z" fill="${color}" stroke="#fff" stroke-width="2"/>
    <circle cx="12" cy="12" r="4.5" fill="#fff"/></svg>`;
}

export function LeafletMap({
  markers,
  className,
  editable,
  onPick,
  zoomWhenSingle = 15,
  showLabels = false,
  scrollZoom = false,
  focusId,
}: {
  markers: MapMarker[];
  className?: string;
  /** Clique no mapa ou arraste o alfinete para escolher o ponto. */
  editable?: boolean;
  onPick?: (p: LatLng) => void;
  zoomWhenSingle?: number;
  /** Nome fixo ao lado de cada alfinete. */
  showLabels?: boolean;
  /** Zoom pela roda do mouse sem precisar clicar antes. */
  scrollZoom?: boolean;
  /** Centraliza e abre o alfinete com este id (aceita "id:qualquer-coisa" para repetir o foco). */
  focusId?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const baseLayersRef = useRef<Record<Base, any[]>>({ satelite: [], mapa: [] });
  const markerRefs = useRef<Record<string, any>>({});
  const LRef = useRef<any>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const [base, setBase] = useState<Base>("satelite");
  const [ready, setReady] = useState(false);

  // cria o mapa uma vez
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !ref.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(ref.current, { scrollWheelZoom: scrollZoom, zoomControl: true, maxZoom: 20 }).setView(
        [BRAZIL_CENTER.lat, BRAZIL_CENTER.lng],
        4
      );
      baseLayersRef.current = {
        satelite: [
          L.tileLayer(`${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 19, maxZoom: 20, attribution: ESRI_ATTR }),
          L.tileLayer(`${ESRI}/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 19, maxZoom: 20, opacity: 0.9 }),
          L.tileLayer(`${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`, { maxNativeZoom: 19, maxZoom: 20 }),
        ],
        mapa: [
          L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
            maxZoom: 20,
            subdomains: "abcd",
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
          }),
        ],
      };
      map.on("click", (e: any) => {
        if (editable) onPickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
      if (!scrollZoom) {
        map.on("focus", () => map.scrollWheelZoom.enable());
        map.on("blur", () => map.scrollWheelZoom.disable());
      }
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      let saved: Base = "satelite";
      try {
        if (localStorage.getItem(BASE_KEY) === "mapa") saved = "mapa";
      } catch {}
      setBase(saved);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // camada de fundo
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map) return;
    for (const key of ["satelite", "mapa"] as Base[]) {
      for (const layer of baseLayersRef.current[key]) {
        if (key === base) layer.addTo(map);
        else map.removeLayer(layer);
      }
    }
    try {
      localStorage.setItem(BASE_KEY, base);
    } catch {}
  }, [base, ready]);

  function draw() {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    layerRef.current.clearLayers();
    markerRefs.current = {};
    const points: Array<[number, number]> = [];
    for (const m of markers) {
      points.push([m.lat, m.lng]);
      const size = editable ? 34 : 26;
      const icon = L.divIcon({
        className: "",
        html: pinHtml(m.color, size),
        iconSize: [size, Math.round(size * 1.33)],
        iconAnchor: [size / 2, Math.round(size * 1.33)],
        popupAnchor: [0, -Math.round(size * 1.2)],
        tooltipAnchor: [size / 2, -Math.round(size * 0.8)],
      });
      const mk = L.marker([m.lat, m.lng], { icon, draggable: !!editable, title: m.title, riseOnHover: true }).addTo(layerRef.current);
      if (editable) {
        mk.on("dragend", () => {
          const p = mk.getLatLng();
          onPickRef.current?.({ lat: p.lat, lng: p.lng });
        });
      } else {
        mk.bindTooltip(m.title, showLabels ? { permanent: true, direction: "right", className: "map-pin-label" } : { direction: "top" });
        if (m.popupHtml) mk.bindPopup(m.popupHtml, { minWidth: 230 });
      }
      markerRefs.current[m.id] = mk;
    }
    if (points.length === 1) map.setView(points[0], editable ? Math.max(map.getZoom(), zoomWhenSingle) : zoomWhenSingle);
    else if (points.length > 1) map.fitBounds(points, { padding: [50, 50], maxZoom: 15 });
  }

  // redesenha quando os marcadores mudam
  useEffect(() => {
    if (ready) draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, JSON.stringify(markers.map((m) => [m.id, m.lat, m.lng, m.color, m.popupHtml, m.title]))]);

  // foco em um alfinete
  useEffect(() => {
    const mk = focusId ? markerRefs.current[focusId.split(":")[0]] : null;
    if (!mk || !mapRef.current) return;
    mapRef.current.flyTo(mk.getLatLng(), Math.max(mapRef.current.getZoom(), 16), { duration: 0.8 });
    setTimeout(() => mk.openPopup?.(), 850);
  }, [focusId]);

  // corrige o tamanho quando o contêiner muda (ex.: expandir em tela cheia)
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => mapRef.current?.invalidateSize());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={className} style={{ position: className?.includes("absolute") ? "absolute" : "relative" }}>
      <div ref={ref} className="h-full w-full" style={{ zIndex: 0 }} />
      <div className="absolute right-2 top-2 z-[500] flex overflow-hidden rounded-lg bg-white text-xs font-semibold shadow-md ring-1 ring-black/10">
        {(["satelite", "mapa"] as Base[]).map((b) => (
          <button
            key={b}
            type="button"
            onClick={() => setBase(b)}
            aria-pressed={base === b}
            className={base === b ? "bg-navy px-3 py-2 text-white" : "px-3 py-2 text-slate-700 hover:bg-slate-100"}
          >
            {b === "satelite" ? "Satélite" : "Mapa"}
          </button>
        ))}
      </div>
    </div>
  );
}
