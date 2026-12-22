/**
 * Cliente da API do Asaas (cobrança recorrente: Pix, boleto e cartão).
 *
 * Variáveis na Vercel:
 *   ASAAS_API_KEY        chave de API da conta Asaas (Integrações → Chave de API)
 *   ASAAS_ENV            "production" ou "sandbox" (padrão: sandbox, para testar sem cobrar)
 *   ASAAS_WEBHOOK_TOKEN  token que o Asaas envia no cabeçalho asaas-access-token do webhook
 */

export type AsaasBillingType = "UNDEFINED" | "PIX" | "BOLETO" | "CREDIT_CARD";

export type AsaasPayment = {
  id: string;
  subscription?: string | null;
  customer?: string;
  status: string;
  value: number;
  billingType?: string;
  dueDate: string;
  paymentDate?: string | null;
  clientPaymentDate?: string | null;
  confirmedDate?: string | null;
  invoiceUrl?: string | null;
  externalReference?: string | null;
  deleted?: boolean;
};

export function asaasEnv(): "production" | "sandbox" {
  return (process.env.ASAAS_ENV || "").trim().toLowerCase() === "production" ? "production" : "sandbox";
}

export function asaasConfigured(): boolean {
  return Boolean(process.env.ASAAS_API_KEY?.trim());
}

function baseUrl() {
  return asaasEnv() === "production" ? "https://api.asaas.com/v3" : "https://api-sandbox.asaas.com/v3";
}

export class AsaasError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const key = process.env.ASAAS_API_KEY?.trim();
  if (!key) throw new AsaasError("Asaas não configurado (falta ASAAS_API_KEY na Vercel).", 503);
  const res = await fetch(`${baseUrl()}${path}`, {
    method,
    headers: { "Content-Type": "application/json", access_token: key, "User-Agent": "EngeServ-Monitor" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const detail = data?.errors?.map((e: { description?: string }) => e.description).filter(Boolean).join(" ") || text.slice(0, 200);
    throw new AsaasError(`Asaas respondeu ${res.status}: ${detail || "erro"}`, res.status);
  }
  return data as T;
}

const onlyDigits = (v?: string | null) => (v || "").replace(/\D/g, "");

export async function createCustomer(c: { name: string; cpfCnpj?: string | null; email?: string | null; phone?: string | null; externalReference: string }) {
  return call<{ id: string }>("POST", "/customers", {
    name: c.name,
    cpfCnpj: onlyDigits(c.cpfCnpj) || undefined,
    email: c.email || undefined,
    mobilePhone: onlyDigits(c.phone) || undefined,
    externalReference: c.externalReference,
    notificationDisabled: false,
  });
}

export async function createSubscription(s: {
  customer: string;
  billingType: AsaasBillingType;
  valueCents: number;
  nextDueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string;
}) {
  return call<{ id: string; nextDueDate: string; status: string }>("POST", "/subscriptions", {
    customer: s.customer,
    billingType: s.billingType,
    value: s.valueCents / 100,
    nextDueDate: s.nextDueDate,
    cycle: "MONTHLY",
    description: s.description,
    externalReference: s.externalReference,
  });
}

export async function updateSubscription(id: string, patch: { valueCents?: number; billingType?: AsaasBillingType }) {
  return call<{ id: string }>("POST", `/subscriptions/${id}`, {
    ...(patch.valueCents !== undefined ? { value: patch.valueCents / 100, updatePendingPayments: true } : {}),
    ...(patch.billingType ? { billingType: patch.billingType, updatePendingPayments: true } : {}),
  });
}

export async function cancelSubscription(id: string) {
  return call<{ deleted: boolean }>("DELETE", `/subscriptions/${id}`);
}

export async function getSubscription(id: string) {
  return call<{ id: string; status: string; nextDueDate: string; deleted?: boolean }>("GET", `/subscriptions/${id}`);
}

export async function listSubscriptionPayments(id: string) {
  const out: AsaasPayment[] = [];
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = await call<{ data: AsaasPayment[]; hasMore: boolean }>("GET", `/subscriptions/${id}/payments?limit=100&offset=${offset}`);
    out.push(...(page.data || []));
    if (!page.hasMore) break;
  }
  return out;
}
