import { TonoBadge } from "@/components/status-badge";
import { ETIQUETA_TIPO_ALIADO, normalizarTipoAliado, type TipoAliado } from "@/lib/aliados";
import type { Tono } from "@/lib/estados";

const TONO_TIPO_ALIADO: Record<TipoAliado, Tono> = {
  COOPERATIVA: "neutro",
  AGENCIA_VIAJES: "info",
  POSADA: "pendiente",
};

export function TipoAliadoBadge({
  tipo,
  className,
}: {
  tipo?: TipoAliado | null;
  className?: string;
}) {
  const normalizado = normalizarTipoAliado(tipo);
  return (
    <TonoBadge tono={TONO_TIPO_ALIADO[normalizado]} className={className}>
      {ETIQUETA_TIPO_ALIADO[normalizado]}
    </TonoBadge>
  );
}
