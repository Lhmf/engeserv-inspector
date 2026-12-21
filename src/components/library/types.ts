export type LibraryOption = { id: string; name: string };

export type LibraryDocument = {
  id: string;
  clientId: string;
  type: string;
  originalName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  documentDate: string | null;
  validUntil: string | null;
  visibleToClient: boolean;
  /** ART de frota: outros vasos cobertos. */
  linkedEquipmentIds?: string[];
  folder: string | null;
  notes: string | null;
  uploadedById: string;
  site: { id: string; name: string } | null;
  equipment: { id: string; tag: string } | null;
  uploadedBy: { name: string };
  client?: { id: string; companyName: string } | null;
};
