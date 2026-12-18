/**
 * Converte cada página de um PDF em uma imagem JPEG, no navegador.
 *
 * Os anexos do laudo (certificados da PSV, do manômetro, ART...) entram como
 * imagem de página inteira. Assim o usuário pode enviar o PDF do certificado
 * direto, sem precisar tirar print de cada página.
 *
 * O pdf.js é servido de /pdfjs (copiado de node_modules no build) e carregado
 * fora do bundle do Next.
 */

// import() dinâmico de uma URL pública, sem passar pelo webpack.
const importUrl = new Function("url", "return import(url)") as (url: string) => Promise<any>;

let pdfjsPromise: Promise<any> | null = null;

function loadPdfJs() {
  if (!pdfjsPromise) {
    pdfjsPromise = importUrl("/pdfjs/pdf.min.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      return pdfjs;
    });
    pdfjsPromise.catch(() => {
      pdfjsPromise = null;
    });
  }
  return pdfjsPromise;
}

export function isPdf(file: File) {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

export async function pdfToImages(
  file: File,
  onProgress?: (page: number, total: number) => void,
  maxWidth = 1700,
): Promise<File[]> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const base = file.name.replace(/\.pdf$/i, "") || "documento";
  const pages: File[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n += 1) {
      onProgress?.(n, doc.numPages);
      const page = await doc.getPage(n);
      const natural = page.getViewport({ scale: 1 });
      const scale = Math.min(3, maxWidth / natural.width);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Navegador sem suporte a canvas.");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
      if (!blob) throw new Error("Não foi possível converter a página " + n + ".");
      pages.push(new File([blob], `${base}-pagina-${n}.jpg`, { type: "image/jpeg" }));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return pages;
}
