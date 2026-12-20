// ─── Mensajes de los errores EB_* de la compra y el pago ─────────────────────
// Las RPC fallan con `message = 'EB_<CODIGO>'`, `hint` (texto para el usuario) y `details`.
// Las server actions devuelven el código y el detalle; aquí se convierten en texto.

import { humanizeError, type DetalleEB } from "@/lib/errores";

/** Campos del formulario de pago que el servidor puede señalar en `details.campo`. */
export type CampoErrorPago = "referencia" | "fecha" | "banco" | "monto" | "comprobante";

const TEXTOS: Record<string, string> = {
  EB_TASA_CAMBIO: "La tasa BCV se actualizó. Revisa el nuevo total antes de reportar el pago.",
  EB_ASIENTO_OCUPADO: "Alguien tomó uno de tus asientos. Vuelve al mapa y elige otros.",
  EB_DATOS_PASAJERO: "Falta el nombre o la cédula de algún pasajero. Complétalos para continuar.",
  EB_PAGO_YA_REGISTRADO: "Ya reportaste un pago para esta compra. La cooperativa lo está verificando.",
  EB_TASA_NO_DISPONIBLE: "Aún no tenemos la tasa BCV de hoy para calcular el monto en bolívares. Intenta en unos minutos o paga en la taquilla.",
  EB_REFERENCIA_REPETIDA: "Esa referencia ya fue registrada en otro pago. Revisa el número de tu comprobante.",
  EB_COMPROBANTE_REQUERIDO: "Adjunta el capture del Pago Móvil.",
  EB_METODO_INVALIDO: "Elige una forma de pago de la cooperativa. El efectivo se paga en la taquilla.",
  EB_COSTO_PENDIENTE: "El costo se calcula cuando la taquilla pesa el paquete.",
  EB_PAQUETE_NO_DISPONIBLE: "Este paquete turístico ya no está disponible. Explora otras opciones.",
  EB_PAQUETE_INCOMPLETO: "Este paquete aún está en preparación y no se puede reservar todavía.",
  EB_SALIDA_NO_DISPONIBLE: "Esta fecha de salida ya no está disponible para reservar. Elige otra salida.",
  EB_SIN_CUPOS: "No quedan suficientes cupos disponibles para esta fecha. Reduce la cantidad de personas o elige otra salida.",
  EB_RESERVA_VENCIDA: "Tu reserva venció y los cupos se liberaron. Vuelve a reservar tus cupos.",
  EB_RESERVA_NO_CANCELABLE: "Esta reserva ya no se puede cancelar desde la web. Contacta a la agencia.",
  EB_RESERVA_NO_ACTIVABLE: "No se pudo confirmar esta reserva en este momento. Actualiza la pantalla e intenta de nuevo.",
};

/**
 * Texto para mostrar al pasajero. Prioridad: texto propio del código → `detalle.hint`/texto que
 * mande el servidor (`hint`) → mensaje genérico. `detalle` es `details` ya leído.
 */
export function mensajeErrorCompra(
  codigo: string | null | undefined,
  detalle?: (DetalleEB & { hint?: string; disponibles?: number }) | null,
  hint?: string | null
): string {
  const texto = (hint ?? detalle?.hint)?.trim();
  if (codigo === "EB_DATOS_PASAJERO" && detalle?.asientos?.length) {
    return `Falta el nombre o la cédula del pasajero del asiento ${detalle.asientos.join(", ")}.`;
  }
  if (codigo === "EB_SIN_CUPOS" && typeof detalle?.disponibles === "number") {
    const n = Math.max(0, Math.trunc(detalle.disponibles));
    if (n === 0) return "Se agotaron los cupos para esta fecha. Elige otra salida.";
    return `Solo quedan ${n} ${n === 1 ? "cupo disponible" : "cupos disponibles"} para esta fecha.`;
  }
  if (codigo && TEXTOS[codigo]) return TEXTOS[codigo];
  if (texto) return texto;
  return humanizeError(codigo ? { message: codigo } : null, "completar el pago");
}

/** Campo del formulario de pago que señala el error (`details.campo`), si es uno que conocemos. */
export function campoErrorPago(detalle?: DetalleEB | null): CampoErrorPago | null {
  const campo = detalle?.campo;
  return campo === "referencia" || campo === "fecha" || campo === "banco" || campo === "monto" || campo === "comprobante"
    ? campo
    : null;
}
