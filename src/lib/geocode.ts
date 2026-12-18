/**
 * Geocodificação de endereços brasileiros (somente servidor).
 *
 * O endereço digitado no Brasil costuma vir com abreviações ("Av.", "R.",
 * "Rod."), bairro, "Cidade/UF", CEP e "km", e o OpenStreetMap não acha nada
 * com a frase inteira. Aqui o texto é normalizado e tentado em cascata, do
 * mais preciso ao menos preciso, e cada resultado diz a precisão obtida.
 *
 * Provedores (gratuitos): Nominatim (OSM, máx. 1 req/s), Photon (komoot,
 * também usado nas sugestões enquanto digita) e BrasilAPI/ViaCEP para CEP.
 */

export type Precision = "endereco" | "rua" | "cep" | "bairro" | "cidade";

export interface GeoResult {
  lat: number;
  lng: number;
  label: string;
  precision: Precision;
  source: string;
}

const UA = "EngeServInspector/1.0 (inspecoes NR-13)";
const BRAZIL_BBOX = "-74.1,-34,-34.7,5.4"; // minLon,minLat,maxLon,maxLat
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));

// ---------------------------------------------------------------- texto

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\b(av|avd|aven)\.?\s+/gi, "Avenida "],
  [/\br\.\s*/gi, "Rua "],
  [/\brod\.?\s+/gi, "Rodovia "],
  [/\bestr\.?\s+/gi, "Estrada "],
  [/\bal\.?\s+/gi, "Alameda "],
  [/\b(pç|pça|pca|praç)\.?\s+/gi, "Praça "],
  [/\btrav?\.?\s+/gi, "Travessa "],
  [/\bdr\.\s*/gi, "Doutor "],
  [/\beng\.\s*/gi, "Engenheiro "],
  [/\bpres\.\s*/gi, "Presidente "],
  [/\bprof\.\s*/gi, "Professor "],
  [/\bsta\.\s*/gi, "Santa "],
  [/\bsto\.\s*/gi, "Santo "],
  [/\bjd\.?\s+/gi, "Jardim "],
  [/\bvl\.?\s+/gi, "Vila "],
];

export interface ParsedAddress {
  text: string; // normalizado, sem CEP
  street: string | null; // "Avenida Brasil"
  number: string | null;
  district: string | null;
  city: string | null;
  uf: string | null;
  cep: string | null;
  km: string | null;
}

export function parseAddress(raw: string): ParsedAddress {
  let s = ` ${raw} `.replace(/\s+/g, " ");
  const cepMatch = s.match(/\b(\d{5})-?(\d{3})\b/);
  const cep = cepMatch ? cepMatch[1] + cepMatch[2] : null;
  if (cepMatch) s = s.replace(cepMatch[0], " ");
  s = s.replace(/\bCEP:?/gi, " ");
  for (const [re, to] of ABBREVIATIONS) s = s.replace(re, to);
  const kmMatch = s.match(/\bkm\.?\s*(\d+(?:[.,]\d+)?)/i);
  const km = kmMatch ? kmMatch[1].replace(",", ".") : null;
  s = s
    .replace(/\bkm\.?\s*\d+(?:[.,]\d+)?/gi, " ")
    .replace(/\b(?:n[ºo°]|número|numero)\.?\s*(?=\d)/gi, " ")
    .replace(/\b(s\/n|sn|sem número)\b/gi, " ")
    .replace(/\s+-\s+|\s*\/\s*|\s*;\s*|\s*\|\s*/g, ", ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,]+|[\s,]+$/g, "");

  const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
  // remove complementos (sala, galpão, bloco, apto, lote...)
  const clean = parts.filter((p) => !/^(sala|galp[aã]o|bloco|bl|apto?|apartamento|lote|lt|quadra|qd|andar|casa|fundos|conj\.?|conjunto)\b/i.test(p));

  let uf: string | null = null;
  let city: string | null = null;
  const last = clean[clean.length - 1];
  if (last && UFS.has(last.toUpperCase())) {
    uf = last.toUpperCase();
    clean.pop();
  } else if (last) {
    const m = last.match(/^(.*\S)\s+([A-Za-z]{2})$/);
    if (m && UFS.has(m[2].toUpperCase())) {
      uf = m[2].toUpperCase();
      clean[clean.length - 1] = m[1];
    }
  }
  if (clean.length > 1) city = clean.pop()!;

  let street: string | null = clean[0] ?? null;
  let number: string | null = null;
  if (street) {
    const m = street.match(/^(.*\D)\s+(\d+[A-Za-z]?)$/);
    if (m) {
      street = m[1].trim();
      number = m[2];
    }
  }
  let rest = clean.slice(1);
  if (!number && rest[0] && /^\d+[A-Za-z]?$/.test(rest[0])) {
    number = rest[0];
    rest = rest.slice(1);
  }
  const district = rest.length ? rest[rest.length - 1] : null;
  if (!city && !uf && clean.length === 1 && !number) {
    // só um termo: pode ser a própria cidade
    city = null;
  }
  const text = [street && number ? `${street}, ${number}` : street, district, city, uf].filter(Boolean).join(", ");
  return { text: text || s, street, number, district, city, uf, cep, km };
}

// ---------------------------------------------------------------- provedores

let lastNominatim = 0;
async function nominatimSlot() {
  const wait = lastNominatim + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatim = Date.now();
}

async function getJson(url: string, timeoutMs = 8000): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "pt-BR" }, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

function nominatimPrecision(r: any): Precision {
  const t = `${r.addresstype || ""} ${r.type || ""}`;
  if (/house|building|commercial|industrial|retail|office|company|amenity/.test(t) || r.address?.house_number) return "endereco";
  if (/road|street|residential|primary|secondary|tertiary|trunk|motorway|highway|unclassified|service/.test(t)) return "rua";
  if (/suburb|neighbourhood|quarter|hamlet|postcode/.test(t)) return "bairro";
  return "cidade";
}

async function nominatim(params: Record<string, string>): Promise<GeoResult[]> {
  await nominatimSlot();
  const qs = new URLSearchParams({ format: "jsonv2", addressdetails: "1", limit: "5", countrycodes: "br", "accept-language": "pt-BR", ...params });
  const data = await getJson(`https://nominatim.openstreetmap.org/search?${qs}`);
  if (!Array.isArray(data)) return [];
  return data.map((r) => ({
    lat: Number(r.lat),
    lng: Number(r.lon),
    label: String(r.display_name).replace(/, Região [^,]+/, "").replace(/, Brasil$/, ""),
    precision: nominatimPrecision(r),
    source: "OpenStreetMap",
  }));
}

function photonLabel(p: any) {
  const street = p.street || (p.type === "street" ? p.name : null);
  const first = street ? `${street}${p.housenumber ? `, ${p.housenumber}` : ""}` : p.name;
  return [first, p.district || p.locality, p.city, p.state].filter((x, i, a) => x && a.indexOf(x) === i).join(", ");
}

function photonPrecision(p: any): Precision {
  if (p.housenumber || p.type === "house") return "endereco";
  if (p.type === "street") return "rua";
  if (p.type === "district" || p.type === "locality") return "bairro";
  if (p.osm_key && !["place", "boundary"].includes(p.osm_key) && p.type !== "city") return "endereco"; // empresa/POI
  return "cidade";
}

export async function photon(q: string, limit = 6, near?: { lat: number; lng: number }): Promise<GeoResult[]> {
  const qs = new URLSearchParams({ q, limit: String(limit), bbox: BRAZIL_BBOX });
  if (near) {
    qs.set("lat", String(near.lat));
    qs.set("lon", String(near.lng));
  }
  const data = await getJson(`https://photon.komoot.io/api/?${qs}`, 8000);
  if (!data?.features) return [];
  return data.features
    .filter((f: any) => (f.properties?.countrycode || "BR") === "BR")
    .map((f: any) => ({
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0],
      label: photonLabel(f.properties),
      precision: photonPrecision(f.properties),
      source: "Photon",
    }));
}

async function cepLookup(cep: string): Promise<{ result: GeoResult | null; street?: string; district?: string; city?: string; uf?: string }> {
  const b = await getJson(`https://brasilapi.com.br/api/cep/v2/${cep}`);
  let street = b?.street, district = b?.neighborhood, city = b?.city, uf = b?.state;
  if (!city) {
    const v = await getJson(`https://viacep.com.br/ws/${cep}/json/`);
    if (v && !v.erro) {
      street = v.logradouro;
      district = v.bairro;
      city = v.localidade;
      uf = v.uf;
    }
  }
  const lat = Number(b?.location?.coordinates?.latitude);
  const lng = Number(b?.location?.coordinates?.longitude);
  const label = [street, district, city, uf].filter(Boolean).join(", ");
  const result = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng ? { lat, lng, label: `CEP ${cep.slice(0, 5)}-${cep.slice(5)} · ${label}`, precision: "cep" as const, source: "BrasilAPI" } : null;
  return { result, street, district, city, uf };
}

// ---------------------------------------------------------------- cascata

const ORDER: Precision[] = ["endereco", "rua", "cep", "bairro", "cidade"];

const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const STREET_TYPES = /^(rua|avenida|rodovia|estrada|alameda|praca|travessa|largo|via|viela|marginal|rod|br)\s+/;

/** Nome da rua sem o tipo ("Avenida Brasil" -> "brasil"), para conferir o resultado. */
function streetKey(street: string | null) {
  if (!street) return null;
  const k = fold(street).replace(STREET_TYPES, "").replace(/\s+/g, " ").trim();
  return k.length >= 3 ? k : null;
}

function dedupe(list: GeoResult[]) {
  const seen = new Set<string>();
  return list.filter((r) => {
    const keys = [`${r.lat.toFixed(4)},${r.lng.toFixed(4)}`, fold(r.label)];
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}

/** Busca completa (botão "Localizar"): tenta do mais preciso ao menos preciso. */
export async function geocode(raw: string): Promise<{ results: GeoResult[]; tried: string[]; parsed: ParsedAddress }> {
  const parsed = parseAddress(raw);
  const tried: string[] = [];
  const found: GeoResult[] = [];
  // Só vale como "achou" se for rua/endereço E o nome da rua bater (evita
  // devolver outra avenida do mesmo bairro).
  const matches = (r: GeoResult) => {
    const key = streetKey(parsed.street);
    return !key || fold(r.label).includes(key);
  };
  const good = () => found.some((r) => (r.precision === "endereco" || r.precision === "rua") && matches(r));

  // CEP primeiro completa cidade/rua quando o texto não tem
  let cep: Awaited<ReturnType<typeof cepLookup>> | null = null;
  if (parsed.cep) {
    cep = await cepLookup(parsed.cep);
    parsed.city ||= cep.city || null;
    parsed.uf ||= cep.uf || null;
    if (!parsed.street && cep.street) parsed.street = cep.street;
  }

  const streetNum = parsed.street ? (parsed.number ? `${parsed.street}, ${parsed.number}` : parsed.street) : null;
  const where = [parsed.city, parsed.uf].filter(Boolean).join(", ");
  const variants = [
    parsed.text,
    streetNum && where ? `${streetNum}, ${where}` : null,
  ].filter((v, i, a): v is string => !!v && a.indexOf(v) === i);

  for (const v of variants) {
    tried.push(v);
    found.push(...(await nominatim({ q: v })));
    if (good()) break;
    found.push(...(await photon(v, 5)));
    if (good()) break;
  }

  // estruturado: rua + número, cidade, estado
  if (!good() && parsed.street && parsed.city) {
    tried.push(`estruturado: ${streetNum} | ${parsed.city} | ${parsed.uf || ""}`);
    found.push(...(await nominatim({ street: streetNum!, city: parsed.city, ...(parsed.uf ? { state: parsed.uf } : {}) })));
  }

  // rodovia + km: pelo menos a rodovia na cidade
  if (!good() && parsed.street && parsed.km && where) {
    tried.push(`${parsed.street}, ${where}`);
    found.push(...(await photon(`${parsed.street} ${where}`, 5)));
  }

  if (!good() && cep?.result) found.push(cep.result);

  if (!good() && parsed.street && where && parsed.number) {
    tried.push(`${parsed.street}, ${where}`);
    found.push(...(await nominatim({ q: `${parsed.street}, ${where}` })));
  }

  if (!found.length && (parsed.district || parsed.city)) {
    const v = [parsed.district, parsed.city, parsed.uf].filter(Boolean).join(", ");
    tried.push(v);
    found.push(...(await nominatim({ q: v })));
    if (!found.length && where) found.push(...(await nominatim({ q: where })));
  }

  // Descarta ruas/endereços com outro nome; prioriza a cidade informada e a precisão.
  const city = parsed.city ? fold(parsed.city) : null;
  const results = dedupe(found)
    .filter((r) => !(r.precision === "endereco" || r.precision === "rua") || matches(r))
    .map((r, i) => ({ r, i, inCity: city ? fold(r.label).includes(city) : true }))
    .sort((a, b) => Number(b.inCity) - Number(a.inCity) || ORDER.indexOf(a.r.precision) - ORDER.indexOf(b.r.precision) || a.i - b.i)
    .map((x) => x.r)
    .slice(0, 6);
  return { results, tried, parsed };
}

/** Sugestões enquanto digita (rápido, um provedor só). */
export async function suggest(q: string, near?: { lat: number; lng: number }): Promise<GeoResult[]> {
  const parsed = parseAddress(q);
  const text = parsed.text || q;
  return dedupe(await photon(text, 6, near));
}

/** Link curto do Google Maps (maps.app.goo.gl / goo.gl/maps): segue o redirecionamento. */
export async function expandMapsLink(url: string): Promise<string | null> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (!/^(maps\.app\.goo\.gl|goo\.gl|g\.co|maps\.google\.[a-z.]+|www\.google\.[a-z.]+)$/.test(u.hostname)) return null;
  let current = u.toString();
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0" } }).catch(() => null);
    const loc = res?.headers.get("location");
    if (!loc) break;
    current = new URL(loc, current).toString();
  }
  return current;
}
