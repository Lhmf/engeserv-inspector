/**
 * Fotos ATUAIS da inspeção para o laudo.
 *
 * O laudo guarda uma cópia (snapshot) das fotos de quando foi gerado. Essa cópia
 * não recebe fotos enviadas depois e pode apontar para o armazenamento antigo
 * (Vercel Blob suspenso, fotos já migradas para o R2). Por isso o laudo usa a
 * lista atual da inspeção sempre que ela existir.
 */
export const LIVE_PHOTOS_ORDER = [{ order: 'asc' as const }, { createdAt: 'asc' as const }];

type DbPhoto = { id: string; inspectionId: string; url: string; category: string; caption: string | null; order: number; createdAt: Date; uploadedById: string };

export function livePhotos(dbPhotos: DbPhoto[] | undefined | null) {
  return (dbPhotos || []).map((photo) => ({
    id: photo.id,
    inspectionId: photo.inspectionId,
    url: photo.url,
    category: photo.category,
    caption: photo.caption ?? undefined,
    order: photo.order,
    takenAt: photo.createdAt,
    takenBy: photo.uploadedById,
  }));
}
