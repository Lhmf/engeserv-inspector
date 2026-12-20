import Link from "next/link";
import { redirect } from "next/navigation";
import { ClipboardCheck } from "lucide-react";
import { getPortalSession } from "@/portal/lib/portal-auth";
import { getPortalRecommendations } from "@/lib/portal-data";
import { Stagger, StaggerItem } from "@/components/portal/motion";
import { Card, EmptyState, formatDate, PageHeader } from "@/components/portal/kit";

export const dynamic = "force-dynamic";

export default async function PortalRecomendacoes() {
  const session = await getPortalSession();
  if (!session?.clientId) redirect("/portal/login");
  const recs = await getPortalRecommendations(session.clientId);
  const byEq = new Map<string, { tag: string; items: typeof recs }>();
  for (const r of recs) {
    const g = byEq.get(r.equipmentId) || { tag: r.tag, items: [] };
    g.items.push(r);
    byEq.set(r.equipmentId, g);
  }
  return (
    <>
      <PageHeader eyebrow="Manutenção" title="Recomendações técnicas" description="O que os inspetores recomendaram para cada equipamento nas últimas inspeções." />
      {!recs.length ? (
        <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="Nenhuma recomendação registrada" text="As recomendações das inspeções e laudos aparecem aqui." />
      ) : (
        <Stagger className="grid gap-4 lg:grid-cols-2">
          {Array.from(byEq.entries()).map(([id, g]) => (
            <StaggerItem key={id}>
              <Card className="h-full p-5">
                <div className="flex items-center justify-between">
                  <Link href={`/portal/equipamentos/${id}`} className="text-lg font-bold text-slate-900 hover:text-cyan-700">
                    {g.tag}
                  </Link>
                  <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-700">{g.items.length} recomendação(ões)</span>
                </div>
                <ul className="mt-3 space-y-2.5">
                  {g.items.map((r) => (
                    <li key={r.id} className="rounded-xl bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200/70">
                      <p className="whitespace-pre-line text-sm text-slate-700">{r.text}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {r.origin === "LAUDO" ? "Laudo" : "Inspeção"} · {formatDate(r.date)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </>
  );
}
