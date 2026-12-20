"use server";

// ─── Reservas y venta de paquetes turísticos (panel) ─────────────────────────
// Todas las escrituras de dinero, cupos y cambios de estado pasan por RPCs
// SECURITY DEFINER (`fn_vender_paquete_panel`, `fn_cancelar_reserva_paquete_panel`,
// `fn_marcar_reserva_paquete_completada`).

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { codigoEB, humanizeError, parseDetalleEB, type DetalleEB } from "@/lib/errores";
import {
  parametrosPago,
  type DatosPagoTaquilla,
  type ResultadoTaquilla,
} from "@/lib/pagos-taquilla";
import { LIMITES_PAQUETE, type AcompanantePaquete } from "@/lib/types/paquetes";
import {
  CEDULA_ERROR,
  TELEFONO_ERROR,
  cedulaParaGuardar,
  cedulaValida,
  telefonoParaGuardar,
  telefonoValido,
} from "@/lib/ve";
import type { VentaPaqueteResultado } from "@/components/paquetes/venta/tipos";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MSG_CLAVE = "Falta la clave de la operación. Recarga la página e intenta de nuevo.";

function fallo(
  error: unknown,
  accion: string
): { success: false; error: string; codigo?: string; detalle?: DetalleEB } {
  const codigo = codigoEB(error) ?? undefined;
  return {
    success: false,
    error: humanizeError(error, accion),
    codigo,
    detalle: codigo ? parseDetalleEB(error) : undefined,
  };
}

function textoOpcional(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
}

function aNumero(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function aNumeroOpcional(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = aNumero(v, Number.NaN);
  return Number.isFinite(n) ? n : null;
}

function aTexto(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function aTextoOpcional(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function revalidarRutasPaquetes() {
  revalidatePath("/cooperativas/reservas-paquetes");
  revalidatePath("/cooperativas/paquetes");
  revalidatePath("/cooperativas/dashboard");
  revalidatePath("/paquetes");
}

function normalizarResultadoVenta(raw: unknown): VentaPaqueteResultado {
  const obj = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const cobroRaw = (typeof obj.cobro === "object" && obj.cobro !== null ? obj.cobro : {}) as Record<string, unknown>;

  const moneda = cobroRaw.moneda === "USD" ? "USD" : "VES";
  const totalUsd = aNumero(cobroRaw.total_usd, aNumero(obj.total_usd, 0));
  const totalBs = aNumeroOpcional(cobroRaw.total_bs) ?? aNumeroOpcional(obj.total_bs);
  const esperado = aNumero(cobroRaw.esperado, moneda === "USD" ? totalUsd : totalBs ?? 0);
  const recibido = aNumero(cobroRaw.recibido, esperado);
  const vuelto = aNumero(cobroRaw.vuelto, Math.max(Math.round((recibido - esperado) * 100) / 100, 0));

  return {
    reserva_id: aTexto(obj.reserva_id),
    codigo_reserva: aTexto(obj.codigo_reserva),
    qr: aTextoOpcional(obj.qr),
    paquete_id: aTexto(obj.paquete_id),
    paquete_titulo: aTexto(obj.paquete_titulo),
    salida_id: aTexto(obj.salida_id),
    fecha_inicio: aTexto(obj.fecha_inicio),
    fecha_fin: aTexto(obj.fecha_fin),
    hora_salida: aTextoOpcional(obj.hora_salida),
    cantidad_personas: Math.max(1, Math.trunc(aNumero(obj.cantidad_personas, 1))),
    titular_nombre: aTexto(obj.titular_nombre),
    titular_cedula: aTexto(obj.titular_cedula),
    titular_telefono: aTextoOpcional(obj.titular_telefono),
    precio_unitario_usd: aNumero(obj.precio_unitario_usd, 0),
    total_usd: aNumero(obj.total_usd, totalUsd),
    total_bs: aNumeroOpcional(obj.total_bs) ?? totalBs,
    tasa_bcv: aNumeroOpcional(obj.tasa_bcv) ?? aNumeroOpcional(cobroRaw.tasa),
    tasa_bcv_fecha: aTextoOpcional(obj.tasa_bcv_fecha) ?? aTextoOpcional(cobroRaw.tasa_fecha),
    cobro: {
      moneda,
      esperado,
      recibido,
      vuelto,
      total_usd: totalUsd,
      total_bs: totalBs,
      tasa: aNumeroOpcional(cobroRaw.tasa) ?? aNumeroOpcional(obj.tasa_bcv),
      tasa_fecha: aTextoOpcional(cobroRaw.tasa_fecha) ?? aTextoOpcional(obj.tasa_bcv_fecha),
    },
    pago_id: aTexto(obj.pago_id),
    repetido: obj.repetido === true,
  };
}

export interface VenderPaquetePanelInput extends DatosPagoTaquilla {
  salidaId: string;
  cantidadPersonas: number;
  titularNombre: string;
  titularCedula: string;
  titularTelefono: string;
  acompanantes?: AcompanantePaquete[];
  notas?: string | null;
  idemKey: string;
}

/** Registra una venta directa de paquete turístico desde el panel (con cobro aprobado). */
export async function venderPaquetePanel(
  input: VenderPaquetePanelInput
): Promise<ResultadoTaquilla<VentaPaqueteResultado>> {
  if (!UUID_RE.test(input.salidaId ?? "")) {
    return { success: false, error: "Elige una salida válida e intenta de nuevo." };
  }

  const personas = Math.trunc(Number(input.cantidadPersonas));
  if (
    !Number.isFinite(personas) ||
    personas < 1 ||
    personas > LIMITES_PAQUETE.MAX_PERSONAS_RESERVA
  ) {
    return {
      success: false,
      error: `Indica entre 1 y ${LIMITES_PAQUETE.MAX_PERSONAS_RESERVA} personas para la reserva.`,
      detalle: { campo: "cantidad_personas" },
    };
  }

  const nombre = (input.titularNombre ?? "").trim().replace(/\s+/g, " ");
  if (nombre.length < 3) {
    return {
      success: false,
      error: "Escribe el nombre completo del titular (mínimo 3 caracteres).",
      detalle: { campo: "titular_nombre" },
    };
  }

  if (!cedulaValida(input.titularCedula)) {
    return {
      success: false,
      error: CEDULA_ERROR,
      detalle: { campo: "titular_cedula" },
    };
  }
  const cedula = cedulaParaGuardar(input.titularCedula) ?? input.titularCedula.trim();

  if (!telefonoValido(input.titularTelefono)) {
    return {
      success: false,
      error: TELEFONO_ERROR,
      detalle: { campo: "titular_telefono" },
    };
  }
  const telefono = telefonoParaGuardar(input.titularTelefono) ?? input.titularTelefono.trim();

  if ((input.idemKey ?? "").trim().length < 8) {
    return { success: false, error: MSG_CLAVE };
  }

  const acompanantesLimpios = (Array.isArray(input.acompanantes) ? input.acompanantes : [])
    .slice(0, Math.max(0, personas - 1))
    .map((a) => ({
      nombre: (a.nombre ?? "").trim().replace(/\s+/g, " "),
      cedula: a.cedula?.trim()
        ? (cedulaParaGuardar(a.cedula) ?? a.cedula.trim())
        : null,
    }))
    .filter((a) => a.nombre.length > 0);

  const notas = textoOpcional(input.notas);
  if (notas && notas.length > LIMITES_PAQUETE.MAX_NOTAS_RESERVA) {
    return {
      success: false,
      error: `Las notas no pueden superar los ${LIMITES_PAQUETE.MAX_NOTAS_RESERVA} caracteres.`,
      detalle: { campo: "notas" },
    };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fn_vender_paquete_panel", {
      p_salida_id: input.salidaId,
      p_cantidad_personas: personas,
      p_titular_nombre: nombre,
      p_titular_cedula: cedula,
      p_titular_telefono: telefono,
      p_acompanantes: acompanantesLimpios,
      p_notas: notas,
      ...parametrosPago(input),
      p_idempotency_key: input.idemKey.trim(),
    });

    if (error) {
      console.error("[venderPaquetePanel] error:", error);
      return fallo(error, "registrar la venta del paquete");
    }

    revalidarRutasPaquetes();
    return { success: true, data: normalizarResultadoVenta(data) };
  } catch (err) {
    console.error("[venderPaquetePanel] excepción:", err);
    return fallo(err, "registrar la venta del paquete");
  }
}

export interface CancelarReservaResult {
  ok: true;
  reserva_id: string;
  estado: "CANCELADA";
  cupos_devueltos: number;
  monto_reembolso: number;
  ya_procesado: boolean;
}

/** Cancela una reserva (`RESERVADA` o `PAGADA`), devuelve cupos y calcula reembolso si era `PAGADA`. */
export async function cancelarReservaPaquetePanel(input: {
  reservaId: string;
  motivo: string;
  porcentajeReembolso: number;
}): Promise<ResultadoTaquilla<CancelarReservaResult>> {
  if (!UUID_RE.test(input.reservaId ?? "")) {
    return { success: false, error: "No encontramos esa reserva. Actualiza la lista." };
  }

  const motivo = (input.motivo ?? "").trim();
  if (motivo.length < LIMITES_PAQUETE.MIN_MOTIVO) {
    return {
      success: false,
      error: `Escribe el motivo de la cancelación (mínimo ${LIMITES_PAQUETE.MIN_MOTIVO} caracteres).`,
      detalle: { campo: "motivo" },
    };
  }
  if (motivo.length > LIMITES_PAQUETE.MAX_MOTIVO) {
    return {
      success: false,
      error: `El motivo no puede superar los ${LIMITES_PAQUETE.MAX_MOTIVO} caracteres.`,
      detalle: { campo: "motivo" },
    };
  }

  const porcentaje = Number(input.porcentajeReembolso);
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    return {
      success: false,
      error: "El porcentaje de reembolso debe estar entre 0 y 100.",
      detalle: { campo: "porcentaje_reembolso" },
    };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fn_cancelar_reserva_paquete_panel", {
      p_reserva_id: input.reservaId,
      p_motivo: motivo,
      p_porcentaje_reembolso: porcentaje,
    });

    if (error) {
      console.error("[cancelarReservaPaquetePanel] error:", error);
      return fallo(error, "cancelar la reserva");
    }

    const obj = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    revalidarRutasPaquetes();
    return {
      success: true,
      data: {
        ok: true,
        reserva_id: aTexto(obj.reserva_id, input.reservaId),
        estado: "CANCELADA",
        cupos_devueltos: Math.max(0, Math.trunc(aNumero(obj.cupos_devueltos, 0))),
        monto_reembolso: aNumero(obj.monto_reembolso, 0),
        ya_procesado: obj.ya_procesado === true,
      },
    };
  } catch (err) {
    console.error("[cancelarReservaPaquetePanel] excepción:", err);
    return fallo(err, "cancelar la reserva");
  }
}

export interface CompletarReservaResult {
  ok: true;
  reserva_id: string;
  estado: "COMPLETADA";
  ya_procesado: boolean;
}

/** Marca una reserva `PAGADA` como `COMPLETADA`. */
export async function marcarReservaCompletada(
  reservaId: string
): Promise<ResultadoTaquilla<CompletarReservaResult>> {
  if (!UUID_RE.test(reservaId ?? "")) {
    return { success: false, error: "No encontramos esa reserva. Actualiza la lista." };
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("fn_marcar_reserva_paquete_completada", {
      p_reserva_id: reservaId,
    });

    if (error) {
      console.error("[marcarReservaCompletada] error:", error);
      return fallo(error, "marcar la reserva como completada");
    }

    const obj = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    revalidarRutasPaquetes();
    return {
      success: true,
      data: {
        ok: true,
        reserva_id: aTexto(obj.reserva_id, reservaId),
        estado: "COMPLETADA",
        ya_procesado: obj.ya_procesado === true,
      },
    };
  } catch (err) {
    console.error("[marcarReservaCompletada] excepción:", err);
    return fallo(err, "marcar la reserva como completada");
  }
}
