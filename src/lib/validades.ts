/**
 * Validades — cálculo de próxima inspeção e status de validade.
 *
 * Regras:
 * - Próxima data = última inspeção APROVADA (approvedAt) + periodicityMonths do equipamento
 * - Sem uma das duas informações → "sem data definida"
 * - Status: VENCIDO / PRÓXIMO / OK com janela configurável
 * - NÃO deriva periodicidade da categoria NR-13 (guarda a decisão manual do engenheiro)
 */

export type ValidadeStatus = "VENCIDO" | "PROXIMO" | "OK" | "SEM_DATA";

export interface ValidadeInfo {
  equipmentId: string;
  equipmentTag: string;
  equipmentType: string;
  clientId?: string;
  clientName: string;
  lastApprovedAt: Date | null;
  periodicityMonths: number | null;
  nextDueDate: Date | null;
  status: ValidadeStatus;
}

/**
 * Calcula a próxima data de vencimento.
 */
export function calcularProximaData(
  lastApprovedAt: Date | null,
  periodicityMonths: number | null
): Date | null {
  if (!lastApprovedAt || !periodicityMonths) return null;
  const next = new Date(lastApprovedAt);
  next.setMonth(next.getMonth() + periodicityMonths);
  return next;
}

/**
 * Define a janela de "próximo vencimento" em dias (default 30).
 */
const DEFAULT_PROXIMO_WINDOW_DAYS = 30;

/**
 * Retorna o status de validade com base na data de vencimento.
 */
export function getValidadeStatus(
  nextDueDate: Date | null,
  proximoWindowDays: number = DEFAULT_PROXIMO_WINDOW_DAYS
): ValidadeStatus {
  if (!nextDueDate) return "SEM_DATA";

  const now = new Date();
  const diffMs = nextDueDate.getTime() - now.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  if (diffDays < 0) return "VENCIDO";
  if (diffDays <= proximoWindowDays) return "PROXIMO";
  return "OK";
}

/**
 * Monta o objeto ValidadeInfo completo.
 */
export function buildValidadeInfo(params: {
  equipmentId: string;
  equipmentTag: string;
  equipmentType: string;
  clientId?: string;
  clientName: string;
  lastApprovedAt: Date | null;
  periodicityMonths: number | null;
}): ValidadeInfo {
  const nextDueDate = calcularProximaData(params.lastApprovedAt, params.periodicityMonths);
  return {
    ...params,
    clientId: params.clientId,
    lastApprovedAt: params.lastApprovedAt,
    periodicityMonths: params.periodicityMonths,
    nextDueDate,
    status: getValidadeStatus(nextDueDate),
  };
}

/**
 * Ordena lista de validades por vencimento mais próximo.
 */
export function ordenarPorVencimento(validades: ValidadeInfo[]): ValidadeInfo[] {
  return [...validades].sort((a, b) => {
    // SEM_DATA vai pro final
    if (!a.nextDueDate && !b.nextDueDate) return 0;
    if (!a.nextDueDate) return 1;
    if (!b.nextDueDate) return -1;
    return a.nextDueDate.getTime() - b.nextDueDate.getTime();
  });
}

/**
 * Dias restantes até o vencimento (arredondamento para cima, alinhado com
 * getValidadeStatus). Fonte única para /api/portal/equipamentos e
 * /api/portal/frentes/[id] — evita drift de arredondamento entre rotas.
 */
export function diasRestantesAte(nextDueDate: Date | null): number | null {
  if (!nextDueDate) return null;
  return Math.ceil((nextDueDate.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
}


/**
 * Laudos técnicos importados na biblioteca (laudos antigos, feitos fora do
 * app). Entram nas validades junto com os laudos aprovados no app: vale o
 * laudo mais recente. O vencimento é o informado no documento ("próxima
 * inspeção"); sem ele, data do laudo + periodicidade.
 */
export type LibraryLaudo = {
  id: string;
  originalName: string;
  url: string;
  documentDate: Date | null;
  validUntil: Date | null;
};

/** Trecho de include do Prisma para trazer os laudos da biblioteca do vaso. */
export const LIBRARY_LAUDOS_INCLUDE = {
  where: { type: "LAUDO" as const, OR: [{ documentDate: { not: null } }, { validUntil: { not: null } }] },
  select: { id: true, originalName: true, url: true, documentDate: true, validUntil: true },
};

export type ResolvedLaudo = {
  lastApprovedAt: Date | null;
  nextDueDate: Date | null;
  source: "APP" | "BIBLIOTECA" | null;
  libraryLaudo: LibraryLaudo | null;
};

function addMonths(d: Date, months: number) {
  const n = new Date(d);
  n.setMonth(n.getMonth() + months);
  return n;
}

export function resolveLaudoVigente(
  approvedAt: Date | null | undefined,
  libraryLaudos: LibraryLaudo[] | null | undefined,
  periodicityMonths = 12,
): ResolvedLaudo {
  let best: ResolvedLaudo = approvedAt
    ? { lastApprovedAt: approvedAt, nextDueDate: addMonths(approvedAt, periodicityMonths), source: "APP", libraryLaudo: null }
    : { lastApprovedAt: null, nextDueDate: null, source: null, libraryLaudo: null };
  for (const l of libraryLaudos || []) {
    const date = l.documentDate || (l.validUntil ? addMonths(l.validUntil, -periodicityMonths) : null);
    if (!date) continue;
    if (best.lastApprovedAt && best.lastApprovedAt.getTime() >= date.getTime()) continue;
    best = {
      lastApprovedAt: date,
      nextDueDate: l.validUntil || addMonths(date, periodicityMonths),
      source: "BIBLIOTECA",
      libraryLaudo: l,
    };
  }
  return best;
}

/** Monta ValidadeInfo a partir do laudo vigente (app ou biblioteca). */
export function buildValidadeInfoFromLaudo(
  params: Omit<Parameters<typeof buildValidadeInfo>[0], "lastApprovedAt" | "periodicityMonths">,
  laudo: ResolvedLaudo,
  periodicityMonths = 12,
): ValidadeInfo {
  return {
    ...params,
    lastApprovedAt: laudo.lastApprovedAt,
    periodicityMonths,
    nextDueDate: laudo.nextDueDate,
    status: getValidadeStatus(laudo.nextDueDate),
  };
}
