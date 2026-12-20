// ─── Opinión del pasajero al terminar una compra en la web ───────────────────
// Contrato compartido entre el popup del sitio (components/pasajero/opinion), la server action que
// llama a la RPC `registrar_opinion_compra` y la vista del super admin (/admin/opiniones).
// Tres respuestas positivas predefinidas (un toque) y "Dejar un comentario", que abre un campo de
// texto libre (va la última: abajo a la derecha en la cuadrícula del popup).
// Las claves deben coincidir con el CHECK de `public.opiniones_compra.respuesta` (migración
// 20261201000001_opiniones_compra.sql). Sin imports de servidor: lo usan cliente y servidor.

export const RESPUESTAS_OPINION = [
  { clave: "rapido", texto: "Rápido y fácil" },
  { clave: "claro", texto: "Todo muy claro" },
  { clave: "recomendaria", texto: "Lo recomendaría" },
  { clave: "comentario", texto: "Dejar un comentario" },
] as const;

/** La respuesta que lleva texto escrito por el pasajero. */
export const RESPUESTA_COMENTARIO = "comentario" as const;

/** Largo máximo del comentario (igual que el CHECK de la tabla). */
export const MAX_COMENTARIO_OPINION = 500;

/** Recorta y limpia el comentario; null si queda vacío. */
export function limpiarComentarioOpinion(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().replace(/\s+\n/g, "\n").slice(0, MAX_COMENTARIO_OPINION);
  return limpio.length > 0 ? limpio : null;
}

export type ClaveRespuestaOpinion = (typeof RESPUESTAS_OPINION)[number]["clave"];

export const CLAVES_RESPUESTA_OPINION: readonly ClaveRespuestaOpinion[] = RESPUESTAS_OPINION.map((r) => r.clave);

export function esRespuestaOpinion(valor: unknown): valor is ClaveRespuestaOpinion {
  return typeof valor === "string" && (CLAVES_RESPUESTA_OPINION as readonly string[]).includes(valor);
}

export function textoRespuestaOpinion(clave: string): string {
  return RESPUESTAS_OPINION.find((r) => r.clave === clave)?.texto ?? clave;
}

/** Nombre de la respuesta para el admin: "Comentario" en vez del botón "Dejar un comentario". */
export function etiquetaRespuestaOpinion(clave: string): string {
  return clave === RESPUESTA_COMENTARIO ? "Comentario" : textoRespuestaOpinion(clave);
}

/** Qué se compró: un boleto (referencia = id de la compra), una encomienda (id del envío) o un paquete (id de la reserva). */
export const TIPOS_OPINION = ["boleto", "encomienda", "paquete"] as const;
export type TipoOpinion = (typeof TIPOS_OPINION)[number];

export function esTipoOpinion(valor: unknown): valor is TipoOpinion {
  return typeof valor === "string" && (TIPOS_OPINION as readonly string[]).includes(valor);
}

export const ETIQUETA_TIPO_OPINION: Record<TipoOpinion, string> = {
  boleto: "Boleto",
  encomienda: "Encomienda",
  paquete: "Paquete",
};
