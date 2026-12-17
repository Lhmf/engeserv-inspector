"use client";

/**
 * Ações de aprovação usadas na central de aprovações e na tela da inspeção.
 * Aprovar = mudar a inspeção para APROVADA e já gerar o laudo (rascunho),
 * para o aprovador ir direto revisar o documento.
 */

export interface GenerateResult {
  ok: boolean;
  reportId?: string;
  error?: string;
  missingFields?: string[];
  editUrl?: string;
}

export async function generateReport(inspectionId: string): Promise<GenerateResult> {
  const res = await fetch("/api/reports/pipeline", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionId, options: {} }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      error: data.error || "Não foi possível gerar o laudo.",
      missingFields: (data.missingFields || []).map((f: any) => (typeof f === "string" ? f : f.label || f.field)),
      editUrl: data.editUrl,
    };
  }
  return { ok: true, reportId: data.technicalReportId || data.reportId };
}

export async function setInspectionStatus(inspectionId: string, status: string, rejectionReason?: string) {
  const res = await fetch(`/api/inspections/${inspectionId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rejectionReason ? { status, rejectionReason } : { status }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Não foi possível alterar o status.");
  return data.inspection;
}

/** Aprova e gera o laudo. A aprovação vale mesmo se a geração falhar. */
export async function approveAndGenerate(inspectionId: string): Promise<GenerateResult> {
  await setInspectionStatus(inspectionId, "APROVADA");
  return generateReport(inspectionId);
}

/** Pede o motivo e rejeita. Retorna false se o usuário cancelar. */
export async function rejectWithPrompt(inspectionId: string): Promise<boolean> {
  const reason = window.prompt("Motivo da rejeição (o inspetor verá esta mensagem):");
  if (reason === null) return false;
  if (!reason.trim()) {
    alert("Informe o motivo da rejeição.");
    return false;
  }
  await setInspectionStatus(inspectionId, "REJEITADA", reason.trim());
  return true;
}

/** Contagem de pendências (menu lateral e sino), com cache curto. */
let cache: { at: number; promise: Promise<any> } | null = null;
export function fetchApprovals(force = false): Promise<any> {
  if (!force && cache && Date.now() - cache.at < 15000) return cache.promise;
  const promise = fetch("/api/approvals")
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  cache = { at: Date.now(), promise };
  return promise;
}
