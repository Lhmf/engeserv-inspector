"use client";

/**
 * Mapa (Leaflet + OpenStreetMap/CARTO) carregado só no navegador.
 * Marcadores são círculos coloridos (sem imagens), com popup em HTML.
 */

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import { BRAZIL_CENTER, type LatLng } from "./geo";

export interface MapMarker extends LatLng {
  id: string;
  color: string;
  title: string;
  popupHtml?: string;
}

export function LeafletMap({
  markers,
  className,
  editable,
  onPick,
  zoomWhenSingle = 14,
}: {
  markers: MapMarker[];
  className?: string;
  /** Clique no mapa ou arraste o marcador para escolher o ponto. */
  editable?: boolean;
  onPick?: (p: LatLng) => void;
  zoomWhenSingle?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const layerRef = useRef<any>(null);
  const LRef = useRef<any>(null);
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  // cria o mapa uma vez
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !ref.current || mapRef.current) return;
      LRef.current = L;
      const map = L.map(ref.current, { scrollWheelZoom: false, attributionControl: true }).setView(
        [BRAZIL_CENTER.lat, BRAZIL_CENTER.lng],
        4
      );
      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
        subdomains: "abcd",
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>',
      }).addTo(map);
      map.on("click", (e: any) => {
        if (editable) onPickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
      map.on("focus", () => map.scrollWheelZoom.enable());
      map.on("blur", () => map.scrollWheelZoom.disable());
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      draw();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const L = LRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    layerRef.current.clearLayers();
    const points: Array<[number, number]> = [];
    for (const m of markers) {
      points.push([m.lat, m.lng]);
      if (editable) {
        const icon = L.divIcon({
          className: "",
          html: `<div style="width:22px;height:22px;border-radius:50%;background:${m.color};border:3px solid #fff;box-shadow:0 1px 6px rgba(0,0,0,.45)"></div>`,
          iconSize: [22, 22],
          iconAnchor: [11, 11],
        });
        const mk = L.marker([m.lat, m.lng], { icon, draggable: true, title: m.title }).addTo(layerRef.current);
        mk.on("dragend", () => {
          const p = mk.getLatLng();
          onPickRef.current?.({ lat: p.lat, lng: p.lng });
        });
      } else {
        const mk = L.circleMarker([m.lat, m.lng], {
          radius: 9,
          color: "#ffffff",
          weight: 2,
          fillColor: m.color,
          fillOpacity: 0.95,
        }).addTo(layerRef.current);
        mk.bindTooltip(m.title, { direction: "top", offset: [0, -8] });
        if (m.popupHtml) mk.bindPopup(m.popupHtml, { minWidth: 220 });
      }
    }
    if (points.length === 1) map.setView(points[0], editable ? Math.max(map.getZoom(), zoomWhenSingle) : zoomWhenSingle);
    else if (points.length > 1) map.fitBounds(points, { padding: [40, 40], maxZoom: 13 });
  }

  // redesenha quando os marcadores mudam
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(markers.map((m) => [m.id, m.lat, m.lng, m.color, m.popupHtml]))]);

  // corrige o tamanho quando o contêiner muda (ex.: expandir em tela cheia)
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(() => mapRef.current?.invalidateSize());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  return <div ref={ref} className={className} style={{ zIndex: 0 }} />;
}
