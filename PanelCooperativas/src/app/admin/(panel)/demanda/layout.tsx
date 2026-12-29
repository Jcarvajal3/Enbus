import type { Metadata } from "next";
import { tituloSeccionAdmin } from "@/lib/admin-navigation";

export const metadata: Metadata = { title: tituloSeccionAdmin("/admin/demanda") };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
