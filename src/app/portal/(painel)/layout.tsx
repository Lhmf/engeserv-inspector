import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalClient, getPortalEquipments } from "@/lib/portal-data";
import { PortalShell } from "@/components/portal/PortalShell";
import { BillingBanner, BlockedScreen } from "@/components/portal/BillingNotice";
import { getPortalAccess } from "@/lib/subscription";

export const dynamic = "force-dynamic";

export default async function PainelLayout({ children }: { children: ReactNode }) {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const [client, access] = await Promise.all([getPortalClient(session.clientId), getPortalAccess(session.clientId)]);
  if (!client) redirect("/portal/login");
  // Assinatura em atraso além da carência (ou cancelada): nada do portal, só a tela para pagar.
  if (!access.allowed) return <BlockedScreen access={access} clientName={client.tradeName || client.companyName} />;
  const equipments = await getPortalEquipments(session.clientId);
  const alerts = equipments.filter((e) => e.status === "VENCIDO" || e.status === "PROXIMO").length;
  const place = [client.city, client.state].filter(Boolean).join(" / ") || null;
  return (
    <PortalShell client={{ name: client.tradeName || client.companyName, logoUrl: client.logoUrl, place }} alerts={alerts} billing={access.state !== "SEM_ASSINATURA"}>
      <BillingBanner access={access} />
      {children}
    </PortalShell>
  );
}
