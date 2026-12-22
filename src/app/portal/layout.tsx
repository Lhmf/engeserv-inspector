import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "EngeServ Monitor — Portal do Cliente",
  description: "Monitoramento de equipamentos e conformidade NR-13: validade dos laudos, documentos e recomendações em um só lugar.",
  // App próprio (instala separado do Inspector, com outro ícone).
  manifest: "/monitor.webmanifest",
  applicationName: "EngeServ Monitor",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "Monitor" },
  icons: {
    icon: [
      { url: "/monitor/favicon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/monitor/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/monitor/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return children;
}
