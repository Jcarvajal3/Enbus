// ─── Helpers y tipos compartidos para cobro en taquilla ──────────────────────
// Módulo puro (sin "use server") compartido entre la venta de boletos,
// el cobro de reservas de bus y la venta de paquetes turísticos en taquilla.

import { formatBs, formatUsd } from "@/lib/dinero";
import type { DetalleEB } from "@/lib/errores";
import type { MonedaPago, TipoMetodoPago } from "@/lib/types/pagos";

export type ResultadoTaquilla<T> =
  | { success: true; data: T; error?: undefined; codigo?: undefined; detalle?: undefined }
  | {
      success: false;
      data?: undefined;
      error: string;
      /** Código EB_* si lo hubo. */
      codigo?: string;
      /** `details` del error EB_* (asientos ocupados, cupos, monto esperado, campo…). */
      detalle?: DetalleEB;
    };

/** Datos del cobro en taquilla (boletos, reservas o paquetes turísticos). */
export type DatosPagoTaquilla = {
  metodoTipo: TipoMetodoPago;
  /** Cuenta receptora que recibió el pago (Pago Móvil, transferencia, Zelle; no en punto de venta). */
  metodoPagoId?: string | null;
  /** Solo efectivo: moneda en que pagó el cliente. */
  moneda?: MonedaPago | null;
  /** Solo efectivo: lo que entregó el cliente (para el vuelto). */
  montoRecibido?: number | null;
  referencia?: string | null;
  /** 'YYYY-MM-DD' */
  fecha?: string | null;
  banco?: string | null;
  /** Ruta del comprobante subido a `comprobantes-pago` (opcional; no en efectivo). */
  comprobantePath?: string | null;
};

/** Error de un campo del cobro, devuelto por el servidor (`details.campo`). */
export type ErrorCampoCobro = {
  campo: "monto" | "referencia" | "banco" | "fecha" | null;
  mensaje: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

function texto(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
}

/**
 * Parámetros de pago comunes a las RPC de taquilla
 * (`fn_vender_boletos_taquilla`, `fn_cobrar_reserva_taquilla`, `fn_vender_paquete_taquilla`).
 */
export function parametrosPago(p: DatosPagoTaquilla) {
  const efectivo = p.metodoTipo === "EFECTIVO";
  // Punto de venta: solo referencia del comprobante y fecha (sin cuenta ni banco).
  const puntoVenta = p.metodoTipo === "PUNTO_DE_VENTA";
  const fecha = texto(p.fecha);
  const comprobante = efectivo ? null : texto(p.comprobantePath);
  return {
    p_metodo_tipo: p.metodoTipo,
    p_metodo_pago_id: !efectivo && !puntoVenta && p.metodoPagoId && UUID_RE.test(p.metodoPagoId) ? p.metodoPagoId : null,
    p_moneda: efectivo ? (p.moneda === "USD" ? "USD" : "VES") : null,
    p_monto_recibido:
      efectivo && typeof p.montoRecibido === "number" && Number.isFinite(p.montoRecibido) ? p.montoRecibido : null,
    p_numero_referencia: efectivo ? null : texto(p.referencia),
    p_fecha_transaccion: efectivo ? null : fecha && FECHA_RE.test(fecha) ? fecha : null,
    p_banco_emisor: efectivo || puntoVenta || p.metodoTipo === "ZELLE" ? null : texto(p.banco),
    // Solo se envía con foto: sin ella la llamada no depende del parámetro nuevo.
    ...(comprobante ? { p_comprobante_path: comprobante } : {}),
  };
}

/** Traduce un error del cobro (`EB_*`) al campo afectado del formulario `CobroTaquillaForm`. */
export function errorCampoDeCobro(
  res: Extract<ResultadoTaquilla<unknown>, { success: false }>
): ErrorCampoCobro | null {
  const campo = res.detalle?.campo;
  if (res.codigo === "EB_MONTO_INSUFICIENTE") {
    const esperado = typeof res.detalle?.esperado === "number" ? res.detalle.esperado : Number(res.detalle?.esperado);
    const moneda = res.detalle?.moneda === "USD" ? "USD" : "VES";
    return {
      campo: "monto",
      mensaje: Number.isFinite(esperado)
        ? `El total a cobrar es ${moneda === "USD" ? formatUsd(esperado) : formatBs(esperado)}. El monto recibido no alcanza.`
        : res.error,
    };
  }
  if (campo === "monto" || campo === "referencia" || campo === "banco" || campo === "fecha") {
    return { campo, mensaje: res.error };
  }
  if (
    res.codigo === "EB_DATOS_PAGO_INVALIDOS" ||
    res.codigo === "EB_METODO_INVALIDO" ||
    res.codigo === "EB_COMPROBANTE_INVALIDO"
  ) {
    return { campo: null, mensaje: res.error };
  }
  return null;
}
