import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalClient, getPortalEquipments } from "@/lib/portal-data";
import { PortalShell } from "@/components/portal/PortalShell";

export const dynamic = "force-dynamic";

export default async function PainelLayout({ children }: { children: ReactNode }) {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const [client, equipments] = await Promise.all([getPortalClient(session.clientId), getPortalEquipments(session.clientId)]);
  if (!client) redirect("/portal/login");
  const alerts = equipments.filter((e) => e.status === "VENCIDO" || e.status === "PROXIMO").length;
  const place = [client.city, client.state].filter(Boolean).join(" / ") || null;
  return (
    <PortalShell client={{ name: client.tradeName || client.companyName, logoUrl: client.logoUrl, place }} alerts={alerts}>
      {children}
    </PortalShell>
  );
}
