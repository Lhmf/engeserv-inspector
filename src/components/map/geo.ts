/**
 * Localização de clientes: lê coordenadas digitadas ou coladas de um link do
 * Google Maps / OpenStreetMap e busca um endereço (geocodificação) no
 * OpenStreetMap (Nominatim), direto do navegador.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/** "-23.55, -46.63", "-23,55 -46,63" ou links do Google Maps/OSM. */
export function parseCoordinates(input: string): LatLng | null {
  const text = input.trim();
  if (!text) return null;
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // google: ...!3dLAT!4dLNG
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/, // google: /@LAT,LNG,15z
    /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
    /[?&]mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/, // openstreetmap
    /#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m && valid(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  // Coordenadas soltas: ponto decimal com vírgula entre elas, ou vírgula decimal com espaço/; entre elas.
  const plain =
    text.match(/^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/) ||
    text.match(/^(-?\d{1,2},\d+)\s*[;\s]\s*(-?\d{1,3},\d+)$/);
  if (plain) {
    const lat = Number(plain[1].replace(",", "."));
    const lng = Number(plain[2].replace(",", "."));
    if (valid(lat, lng)) return { lat, lng };
  }
  return null;
}

export interface GeocodeResult extends LatLng {
  label: string;
}

export async function geocodeAddress(query: string): Promise<GeocodeResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=br&accept-language=pt-BR&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Serviço de busca de endereço indisponível. Tente colar as coordenadas ou um link do Google Maps.");
  const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  return data.map((d) => ({ lat: Number(d.lat), lng: Number(d.lon), label: d.display_name }));
}

/** Centro do Brasil, para mapas sem nenhum ponto. */
export const BRAZIL_CENTER: LatLng = { lat: -15.78, lng: -47.93 };
