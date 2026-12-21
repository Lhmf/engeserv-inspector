import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { isClientLogoDocument } from "@/lib/client-logo";
import { DocumentLibrary } from "@/components/library/DocumentLibrary";
import { LIBRARY_DOCUMENT_INCLUDE, toLibraryDocument } from "@/lib/library-serialize";

export const dynamic = "force-dynamic";

export default async function BibliotecaPage({ searchParams }: { searchParams: { cliente?: string; equipamento?: string } }) {
  const session = await getSession();
  const [clients, documents] = await Promise.all([
    prisma.client.findMany({
      where: { active: true },
      orderBy: { companyName: "asc" },
      select: {
        id: true,
        companyName: true,
        sites: { select: { id: true, name: true }, orderBy: { name: "asc" } },
        equipments: { where: { active: true }, select: { id: true, tag: true }, orderBy: { tag: "asc" } },
      },
    }),
    prisma.clientDocument.findMany({
      where: { client: { active: true }, NOT: { originalName: { startsWith: "[LOGO] " } } },
      include: { ...LIBRARY_DOCUMENT_INCLUDE, client: { select: { id: true, companyName: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const equipmentsByClient = Object.fromEntries(clients.map((c) => [c.id, c.equipments]));
  const sitesByClient = Object.fromEntries(clients.map((c) => [c.id, c.sites]));
  let initialClientId = searchParams.cliente && clients.some((c) => c.id === searchParams.cliente) ? searchParams.cliente : undefined;
  const initialEquipmentId = searchParams.equipamento
    ? clients.find((c) => c.equipments.some((e) => e.id === searchParams.equipamento))?.id
    : undefined;
  if (initialEquipmentId) initialClientId = initialEquipmentId;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-800">Biblioteca</h1>
        <p className="mt-1 text-sm text-slate-500">Todos os arquivos dos clientes num só lugar: laudos antigos, prontuários, ARTs, certificados, projetos e fotos.</p>
      </div>
      <DocumentLibrary
        title="Todos os documentos"
        documents={documents.filter((d) => !isClientLogoDocument(d)).map(toLibraryDocument)}
        clients={clients.map((c) => ({ id: c.id, name: c.companyName }))}
        equipmentsByClient={equipmentsByClient}
        sitesByClient={sitesByClient}
        canDeleteAny={session?.role === "ADMIN_MASTER" || session?.role === "GESTOR"}
        currentUserId={session?.userId || ""}
        isAdmin={session?.role === "ADMIN_MASTER"}
        initialClientId={initialClientId}
        initialEquipmentId={initialEquipmentId ? searchParams.equipamento : undefined}
      />
    </div>
  );
}
