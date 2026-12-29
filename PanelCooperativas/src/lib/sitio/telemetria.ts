// ─── Telemetría liviana de conversión y monitoreo del sitio ──────────────────
// Sin PII ni librerías externas: registra eventos clave en `public.eventos_conversion`.
// `registrarEventoSitio` corre en el navegador (fire-and-forget);
// para eventos en servidor usar `registrarEventoServidor` en `./telemetria-servidor`.

export const EVENTOS_CONVERSION = [
  "404",
  "busqueda_vacia",
  "waitlist_enviada",
  "clic_ruta_hero",
  "soporte_clic",
  "experimento_exposicion",
  "experimento_conversion",
] as const;

export type EventoConversion = (typeof EVENTOS_CONVERSION)[number];

export interface PayloadEventoConversion {
  evento: EventoConversion;
  rutaPath?: string | null;
  origen?: string | null;
  destino?: string | null;
  experimento?: string | null;
  variante?: string | null;
  meta?: Record<string, unknown> | null;
}

const SET_EVENTOS = new Set<string>(EVENTOS_CONVERSION);
const CLAVES_PII_RE = /(email|correo|telefono|phone|whatsapp|cedula|rif|nombre|password|clave|token|secret)/i;

export function esEventoConversion(valor: unknown): valor is EventoConversion {
  return typeof valor === "string" && SET_EVENTOS.has(valor);
}

export function recortarCampoEvento(valor: unknown, maximo: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim().slice(0, maximo);
  return limpio.length > 0 ? limpio : null;
}

/** Limpia `meta` para conservar solo valores primitivos seguros, sin PII ni estructuras profundas. */
export function sanitizarMetaEvento(raw: unknown): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const salida: Record<string, string | number | boolean> = {};
  let conteo = 0;
  for (const [claveRaw, valor] of Object.entries(raw as Record<string, unknown>)) {
    if (conteo >= 12) break;
    const clave = claveRaw.trim().slice(0, 40);
    if (!clave || CLAVES_PII_RE.test(clave)) continue;
    if (typeof valor === "string") {
      const texto = valor.trim().slice(0, 160);
      if (texto) {
        salida[clave] = texto;
        conteo += 1;
      }
    } else if (typeof valor === "number" && Number.isFinite(valor)) {
      salida[clave] = valor;
      conteo += 1;
    } else if (typeof valor === "boolean") {
      salida[clave] = valor;
      conteo += 1;
    }
  }
  return salida;
}

/**
 * Envía un evento de conversión desde el navegador sin bloquear la navegación ni lanzar errores.
 * Usa `navigator.sendBeacon` cuando está disponible y cae en `fetch(..., { keepalive: true })`.
 */
export function registrarEventoSitio(payload: PayloadEventoConversion): void {
  if (typeof window === "undefined") return;
  if (!esEventoConversion(payload?.evento)) return;

  try {
    const cuerpo = JSON.stringify({
      evento: payload.evento,
      rutaPath: recortarCampoEvento(payload.rutaPath ?? window.location.pathname, 200),
      origen: recortarCampoEvento(payload.origen, 80),
      destino: recortarCampoEvento(payload.destino, 80),
      experimento: recortarCampoEvento(payload.experimento, 80),
      variante: recortarCampoEvento(payload.variante, 60),
      meta: sanitizarMetaEvento(payload.meta),
    });

    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([cuerpo], { type: "application/json" });
      if (navigator.sendBeacon("/api/eventos", blob)) return;
    }

    void fetch("/api/eventos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: cuerpo,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Telemetría nunca interrumpe al usuario.
  }
}
