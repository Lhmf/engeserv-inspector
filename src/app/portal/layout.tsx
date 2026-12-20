import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "EngeServ Monitor — Portal do Cliente",
  description: "Monitoramento de equipamentos e conformidade NR-13: validade dos laudos, documentos e recomendações em um só lugar.",
};

export default function PortalLayout({ children }: { children: ReactNode }) {
  return children;
}
