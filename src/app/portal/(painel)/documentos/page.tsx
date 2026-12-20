import { redirect } from "next/navigation";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalAppReports, getPortalDocuments } from "@/lib/portal-data";
import { PageHeader } from "@/components/portal/kit";
import { DocumentBrowser } from "@/components/portal/DocumentBrowser";

export const dynamic = "force-dynamic";

export default async function PortalDocumentos({ searchParams }: { searchParams: { tipo?: string } }) {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const [documents, reports] = await Promise.all([getPortalDocuments(session.clientId), getPortalAppReports(session.clientId)]);
  return (
    <>
      <PageHeader
        eyebrow="Biblioteca"
        title="Documentos"
        description="Laudos, prontuários, certificados e demais arquivos que a EngeServ liberou para a sua empresa."
      />
      <DocumentBrowser documents={documents} reports={reports} initialType={searchParams.tipo} />
    </>
  );
}
