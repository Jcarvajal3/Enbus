import type { Metadata } from "next";
import { tituloSeccion } from "@/lib/navigation";
import { exigirRolYModuloPanel } from "@/lib/supabase/auth-guards";

export const metadata: Metadata = { title: tituloSeccion("/cooperativas/posadas") };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await exigirRolYModuloPanel(["admin_cooperativa"], ["posadas"]);
  return children;
}
