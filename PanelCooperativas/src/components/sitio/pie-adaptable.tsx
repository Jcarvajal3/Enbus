"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Muestra la versión reducida del pie dentro de `/cuenta/*` y el pie completo en el sitio público. */
export function PieAdaptable({ completo, compacto }: { completo: ReactNode; compacto: ReactNode }) {
  const pathname = usePathname();
  const esPanelUsuario = pathname === "/cuenta" || pathname.startsWith("/cuenta/");
  return <>{esPanelUsuario ? compacto : completo}</>;
}
