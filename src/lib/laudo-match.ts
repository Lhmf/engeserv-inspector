import { despace } from "@/lib/laudo-extract";
/**
 * Descobre a que vaso um laudo/ART/prontuário se refere analisando o CONTEÚDO
 * do PDF (não só o título): todas as TAGs que aparecem (cabeçalho, identificação,
 * texto), números de série e o nome do arquivo, comparados com a TAG e o nº de
 * série de cada vaso do cliente. Funciona no servidor e no navegador.
 */

export type Identifiers = { tags: string[]; serials: string[]; fileName: string };
export type MatchEquipment = { id: string; tag: string; serialNumber?: string | null };
export type MatchResult = {
  equipmentId: string | null;
  tag: string | null;
  score: number;
  confident: boolean;
  reason: string;
};

export const compact = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const uniq = (xs: string[]) => Array.from(new Set(xs.filter(Boolean)));
// Palavras que costumam vir coladas depois da TAG e não fazem parte dela.
const STOP = /\s+(?:FABRICANTE|FLUIDO|S[ÉE]RIE|N[º°O]|ANO|LOCAL|CATEGORIA|CLASSE|DATA|CLIENTE|PRESS[ÃA]O|EQUIPAMENTO|MODELO)\b.*$/i;

/** Corta palavras coladas depois da TAG: partes separadas por espaço só entram se têm número ou são curtas (CB, PRO). */
function cleanTag(raw: string) {
  const parts = raw.trim().split(/ +/);
  const kept: string[] = [];
  for (const [i, p] of parts.entries()) {
    const word = p.replace(/[\-\/.]/g, "");
    if (i > 0 && word && !/\d/.test(word) && word.length > 3) break;
    kept.push(p);
  }
  return kept.join(" ").trim().replace(/[ .,;:\-\/]+$/, "");
}

/** TAGs e números de série que aparecem no texto do documento. */
export function extractIdentifiers(text: string, fileName = ""): Identifiers {
  const a = extractOnce(text, fileName);
  const b = extractOnce(despace(text), fileName);
  return { tags: uniq([...a.tags, ...b.tags]).slice(0, 30), serials: uniq([...a.serials, ...b.serials]).slice(0, 10), fileName };
}

function extractOnce(text: string, fileName: string): Identifiers {
  const t = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").slice(0, 60_000);
  const tags: string[] = [];
  const tagRe = /\bTAG\b *(?:N[º°o.]*)? *[:\-–]? *([A-Z0-9][A-Z0-9_]*(?:(?: ?[\-\/.] ?| )[A-Z0-9][A-Z0-9_]*){0,5})/gi;
  for (const m of Array.from(t.matchAll(tagRe))) {
    const v = cleanTag(m[1].split("\n")[0].replace(STOP, ""));
    // TAG tem pelo menos um número (evita “TAG do equipamento”).
    if (compact(v).length >= 2 && /\d/.test(v)) tags.push(v.toUpperCase());
  }
  const idRe = /(?:IDENTIFICA[ÇC][ÃA]O(?:\s+DO\s+(?:VASO|EQUIPAMENTO))?|N[º°o.]*\s*DE\s+IDENTIFICA[ÇC][ÃA]O)\s*[:\-–]\s*([A-Z0-9][A-Z0-9\-\/. ]{1,24})/gi;
  for (const m of Array.from(t.matchAll(idRe))) tags.push(m[1].split("\n")[0].replace(STOP, "").trim().toUpperCase());

  const serials: string[] = [];
  const serialRe = /(?:N[º°o.]*\s*(?:DE\s+)?S[ÉE]RIE|N[ÚU]MERO\s+DE\s+S[ÉE]RIE|\bS[ÉE]RIE)\s*[:\-–]?\s*([A-Z0-9][A-Z0-9\-\/.]{2,24})/gi;
  for (const m of Array.from(t.matchAll(serialRe))) {
    const v = m[1].replace(/[.,;:\-]+$/, "");
    if (/\d{3,}/.test(v)) serials.push(v.toUpperCase());
  }
  return { tags: uniq(tags).slice(0, 30), serials: uniq(serials).slice(0, 10), fileName };
}

/**
 * Escolhe o vaso. Pontos: TAG idêntica 100 · nº de série idêntico 95 ·
 * uma TAG contém a outra 70 · TAG do vaso no nome do arquivo 55 ·
 * série do vaso no texto 50. Só liga sozinho quando o melhor é claro.
 */
export function matchEquipment(ids: Identifiers, equipments: MatchEquipment[], fullText = ""): MatchResult {
  const tagKeys = uniq(ids.tags.map(compact)).filter((k) => k.length >= 2);
  const serialKeys = uniq(ids.serials.map(compact)).filter((k) => k.length >= 3);
  const file = compact(ids.fileName.replace(/\.[a-z0-9]+$/i, ""));
  const body = compact(fullText.slice(0, 30_000));
  const scored: { eq: MatchEquipment; score: number; reason: string }[] = [];

  for (const eq of equipments) {
    const tag = compact(eq.tag);
    const serial = eq.serialNumber ? compact(eq.serialNumber) : "";
    let score = 0;
    let reason = "";
    const bump = (s: number, r: string) => {
      if (s > score) {
        score = s;
        reason = r;
      }
    };
    if (tag && tagKeys.includes(tag)) bump(100, `TAG ${eq.tag} no laudo`);
    if (serial.length >= 3 && serialKeys.includes(serial)) bump(95, `nº de série ${eq.serialNumber} no laudo`);
    if (tag.length >= 4) {
      for (const k of tagKeys) {
        if (k.length >= 4 && (k.includes(tag) || tag.includes(k))) bump(70 + Math.min(tag.length, k.length) / 10, `TAG do laudo “${k}” ≈ ${eq.tag}`);
      }
    }
    if (tag.length >= 4 && file.includes(tag)) bump(55, `TAG ${eq.tag} no nome do arquivo`);
    if (serial.length >= 5 && body.includes(serial)) bump(50, `nº de série ${eq.serialNumber} no texto`);
    if (score > 0) scored.push({ eq, score: score + tag.length / 1000, reason });
  }

  scored.sort((a, b) => b.score - a.score);
  const [best, second] = scored;
  if (!best) return { equipmentId: null, tag: null, score: 0, confident: false, reason: "Nenhuma TAG ou série do laudo bate com os vasos do cliente." };
  const gap = second ? best.score - second.score : best.score;
  // Empate por “TAG contida”: vence a mais específica (PR-264 ganha de PR-26).
  const moreSpecific = !!second && compact(best.eq.tag).length > compact(second.eq.tag).length && compact(best.eq.tag).includes(compact(second.eq.tag));
  const confident = best.score >= 95 ? !second || second.score < 95 : best.score >= 70 ? gap >= 10 || (moreSpecific && second.score < 95) : false;
  return { equipmentId: best.eq.id, tag: best.eq.tag, score: Math.round(best.score), confident, reason: best.reason };
}
