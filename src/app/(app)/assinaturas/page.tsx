import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { SubscriptionsAdmin } from "@/components/billing/SubscriptionsAdmin";

export const dynamic = "force-dynamic";

export default async function AssinaturasPage() {
  const session = await getSession();
  if (session?.role !== "ADMIN_MASTER") redirect("/dashboard");
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Assinaturas do EngeServ Monitor</h1>
        <p className="mt-1 text-sm text-slate-500">
          Cobrança mensal do portal do cliente pelo Asaas (Pix, boleto ou cartão). Atrasou além da carência, o portal bloqueia sozinho; pagou, libera sozinho.
        </p>
      </div>
      <SubscriptionsAdmin />
    </div>
  );
}
