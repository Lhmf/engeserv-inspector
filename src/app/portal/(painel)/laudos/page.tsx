import { redirect } from "next/navigation";

/** Os laudos agora ficam em Documentos (filtro "Laudo"). */
export default function LaudosPage() {
  redirect("/portal/documentos?tipo=LAUDO");
}
