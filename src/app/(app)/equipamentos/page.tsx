import Link from "next/link";
import { Pencil } from "lucide-react";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { canDeleteRegistry } from "@/lib/delete-records";
import { DeleteButton } from "@/components/DeleteButton";

function deleteText(tag: string, inspections: number) {
  return inspections > 0
    ? `Excluir o equipamento ${tag}?\n\nEle tem ${inspections} inspeção(ões). O equipamento sai das listas, mas as inspeções e laudos continuam guardados no histórico.`
    : `Excluir o equipamento ${tag}? Esta ação não pode ser desfeita.`;
}

export default async function EquipamentosPage() {
  const session = await getSession();
  const canDelete = !!session && canDeleteRegistry(session.role);

  const equipamentos = await prisma.equipment.findMany({
    where: { active: true },
    select: {
      id: true,
      tag: true,
      type: true,
      description: true,
      client: { select: { id: true, companyName: true } },
      createdAt: true,
      _count: { select: { inspections: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const typeLabel = (type: string) => type.replace(/_/g, " ");

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-800">Equipamentos</h1>
          <p className="text-sm text-slate-500">
            Ficha técnica dos ativos de cada cliente (caldeiras, vasos, silos, tanques, tubulações)
          </p>
        </div>
        <a
          href="/equipamentos/novo"
          className="w-full sm:w-auto text-center rounded-md bg-navy px-4 py-2 text-sm font-semibold text-white hover:bg-brand"
        >
          Novo vaso
        </a>
      </div>

      {/* Mobile cards (< md) */}
      <div className="md:hidden space-y-3">
        {equipamentos.map((eq) => (
          <div key={eq.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <Link href={`/equipamentos/${eq.id}`} className="min-w-0 flex-1">
                <p className="font-semibold text-slate-800">{eq.tag}</p>
                <p className="text-sm text-slate-500">{typeLabel(eq.type)}</p>
              </Link>
              <div className="flex shrink-0 items-center gap-1">
                <Link
                  href={`/equipamentos/${eq.id}/editar`}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-navy hover:bg-slate-100"
                  title="Editar"
                  aria-label={`Editar ${eq.tag}`}
                >
                  <Pencil className="h-4 w-4" />
                </Link>
                {canDelete && (
                  <DeleteButton
                    iconOnly
                    label={`Excluir ${eq.tag}`}
                    url={`/api/equipamentos/${eq.id}`}
                    confirmText={deleteText(eq.tag, eq._count.inspections)}
                  />
                )}
              </div>
            </div>
            <Link href={`/equipamentos/${eq.id}`} className="mt-3 block border-t border-slate-100 pt-3">
              <p className="text-xs text-slate-400 uppercase">Cliente</p>
              <p className="text-sm font-medium text-slate-700 truncate">{eq.client.companyName}</p>
              {eq.description && <p className="mt-2 text-sm text-slate-500 line-clamp-2">{eq.description}</p>}
              <p className="mt-2 text-xs text-slate-400">Criado em {new Date(eq.createdAt).toLocaleDateString("pt-BR")}</p>
            </Link>
          </div>
        ))}
        {equipamentos.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-slate-500">
            Nenhum equipamento cadastrado.
            <a href="/equipamentos/novo" className="ml-2 text-brand hover:underline">
              Cadastrar o primeiro
            </a>
          </div>
        )}
      </div>

      {/* Desktop table (md+) */}
      <div className="hidden md:block overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="bg-slate-100 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">TAG</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3">Criado em</th>
              <th className="px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {equipamentos.map((eq) => {
              const href = `/equipamentos/${eq.id}`;
              return (
                <tr key={eq.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-700">
                    <Link href={href} className="hover:text-navy hover:underline">{eq.tag}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    <Link href={href} className="block">{typeLabel(eq.type)}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    <Link href={href} className="block max-w-[180px] truncate">{eq.client.companyName}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    <Link href={href} className="block max-w-[260px] truncate">{eq.description ?? "—"}</Link>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    <Link href={href} className="block">{new Date(eq.createdAt).toLocaleDateString("pt-BR")}</Link>
                  </td>
                  <td className="px-2 py-1 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Link
                        href={`/equipamentos/${eq.id}/editar`}
                        className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-lg text-navy hover:bg-slate-100"
                        title="Editar"
                        aria-label={`Editar ${eq.tag}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </Link>
                      {canDelete && (
                        <DeleteButton
                          iconOnly
                          label={`Excluir ${eq.tag}`}
                          url={`/api/equipamentos/${eq.id}`}
                          confirmText={deleteText(eq.tag, eq._count.inspections)}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {equipamentos.length === 0 && (
          <div className="px-4 py-8 text-center text-slate-500">
            Nenhum equipamento cadastrado.
            <a href="/equipamentos/novo" className="ml-2 text-brand hover:underline">
              Cadastrar o primeiro
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
