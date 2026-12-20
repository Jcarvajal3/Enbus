import type { Metadata } from "next";
import { tituloSeccion } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";

// Pestaña del navegador: "<Sección> · EnBus" (plantilla "%s · EnBus" del layout superior).
export const metadata: Metadata = { title: tituloSeccion("/cooperativas/tarifas") };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModuloPanel("encomiendas", ["admin_cooperativa"]);
  return children;
}
