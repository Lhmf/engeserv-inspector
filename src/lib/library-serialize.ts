import type { LibraryDocument } from "@/components/library/types";

type DbDocument = {
  id: string;
  clientId: string;
  type: string;
  originalName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  documentDate: Date | null;
  validUntil: Date | null;
  visibleToClient: boolean;
  linkedEquipmentIds?: string[];
  folder: string | null;
  notes: string | null;
  uploadedById: string;
  site?: { id: string; name: string } | null;
  equipment?: { id: string; tag: string } | null;
  uploadedBy?: { name: string } | null;
  client?: { id: string; companyName: string } | null;
};

/** Converte o documento do Prisma para o formato serializável da biblioteca. */
export function toLibraryDocument(d: DbDocument): LibraryDocument {
  return {
    id: d.id,
    clientId: d.clientId,
    type: d.type,
    originalName: d.originalName,
    url: d.url,
    mimeType: d.mimeType,
    sizeBytes: d.sizeBytes,
    createdAt: d.createdAt.toISOString(),
    documentDate: d.documentDate ? d.documentDate.toISOString() : null,
    validUntil: d.validUntil ? d.validUntil.toISOString() : null,
    visibleToClient: d.visibleToClient,
    linkedEquipmentIds: d.linkedEquipmentIds || [],
    folder: d.folder,
    notes: d.notes,
    uploadedById: d.uploadedById,
    site: d.site || null,
    equipment: d.equipment || null,
    uploadedBy: { name: d.uploadedBy?.name || "—" },
    client: d.client || null,
  };
}

export const LIBRARY_DOCUMENT_INCLUDE = {
  site: { select: { id: true, name: true } },
  equipment: { select: { id: true, tag: true } },
  uploadedBy: { select: { name: true } },
} as const;
