import { Skeleton, SkeletonCard } from "@/components/ui/Skeleton";

// Mostrado na hora ao trocar de página, enquanto o servidor monta a próxima tela.
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Carregando">
      <Skeleton className="h-7 w-64" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)}
      </div>
      <SkeletonCard />
      <SkeletonCard />
    </div>
  );
}
