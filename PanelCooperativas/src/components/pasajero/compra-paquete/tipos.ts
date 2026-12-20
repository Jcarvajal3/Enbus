// ─── Tipos y constantes del checkout web de paquetes turísticos ───────────────
// Compartido entre las server actions (`comprar/paquete/acciones.ts`) y los
// componentes cliente del flujo (`compra-paquete/*`).

import type { DetalleEB } from "@/lib/errores";

export const PASOS_COMPRA_PAQUETE = ["viajeros", "pago", "listo"] as const;
export type PasoCompraPaquete = (typeof PASOS_COMPRA_PAQUETE)[number];

/** Pasos mostrados en el indicador del encabezado ("listo" es la confirmación final). */
export const PASOS_VISIBLES_PAQUETE = ["viajeros", "pago"] as const;

export const ETIQUETAS_PASOS_PAQUETE = ["Viajeros", "Pago"] as const;

export const TITULOS_PASO_PAQUETE: Record<PasoCompraPaquete, string> = {
  viajeros: "¿Quiénes viajan?",
  pago: "Reporta tu pago",
  listo: "¡Pago enviado!",
};

export type ResultadoAccion<T> =
  | { success: true; data: T }
  | { success: false; error: string; codigo?: string; detalle?: DetalleEB & { disponibles?: number } };

export interface AcompananteEntrada {
  nombre: string;
  cedula: string;
}

export interface ResumenReservaPaquete {
  reservaId: string;
  codigoReserva: string;
  paqueteId: string;
  paqueteTitulo: string;
  salidaId: string;
  cooperativaId: string;
  fechaInicio: string;
  fechaFin: string;
  horaSalida: string | null;
  cantidadPersonas: number;
  precioUnitarioUsd: number;
  totalUsd: number;
  totalBs: number;
  tasaBcv: number;
  tasaBcvFecha: string;
  reservaExpiraAt: string;
  serverNow: string;
}

export interface ResultadoCheckoutPaquete {
  reservaId: string;
  codigoReserva: string;
  pagoId: string;
  estado: string;
  totalUsd: number;
  totalBs: number;
  tasaBcv: number;
  tasaBcvFecha: string;
  moneda: string;
  repetido: boolean;
}

export interface CompradorPaquete {
  nombre: string;
  cedula: string | null;
  telefono: string | null;
  perfilCompleto: boolean;
}

export function nuevoIdOperacion(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}
