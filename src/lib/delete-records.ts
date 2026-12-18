/**
 * Exclusão de equipamento, cliente e inspeção.
 *
 * Inspeções e laudos são registro técnico (NR-13): quando um vaso ou cliente
 * já tem inspeções, ele é arquivado (sai das listas) e o histórico fica
 * guardado. Sem inspeções, o cadastro é apagado de vez.
 */
import { prisma } from "@/lib/prisma";
import type { Role, SessionPayload } from "@/lib/auth";

export type DeleteResult = { status: number; body: Record<string, unknown> };

export function canDeleteRegistry(role: Role) {
  return role === "ADMIN_MASTER" || role === "GESTOR";
}

/** Quem pode excluir uma inspeção, conforme o status dela. */
export function canDeleteInspection(
  session: Pick<SessionPayload, "role" | "userId">,
  inspection: { status: string; inspectorId: string },
) {
  if (session.role === "ADMIN_MASTER") return true;
  if (session.role === "GESTOR") return inspection.status !== "APROVADA";
  return (
    inspection.inspectorId === session.userId &&
    (inspection.status === "EM_ANDAMENTO" || inspection.status === "REJEITADA")
  );
}

export async function deleteEquipment(id: string, role: Role): Promise<DeleteResult> {
  if (!canDeleteRegistry(role)) {
    return { status: 403, body: { error: "Só gestor ou administrador pode excluir equipamentos." } };
  }
  const equipment = await prisma.equipment.findUnique({
    where: { id },
    select: { id: true, _count: { select: { inspections: true } } },
  });
  if (!equipment) return { status: 404, body: { error: "Equipamento não encontrado." } };

  if (equipment._count.inspections > 0) {
    await prisma.equipment.update({ where: { id }, data: { active: false } });
    return {
      status: 200,
      body: {
        archived: true,
        message: "Equipamento excluído das listas. As inspeções e laudos dele continuam no histórico.",
      },
    };
  }
  await prisma.equipment.delete({ where: { id } });
  return { status: 200, body: { archived: false, message: "Equipamento excluído." } };
}

export async function deleteClient(id: string, role: Role): Promise<DeleteResult> {
  if (!canDeleteRegistry(role)) {
    return { status: 403, body: { error: "Só gestor ou administrador pode excluir clientes." } };
  }
  const client = await prisma.client.findUnique({ where: { id }, select: { id: true } });
  if (!client) return { status: 404, body: { error: "Cliente não encontrado." } };

  const inspections = await prisma.inspection.count({ where: { equipment: { clientId: id } } });
  if (inspections > 0) {
    await prisma.$transaction([
      prisma.equipment.updateMany({ where: { clientId: id }, data: { active: false } }),
      prisma.client.update({ where: { id }, data: { active: false } }),
    ]);
    return {
      status: 200,
      body: {
        archived: true,
        message: "Cliente excluído das listas, com os equipamentos dele. Inspeções e laudos continuam no histórico.",
      },
    };
  }
  // Frentes e documentos do cliente saem junto (cascade no banco).
  await prisma.$transaction([
    prisma.equipment.deleteMany({ where: { clientId: id } }),
    prisma.client.delete({ where: { id } }),
  ]);
  return { status: 200, body: { archived: false, message: "Cliente excluído." } };
}

export async function deleteInspection(
  id: string,
  session: Pick<SessionPayload, "role" | "userId">,
): Promise<DeleteResult> {
  const inspection = await prisma.inspection.findUnique({
    where: { id },
    select: { id: true, status: true, inspectorId: true },
  });
  if (!inspection) return { status: 404, body: { error: "Inspeção não encontrada." } };
  if (!canDeleteInspection(session, inspection)) {
    return {
      status: 403,
      body: {
        error:
          inspection.status === "APROVADA"
            ? "Inspeção aprovada só pode ser excluída pelo administrador."
            : "Sem permissão para excluir esta inspeção.",
      },
    };
  }
  // Fotos, medições e laudo saem junto (cascade no banco).
  await prisma.inspection.delete({ where: { id } });
  return { status: 200, body: { message: "Inspeção excluída." } };
}
