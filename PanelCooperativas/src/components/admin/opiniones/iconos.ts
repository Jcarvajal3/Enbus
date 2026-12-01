import { ChatCircleText, CheckCircle, Lightning, ThumbsUp } from "@phosphor-icons/react/dist/ssr";
// Entrada SSR: este módulo lo usan la página (Server Component) y la tabla (cliente).
import type { Icon } from "@phosphor-icons/react";
import type { ClaveRespuestaOpinion } from "@/lib/opiniones";

/** Icono de cada respuesta de la opinión (tarjetas de arriba y lista en móvil). */
export const ICONO_RESPUESTA_OPINION: Record<ClaveRespuestaOpinion, Icon> = {
  rapido: Lightning,
  claro: CheckCircle,
  recomendaria: ThumbsUp,
  comentario: ChatCircleText,
};
