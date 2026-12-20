"use server";

// ─── Opinión del pasajero al terminar una compra ─────────────────────────────
// La llama el popup de `components/pasajero/opinion`. Exige sesión de pasajero y usa el cliente de
// sesión: la RPC `registrar_opinion_compra` (security definer) comprueba que la compra o el envío
// sean de quien llama y, si ya opinó, actualiza la respuesta. Los argumentos llegan sin tipo (es
// un endpoint POST), así que se validan aquí. Nunca lanza: el popup no muestra errores.

import { RESPUESTA_COMENTARIO, esRespuestaOpinion, esTipoOpinion, limpiarComentarioOpinion } from "@/lib/opiniones";
import { obtenerPasajero } from "@/lib/pasajero/sesion";
import { createClient } from "@/lib/supabase/server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultadoOpinion = { success: true } | { success: false };

/** Guarda la respuesta del pasajero sobre su compra (boleto), su envío (encomienda) o su reserva (paquete). */
export async function registrarOpinion(entrada: {
  tipo: unknown;
  referenciaId: unknown;
  respuesta: unknown;
  /** Solo con la respuesta "comentario" (obligatorio ahí; se recorta a 500 caracteres). */
  comentario?: unknown;
}): Promise<ResultadoOpinion> {
  try {
    const { tipo, referenciaId, respuesta } = entrada ?? {};
    if (!esTipoOpinion(tipo) || !esRespuestaOpinion(respuesta)) return { success: false };
    if (typeof referenciaId !== "string" || !UUID_RE.test(referenciaId)) return { success: false };
    const comentario = respuesta === RESPUESTA_COMENTARIO ? limpiarComentarioOpinion(entrada.comentario) : null;
    if (respuesta === RESPUESTA_COMENTARIO && !comentario) return { success: false };

    const pasajero = await obtenerPasajero();
    if (!pasajero?.esPasajero) return { success: false };

    const supabase = await createClient();
    const { error } = await supabase.rpc("registrar_opinion_compra", {
      p_tipo: tipo,
      p_referencia_id: referenciaId,
      p_respuesta: respuesta,
      p_comentario: comentario,
    });
    if (error) {
      console.error("[registrarOpinion] No se pudo guardar:", error.code, error.message);
      return { success: false };
    }
    return { success: true };
  } catch (err) {
    console.error("[registrarOpinion] Error inesperado:", err instanceof Error ? err.message : err);
    return { success: false };
  }
}
