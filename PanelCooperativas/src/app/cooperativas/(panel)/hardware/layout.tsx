import type { Metadata } from "next";
import { tituloSeccion } from "@/lib/navigation";
import { exigirAlgunModuloPanel } from "@/lib/supabase/auth-guards";

// Pestaña del navegador: "<Sección> · EnBus" (plantilla "%s · EnBus" del layout superior).
export const metadata: Metadata = { title: tituloSeccion("/cooperativas/hardware") };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirAlgunModuloPanel(["boletos_bus", "encomiendas"]);
  return children;
}
