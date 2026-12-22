"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { FolderOpen, Loader2 } from "lucide-react";
import { DOCUMENT_TYPES } from "@/lib/document-library";
import type { LibraryDocument } from "@/components/library/types";

// A biblioteca completa (lista, importador, visualizador) só é baixada quando o
// usuário pede: a página do cliente abre leve, mesmo com centenas de arquivos.
const DocumentLibrary = dynamic(() => import("@/components/library/DocumentLibrary").then((m) => m.DocumentLibrary), {
  ssr: false,
  loading: () => <LoadingBox />,
});

function LoadingBox() {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
      <Loader2 className="h-4 w-4 animate-spin" /> Carregando a biblioteca…
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function ClientLibrarySection({
  clientId,
  counts,
  totalBytes,
  equipments,
  sites,
  canDeleteAny,
  currentUserId,
  isAdmin,
}: {
  clientId: string;
  counts: Record<string, number>;
  totalBytes: number;
  equipments: Array<{ id: string; tag: string }>;
  sites: Array<{ id: string; name: string }>;
  canDeleteAny: boolean;
  currentUserId: string;
  isAdmin: boolean;
}) {
  const [documents, setDocuments] = useState<LibraryDocument[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      let res = await fetch(`/api/clientes/${clientId}/documents`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) {
        await new Promise((r) => setTimeout(r, 1500));
        res = await fetch(`/api/clientes/${clientId}/documents`, { cache: "no-store" });
      }
      if (!res.ok) throw new Error();
      const data = await res.json();
      setDocuments(data.documents || []);
    } catch {
      setError("Não foi possível carregar a biblioteca. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  if (documents) {
    return (
      <DocumentLibrary
        title="Biblioteca de documentos do cliente"
        clientId={clientId}
        documents={documents}
        equipmentsByClient={{ [clientId]: equipments }}
        sitesByClient={{ [clientId]: sites }}
        canDeleteAny={canDeleteAny}
        currentUserId={currentUserId}
        onChanged={load}
        isAdmin={isAdmin}
        initialType={counts.LAUDO ? "LAUDO" : undefined}
      />
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">Biblioteca de documentos do cliente</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {total ? `${total} arquivo(s) · ${formatBytes(totalBytes)}` : "Nenhum arquivo enviado ainda."}
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white hover:bg-navy/90 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />}
          {total ? "Abrir biblioteca" : "Abrir e importar arquivos"}
        </button>
      </div>
      {total > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {DOCUMENT_TYPES.filter((t) => counts[t.value]).map((t) => (
            <span key={t.value} className={`rounded-full px-2.5 py-1 text-xs font-medium ${t.color}`}>
              {t.label}: {counts[t.value]}
            </span>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </section>
  );
}
