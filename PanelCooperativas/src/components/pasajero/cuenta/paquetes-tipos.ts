// ─── Tipos y helpers de reservas de paquetes en Mi cuenta ────────────────────

import { uno, type CooperativaFila, type PagoBoletoFila } from "./tipos";
import type { AcompanantePaquete, EstadoReservaPaquete, ItemItinerario } from "@/lib/types/paquetes";
import { normalizarItinerario } from "@/lib/types/paquetes";

type Uno<T> = T | T[] | null;

export interface PaqueteResumenFila {
  id: string;
  titulo: string | null;
  slug: string | null;
  ciudad_destino: string | null;
  estado_destino: string | null;
  punto_encuentro: string | null;
  tipo_duracion: string | null;
  duracion_dias: number | null;
  duracion_noches: number | null;
  fotos: string[] | null;
  itinerario?: unknown;
  politica_cancelacion?: string | null;
}

export interface SalidaPaqueteFila {
  id: string;
  fecha_inicio: string | null;
  fecha_fin: string | null;
  hora_salida: string | null;
  estado: string | null;
}

export interface PagoReservaPaqueteFila extends PagoBoletoFila {
  estado_verificacion?: string | null;
}

export interface ReservaPaqueteLista {
  id: string;
  codigo_reserva: string;
  cooperativa_id: string;
  estado: EstadoReservaPaquete | string;
  cantidad_personas: number;
  precio_unitario_usd: number | string;
  total_usd: number | string;
  titular_nombre: string;
  reserva_expira_at: string | null;
  created_at: string;
  paquetes: Uno<PaqueteResumenFila>;
  paquete_salidas: Uno<SalidaPaqueteFila>;
  cooperativas: Uno<CooperativaFila>;
  pago: Uno<PagoReservaPaqueteFila>;
}

export interface ReservaPaqueteDetalle extends ReservaPaqueteLista {
  paquete_id: string;
  salida_id: string;
  pago_id: string | null;
  titular_cedula: string;
  titular_telefono: string | null;
  acompanantes: unknown;
  notas: string | null;
  canal: string;
  qr_voucher_data: string | null;
  motivo_cancelacion: string | null;
  monto_reembolso: number | string | null;
  reembolso_procesado: boolean;
  reembolso_procesado_at: string | null;
  reembolso_metodo: string | null;
  reembolso_referencia: string | null;
  reembolso_nota: string | null;
}

export const SELECT_RESERVAS_PAQUETES_LISTA = `
  id, codigo_reserva, cooperativa_id, estado, cantidad_personas,
  precio_unitario_usd, total_usd, titular_nombre, reserva_expira_at, created_at,
  paquetes ( id, titulo, slug, ciudad_destino, estado_destino, punto_encuentro, tipo_duracion, duracion_dias, duracion_noches, fotos ),
  paquete_salidas ( id, fecha_inicio, fecha_fin, hora_salida, estado ),
  cooperativas ( nombre, logo_url ),
  pago:pagos!pago_id ( id, estado_verificacion, verificado, rechazado_at, motivo_rechazo, tipo_pago, numero_referencia, banco_emisor, monto, monto_bs, moneda, monto_declarado, tasa_bcv, tasa_bcv_fecha )
`;

export const SELECT_RESERVA_PAQUETE_DETALLE = `
  id, codigo_reserva, cooperativa_id, paquete_id, salida_id, pago_id, estado,
  cantidad_personas, precio_unitario_usd, total_usd,
  titular_nombre, titular_cedula, titular_telefono, acompanantes, notas, canal,
  qr_voucher_data, reserva_expira_at,
  motivo_cancelacion, monto_reembolso, reembolso_procesado, reembolso_procesado_at,
  reembolso_metodo, reembolso_referencia, reembolso_nota, created_at,
  paquetes ( id, titulo, slug, ciudad_destino, estado_destino, punto_encuentro, tipo_duracion, duracion_dias, duracion_noches, fotos, itinerario, politica_cancelacion ),
  paquete_salidas ( id, fecha_inicio, fecha_fin, hora_salida, estado ),
  cooperativas ( nombre, logo_url ),
  pago:pagos!pago_id ( id, estado_verificacion, verificado, rechazado_at, motivo_rechazo, tipo_pago, numero_referencia, banco_emisor, monto, monto_bs, moneda, monto_declarado, tasa_bcv, tasa_bcv_fecha )
`;

export type EstadoUiReservaPaquete =
  | "RESERVA_SIN_PAGAR"
  | "PAGO_EN_VERIFICACION"
  | "PAGO_RECHAZADO"
  | "PAGADA"
  | "COMPLETADA"
  | "CANCELADA"
  | "EXPIRADA";

/** Deriva el subestado visible del dominio `reserva_paquete` combinando `estado` y `pago`. */
export function estadoUiReservaPaquete(
  reserva: Pick<ReservaPaqueteLista, "estado" | "pago">
): EstadoUiReservaPaquete {
  if (reserva.estado === "PAGADA") return "PAGADA";
  if (reserva.estado === "COMPLETADA") return "COMPLETADA";
  if (reserva.estado === "CANCELADA") return "CANCELADA";
  if (reserva.estado === "EXPIRADA") return "EXPIRADA";

  // Estado RESERVADA: distinguir según el pago asociado
  const pago = uno(reserva.pago);
  if (pago) {
    if (pago.estado_verificacion === "PENDIENTE" || (!pago.verificado && !pago.rechazado_at)) {
      return "PAGO_EN_VERIFICACION";
    }
    if (pago.estado_verificacion === "RECHAZADO" || Boolean(pago.rechazado_at)) {
      return "PAGO_RECHAZADO";
    }
  }
  return "RESERVA_SIN_PAGAR";
}

/** true si la reserva sigue activa (en proceso o confirmada con salida aún no pasada). */
export function reservaPaqueteEsActiva(
  reserva: Pick<ReservaPaqueteLista, "estado" | "paquete_salidas">,
  hoyIso: string
): boolean {
  if (reserva.estado === "COMPLETADA" || reserva.estado === "CANCELADA" || reserva.estado === "EXPIRADA") {
    return false;
  }
  const salida = uno(reserva.paquete_salidas);
  const fechaFin = salida?.fecha_fin || salida?.fecha_inicio || null;
  if (fechaFin && fechaFin < hoyIso && reserva.estado === "PAGADA") {
    return false;
  }
  return true;
}

export function normalizarAcompanantes(raw: unknown): AcompanantePaquete[] {
  if (!Array.isArray(raw)) return [];
  const lista: AcompanantePaquete[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const nombre = typeof obj.nombre === "string" ? obj.nombre.trim() : "";
    const cedula = typeof obj.cedula === "string" && obj.cedula.trim() ? obj.cedula.trim() : null;
    if (!nombre) continue;
    lista.push({ nombre, cedula });
  }
  return lista;
}

export function leerItinerarioPaquete(raw: unknown): ItemItinerario[] {
  return normalizarItinerario(raw);
}
