// Copia o leitor de PDF (pdf.js) para public/pdfjs. O navegador usa esses
// arquivos para transformar cada pagina de um certificado em PDF numa imagem
// antes de anexar ao laudo. Roda antes do build (npm run build).
import fs from 'node:fs';
import path from 'node:path';

const from = path.join('node_modules', 'pdfjs-dist', 'legacy', 'build');
const to = path.join('public', 'pdfjs');
fs.mkdirSync(to, { recursive: true });
for (const file of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  fs.copyFileSync(path.join(from, file), path.join(to, file));
}
console.log('pdf.js copiado para public/pdfjs');
