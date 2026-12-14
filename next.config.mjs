/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  // O Chromium usado na geração do PDF precisa ficar fora do bundle.
  experimental: {
    serverComponentsExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  },
  outputFileTracingIncludes: {
    '/api/reports/[id]/pdf': ['./node_modules/@sparticuz/chromium/**/*'],
  },
};

export default nextConfig;
