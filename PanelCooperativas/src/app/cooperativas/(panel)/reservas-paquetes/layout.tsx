import type { Metadata } from "next";
import { tituloSeccion } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";

export const metadata: Metadata = { title: tituloSeccion("/cooperativas/reservas-paquetes") };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirModuloPanel("paquetes_turisticos");
  return children;
}
