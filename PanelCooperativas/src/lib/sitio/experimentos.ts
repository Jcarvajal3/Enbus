// ─── Experimentos A/B ligeros del sitio (solo navegador) ─────────────────────
// Asignación persistente en localStorage + exposición deduplicada por sesión en
// sessionStorage, reportando vía `registrarEventoSitio` sin cookies ni SDKs externos.

import { registrarEventoSitio } from "./telemetria";

export const EXPERIMENTO_HERO_RUTAS = "hero_rutas_rapidas_v1" as const;

export type VarianteHeroRutas = "control" | "rutas_destacadas";

const PREFIJO_STORAGE = "enbus:exp:v1:";
const PREFIJO_EXPOSICION = "enbus:exp:expuesto:v1:";

/**
 * Devuelve una variante estable por navegador para el experimento `id`.
 * Si corre en servidor o `localStorage` no está disponible, devuelve `variantes[0]`.
 */
export function obtenerVarianteExperimento<T extends string>(
  id: string,
  variantes: readonly T[]
): T {
  const fallback = variantes[0];
  if (typeof window === "undefined" || variantes.length <= 1) {
    return fallback;
  }

  const clave = `${PREFIJO_STORAGE}${id}`;
  try {
    const guardada = window.localStorage.getItem(clave);
    if (guardada && (variantes as readonly string[]).includes(guardada)) {
      return guardada as T;
    }
    const elegida = variantes[Math.floor(Math.random() * variantes.length)] ?? fallback;
    window.localStorage.setItem(clave, elegida);
    return elegida;
  } catch {
    return fallback;
  }
}

/**
 * Registra la exposición al experimento una sola vez por sesión de pestaña.
 */
export function registrarExposicionUnaVez(id: string, variante: string): void {
  if (typeof window === "undefined" || !id || !variante) return;
  const clave = `${PREFIJO_EXPOSICION}${id}:${variante}`;
  try {
    if (window.sessionStorage.getItem(clave) === "1") return;
    window.sessionStorage.setItem(clave, "1");
  } catch {
    // Si sessionStorage falla (modo privado estricto), igualmente reportamos una vez.
  }

  registrarEventoSitio({
    evento: "experimento_exposicion",
    experimento: id,
    variante,
  });
}

/**
 * Registra una conversión asociada a la variante activa de un experimento.
 */
export function registrarConversionExperimento(
  id: string,
  variante: string,
  meta?: Record<string, string | number | boolean>
): void {
  if (typeof window === "undefined" || !id || !variante) return;
  registrarEventoSitio({
    evento: "experimento_conversion",
    experimento: id,
    variante,
    meta,
  });
}
