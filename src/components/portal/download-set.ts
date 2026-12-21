"use client";

export const downloadUrl = (id: string) => `/api/portal/documentos/${id}/download`;

function triggerDownload(href: string, name?: string) {
  const a = document.createElement("a");
  a.href = href;
  if (name) a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function uniqueName(name: string, used: Set<string>) {
  let candidate = name;
  let n = 2;
  while (used.has(candidate.toLowerCase())) {
    const dot = name.lastIndexOf(".");
    candidate = dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
    n++;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Baixa vários documentos num único .zip (montado no navegador).
 * Se o armazenamento não deixar ler pelo navegador, baixa um a um.
 */
export async function downloadSet(docs: Array<{ id: string; name: string; folder?: string }>, zipName: string, onProgress?: (done: number, total: number) => void) {
  if (docs.length === 1) {
    triggerDownload(downloadUrl(docs[0].id));
    return;
  }
  try {
    const { zipSync } = await import("fflate");
    const files: Record<string, Uint8Array> = {};
    const used = new Set<string>();
    let done = 0;
    onProgress?.(0, docs.length);
    for (const d of docs) {
      const res = await fetch(downloadUrl(d.id));
      if (!res.ok) {
        // Arquivo ausente: segue com os demais.
        onProgress?.(++done, docs.length);
        continue;
      }
      const path = uniqueName(`${d.folder ? `${d.folder}/` : ""}${d.name}`, used);
      files[path] = new Uint8Array(await res.arrayBuffer());
      onProgress?.(++done, docs.length);
    }
    if (!Object.keys(files).length) throw new Error("nenhum arquivo");
    const zip = zipSync(files, { level: 0 });
    const url = URL.createObjectURL(new Blob([zip], { type: "application/zip" }));
    triggerDownload(url, `${zipName.replace(/[\\/:*?"<>|]+/g, "-")}.zip`);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    for (const d of docs) {
      triggerDownload(downloadUrl(d.id));
      await new Promise((r) => setTimeout(r, 700));
    }
  }
}
