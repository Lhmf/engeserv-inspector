import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { expandMapsLink, geocode, suggest } from "@/lib/geocode";
import { parseCoordinates } from "@/components/map/geo";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Cache curto em memória: a busca em cascata pode levar alguns segundos.
const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 1000 * 60 * 60;

/**
 * GET /api/geocode?q=...            busca completa (botão Localizar)
 * GET /api/geocode?q=...&suggest=1  sugestões enquanto digita
 * Links do Google Maps (inclusive maps.app.goo.gl) e coordenadas também valem.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") || "").trim().slice(0, 300);
  const isSuggest = sp.get("suggest") === "1";
  if (q.length < 3) return NextResponse.json({ results: [] });

  const key = `${isSuggest ? "s" : "g"}:${q.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.body);

  let body: unknown;
  // link do Google Maps / coordenadas
  if (/^https?:\/\//i.test(q)) {
    const direct = parseCoordinates(q);
    const expanded = direct ? null : await expandMapsLink(q);
    const coords = direct || (expanded ? parseCoordinates(expanded) : null);
    if (coords) {
      body = { results: [{ ...coords, label: "Ponto do link do mapa", precision: "endereco", source: "link" }] };
    } else {
      // links de busca (/maps/place/Nome+do+lugar) sem coordenadas: usa o texto
      const place = expanded?.match(/\/maps\/(?:place|search)\/([^/@?]+)/)?.[1];
      body = place
        ? { results: (await geocode(decodeURIComponent(place.replace(/\+/g, " ")))).results }
        : { results: [], error: "Não consegui ler esse link. Abra o local no Google Maps e copie o link do navegador ou as coordenadas." };
    }
  } else {
    const coords = parseCoordinates(q);
    if (coords) body = { results: [{ ...coords, label: `${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`, precision: "endereco", source: "coordenadas" }] };
    else if (isSuggest) body = { results: await suggest(q) };
    else {
      const r = await geocode(q);
      body = { results: r.results, tried: r.tried };
    }
  }

  // Não guarda resultado vazio: pode ter sido lentidão momentânea do provedor.
  if ((body as { results?: unknown[] }).results?.length) {
    if (cache.size > 500) cache.clear();
    cache.set(key, { at: Date.now(), body });
  }
  return NextResponse.json(body);
}
