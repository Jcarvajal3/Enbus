"use client";

import { useTasaBCV } from "@/components/tasa-bcv-provider";
import { formatBs, formatUsd, usdABs, type MonedaPago } from "@/lib/dinero";
import { cn } from "@/lib/utils";

/** Total en una línea para el resumen de la barra: "Bs 2.500,00" (o "USD 25,00" si moneda="USD" o sin tasa del día). */
export function TotalCorto({
  usd,
  moneda,
  className,
}: {
  usd: number;
  moneda?: MonedaPago;
  className?: string;
}) {
  const tasa = useTasaBCV();
  return (
    <span className={cn("font-semibold whitespace-nowrap text-foreground tabular-nums", className)}>
      {moneda === "USD" || !tasa ? formatUsd(usd) : formatBs(usdABs(usd, tasa.tasa))}
    </span>
  );
}
