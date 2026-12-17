/**
 * Medições mínimas de campo para enviar a inspeção para aprovação.
 *
 * Numeração igual ao mapa de medição do laudo (página 10):
 *   casco  = PM-01 a PM-10
 *   tampos = PM-11 a PM-18 (superior 11-14, inferior 15-18)
 * Exige pelo menos 5 pontos medidos no casco e 4 nos tampos.
 */
export const MIN_BODY_POINTS = 5;
export const MIN_HEAD_POINTS = 4;

export function pointNumber(point: string): number | null {
  const match = String(point ?? "").trim().match(/(\d{1,2})\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 18 ? n : null;
}

/** Lista o que falta (texto para o usuário); vazia quando está tudo certo. */
export function missingRequiredFieldMeasurementPoints(points: Iterable<string>): string[] {
  const numbers = new Set<number>();
  for (const point of points) {
    const n = pointNumber(point);
    if (n !== null) numbers.add(n);
  }
  const body = Array.from(numbers).filter((n) => n <= 10).length;
  const heads = Array.from(numbers).filter((n) => n >= 11).length;
  const missing: string[] = [];
  if (body < MIN_BODY_POINTS) missing.push(`Casco: faltam ${MIN_BODY_POINTS - body} ponto(s) (PM-01 a PM-10)`);
  if (heads < MIN_HEAD_POINTS) missing.push(`Tampos: faltam ${MIN_HEAD_POINTS - heads} ponto(s) (PM-11 a PM-18)`);
  return missing;
}
