import { supabaseSitio } from "./consultas";
import {
  esEventoConversion,
  recortarCampoEvento,
  sanitizarMetaEvento,
  type PayloadEventoConversion,
} from "./telemetria";

/**
 * Registra un evento directamente desde el servidor usando `supabaseSitio()`.
 * Módulo exclusivo de servidor: nunca importar desde componentes `"use client"`.
 */
export async function registrarEventoServidor(payload: PayloadEventoConversion): Promise<void> {
  if (!esEventoConversion(payload?.evento)) return;

  try {
    const supabase = supabaseSitio();
    if (!supabase) return;

    await supabase.from("eventos_conversion").insert({
      evento: payload.evento,
      ruta_path: recortarCampoEvento(payload.rutaPath, 200),
      origen: recortarCampoEvento(payload.origen, 80),
      destino: recortarCampoEvento(payload.destino, 80),
      experimento: recortarCampoEvento(payload.experimento, 80),
      variante: recortarCampoEvento(payload.variante, 60),
      meta: sanitizarMetaEvento(payload.meta),
    });
  } catch {
    // Degradación silenciosa.
  }
}
