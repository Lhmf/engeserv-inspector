import { redirect } from "next/navigation";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalEquipments } from "@/lib/portal-data";
import { PageHeader } from "@/components/portal/kit";
import { EquipmentGrid } from "@/components/portal/EquipmentGrid";

export const dynamic = "force-dynamic";

export default async function PortalEquipamentos({ searchParams }: { searchParams: { status?: string } }) {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const equipments = await getPortalEquipments(session.clientId);
  return (
    <>
      <PageHeader
        eyebrow="Monitoramento"
        title="Equipamentos"
        description="Situação de cada equipamento: validade do laudo, prazo restante e documentos disponíveis."
      />
      <EquipmentGrid equipments={equipments} initialStatus={searchParams.status} />
    </>
  );
}
