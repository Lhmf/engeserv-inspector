import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import EquipmentForm from "../../EquipmentForm";

export default async function EditarEquipamentoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: { doc?: string } }) {
  const session = await getSession();
  if (!session) return null;

  const { id } = await params;
  const equipment = await prisma.equipment.findUnique({
    where: { id },
    include: { client: { select: { companyName: true } } },
  });
  if (!equipment) notFound();

  const { client, ...data } = equipment;
  return (
    <EquipmentForm
      mode="edit"
      clientName={client.companyName}
      equipment={JSON.parse(JSON.stringify(data))}
      initialDocId={searchParams.doc}
    />
  );
}
