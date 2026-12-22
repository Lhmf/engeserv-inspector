/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // Leitura de PDFs no servidor (datas dos laudos): não empacotar o pdf.js.
  experimental: { serverComponentsExternalPackages: ["pdf-parse", "pdfjs-dist"] },
};

export default nextConfig;
