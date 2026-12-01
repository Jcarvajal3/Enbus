import type { ClaveRespuestaOpinion, TipoOpinion } from "@/lib/opiniones";

// ─── Opiniones de compra (super admin, /admin/opiniones) ────────────────────
// Lo que deja el pasajero (un toque o un comentario) al terminar una compra en la web
// (public.opiniones_compra). Respuestas, tipos y etiquetas: lib/opiniones.ts.

/** Una opinión con el nombre del pasajero y de la cooperativa. */
export interface OpinionCompra {
  id: string;
  usuario_id: string;
  tipo: TipoOpinion | string;
  referencia_id: string | null;
  cooperativa_id: string | null;
  respuesta: ClaveRespuestaOpinion | string;
  /** Texto libre; solo con la respuesta "comentario". */
  comentario: string | null;
  canal: string;
  created_at: string;
  pasajero: { nombre_completo: string } | null;
  cooperativa: { nombre: string } | null;
}

/** Totales que van en las tarjetas de arriba (con el filtro de tipo, sin el de respuesta). */
export interface ResumenOpiniones {
  total: number;
  /** Opiniones de los últimos 30 días. */
  ultimos30Dias: number;
  /** Cuántas veces se eligió cada respuesta. */
  porRespuesta: Record<ClaveRespuestaOpinion, number>;
}

export interface FetchOpinionesFilters {
  /** "boleto" | "encomienda"; cualquier otro valor = todos. */
  tipo?: string;
  /** Clave de RESPUESTAS_OPINION; cualquier otro valor = todas. */
  respuesta?: string;
  /** Página (desde 1). */
  pagina?: number;
}

/** Resumen + una página de la lista (filtros y paginación resueltos en el servidor). */
export type PaginaOpiniones = {
  resumen: ResumenOpiniones;
  opiniones: OpinionCompra[];
  /** Filas con los filtros aplicados (para la paginación). */
  total: number;
  pagina: number;
  porPagina: number;
  /** true si la tabla aún no existe (migración sin aplicar): la página se muestra vacía. */
  sinTabla: boolean;
};

/** "64 %" (sin decimales); "—" si no hay opiniones. */
export function porcentajeOpinion(cantidad: number, total: number): string {
  if (total <= 0) return "—";
  return `${Math.round((cantidad / total) * 100)} %`;
}
