/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  experimental: {
    // Não empacotar: pdf.js (leitura de laudos) e o Chromium que gera o PDF do laudo
    // (o @sparticuz/chromium procura os binários em node_modules/@sparticuz/chromium/bin).
    serverComponentsExternalPackages: ["pdf-parse", "pdfjs-dist", "@sparticuz/chromium", "puppeteer-core"],
    // Garante que os binários do Chromium vão junto na função do PDF.
    outputFileTracingIncludes: {
      "/api/reports/[id]/pdf": ["./node_modules/@sparticuz/chromium/bin/**"],
    },
  },
};

export default nextConfig;
