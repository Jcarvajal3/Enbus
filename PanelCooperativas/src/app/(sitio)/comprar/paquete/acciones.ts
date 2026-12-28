"use server";

// ─── Checkout web de paquetes turísticos: server actions del pasajero ────────
// Cliente de sesión (`createClient`): las RPC corren como el pasajero autenticado.
// Toda regla de cupos, tasa BCV, pagos e idempotencia vive en Postgres (`fn_reservar_paquete_web`,
// `fn_checkout_paquete_web`, `fn_liberar_reserva_paquete`). Aquí solo validamos entradas y
// traducimos los errores `EB_*` con `mensajeErrorCompra`.

import { revalidatePath } from "next/cache";
import { normalizarPago } from "@/components/pasajero/cuenta/servidor";
import {
  type AcompananteEntrada,
  type ResultadoAccion,
  type ResultadoCheckoutPaquete,
  type ResumenReservaPaquete,
} from "@/components/pasajero/compra-paquete/tipos";
import { codigoEB, humanizeError, MSG, parseDetalleEB } from "@/lib/errores";
import { mensajeErrorCompra } from "@/lib/pasajero/errores-compra";
import { estadoVerificacionPago } from "@/lib/pasajero/estados";
import { RUTAS_PASAJERO, urlReservaPaquete } from "@/lib/pasajero/rutas";
import { createClient } from "@/lib/supabase/server";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import { cedulaValida, telefonoValido } from "@/lib/ve";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAVE_RE = /^[A-Za-z0-9_-]{8,100}$/;

type Fila = Record<string, unknown>;

const esFila = (v: unknown): v is Fila => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const numero = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

function invalido(error = "No pudimos procesar la solicitud. Revisa los datos e intenta de nuevo."): {
  success: false;
  error: string;
} {
  return { success: false, error };
}

function fallo(
  err: unknown,
  accion: string
): { success: false; error: string; codigo?: string; detalle?: ReturnType<typeof parseDetalleEB> & { disponibles?: number } } {
  const codigo = codigoEB(err);
  if (!codigo) return { success: false, error: humanizeError(err, accion) };
  const detalle = parseDetalleEB(err) as ReturnType<typeof parseDetalleEB> & { disponibles?: number };
  const hint = esFila(err) && typeof err.hint === "string" ? err.hint : null;
  return { success: false, error: mensajeErrorCompra(codigo, detalle, hint), codigo, detalle };
}

async function haySesion() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const uid = error ? null : data?.claims?.sub;
  return { supabase, uid: typeof uid === "string" && uid ? uid : null };
}

const SIN_SESION = { success: false, error: MSG.sesionVencida, codigo: "EB_NO_AUTENTICADO" } as const;

// ─── 1. Reservar paquete (aparta cupos 30 min) ───────────────────────────────

export interface ReservarPaqueteWebInput {
  salidaId: string;
  cantidadPersonas: number;
  titularNombre: string;
  titularCedula: string;
  titularTelefono: string;
  acompanantes?: AcompananteEntrada[];
  notas?: string | null;
}

export async function reservarPaqueteWeb(
  entrada: ReservarPaqueteWebInput
): Promise<ResultadoAccion<ResumenReservaPaquete>> {
  if (!esFila(entrada) || !UUID_RE.test(texto(entrada.salidaId))) {
    return invalido("Salida inválida. Vuelve al catálogo e intenta de nuevo.");
  }

  const cantidad = Math.trunc(Number(entrada.cantidadPersonas));
  if (!Number.isFinite(cantidad) || cantidad < 1 || cantidad > LIMITES_PAQUETE.MAX_PERSONAS_RESERVA) {
    return invalido(`Elige entre 1 y ${LIMITES_PAQUETE.MAX_PERSONAS_RESERVA} personas para tu reserva.`);
  }

  const titularNombre = texto(entrada.titularNombre).trim().replace(/\s+/g, " ");
  if (titularNombre.length < 3 || titularNombre.length > 120) {
    return invalido("Escribe el nombre completo del titular (entre 3 y 120 caracteres).");
  }

  const titularCedula = texto(entrada.titularCedula).trim();
  if (!cedulaValida(titularCedula)) {
    return invalido("Escribe una cédula válida para el titular (ej. V-12345678).");
  }

  const titularTelefono = texto(entrada.titularTelefono).trim();
  if (!telefonoValido(titularTelefono)) {
    return invalido("Escribe un teléfono válido de Venezuela para el titular (ej. 0414-1234567).");
  }

  const rawAcomp = Array.isArray(entrada.acompanantes) ? entrada.acompanantes : [];
  const acompanantes: { nombre: string; cedula?: string }[] = [];
  for (const item of rawAcomp) {
    if (!esFila(item)) continue;
    const nombre = texto(item.nombre).trim().replace(/\s+/g, " ");
    const cedula = texto(item.cedula).trim();
    if (!nombre && !cedula) continue;
    if (nombre.length < 2 || nombre.length > 120) {
      return invalido("Escribe el nombre completo de cada acompañante que registres.");
    }
    if (cedula && !cedulaValida(cedula)) {
      return invalido(`La cédula de ${nombre} no es válida.`);
    }
    acompanantes.push(cedula ? { nombre, cedula } : { nombre });
  }
  if (acompanantes.length > cantidad - 1) {
    return invalido("Hay más acompañantes que cupos adicionales en tu reserva.");
  }

  const notasLimpias = texto(entrada.notas).trim();
  if (notasLimpias.length > LIMITES_PAQUETE.MAX_NOTAS_RESERVA) {
    return invalido(`Las notas no pueden superar los ${LIMITES_PAQUETE.MAX_NOTAS_RESERVA} caracteres.`);
  }

  const { supabase, uid } = await haySesion();
  if (!uid) return SIN_SESION;

  const { data, error } = await supabase.rpc("fn_reservar_paquete_web", {
    p_salida_id: entrada.salidaId,
    p_cantidad_personas: cantidad,
    p_titular_nombre: titularNombre,
    p_titular_cedula: titularCedula,
    p_titular_telefono: titularTelefono,
    p_acompanantes: acompanantes,
    p_notas: notasLimpias || null,
  });

  if (error) return fallo(error, "apartar tus cupos");

  const d = esFila(data) ? data : {};
  const resumen: ResumenReservaPaquete = {
    reservaId: texto(d.reserva_id),
    codigoReserva: texto(d.codigo_reserva),
    paqueteId: texto(d.paquete_id),
    paqueteTitulo: texto(d.paquete_titulo),
    salidaId: texto(d.salida_id),
    cooperativaId: texto(d.cooperativa_id),
    fechaInicio: texto(d.fecha_inicio),
    fechaFin: texto(d.fecha_fin),
    horaSalida: texto(d.hora_salida) || null,
    cantidadPersonas: Math.max(1, Math.trunc(numero(d.cantidad_personas, cantidad))),
    precioUnitarioUsd: numero(d.precio_unitario_usd, 0),
    totalUsd: numero(d.total_usd, 0),
    totalBs: numero(d.total_bs, 0),
    tasaBcv: numero(d.tasa_bcv, 0),
    tasaBcvFecha: texto(d.tasa_bcv_fecha),
    reservaExpiraAt: texto(d.reserva_expira_at),
    serverNow: texto(d.server_now),
  };

  revalidatePath(RUTAS_PASAJERO.misPaquetes);
  return { success: true, data: resumen };
}

// ─── 2. Reportar pago digital (idempotente) ──────────────────────────────────

export interface CheckoutPaqueteWebInput {
  reservaId: string;
  metodoPagoId: string;
  numeroReferencia: string;
  fechaTransaccion: string;
  bancoEmisor: string;
  montoDeclarado: number;
  comprobantePath: string | null;
  idempotencyKey: string;
}

export async function checkoutPaqueteWeb(
  entrada: CheckoutPaqueteWebInput
): Promise<ResultadoAccion<ResultadoCheckoutPaquete>> {
  if (
    !esFila(entrada) ||
    !UUID_RE.test(texto(entrada.reservaId)) ||
    !UUID_RE.test(texto(entrada.metodoPagoId)) ||
    !CLAVE_RE.test(texto(entrada.idempotencyKey))
  ) {
    return invalido();
  }

  const { supabase, uid } = await haySesion();
  if (!uid) return SIN_SESION;

  const pago = await normalizarPago(supabase, {
    metodoPagoId: entrada.metodoPagoId,
    numeroReferencia: texto(entrada.numeroReferencia),
    fechaTransaccion: texto(entrada.fechaTransaccion),
    bancoEmisor: texto(entrada.bancoEmisor),
    montoDeclarado: Number(entrada.montoDeclarado),
    comprobantePath: entrada.comprobantePath ? texto(entrada.comprobantePath).trim() : null,
  });
  if ("error" in pago) return invalido(pago.error);

  const { datos } = pago;
  if (datos.comprobantePath && (datos.comprobantePath.length > 200 || !datos.comprobantePath.startsWith(`${uid}/`))) {
    return invalido("No pudimos leer tu comprobante. Adjúntalo de nuevo.");
  }

  const { data, error } = await supabase.rpc("fn_checkout_paquete_web", {
    p_reserva_id: entrada.reservaId,
    p_metodo_pago_id: datos.metodoPagoId,
    p_numero_referencia: datos.numeroReferencia,
    p_fecha_transaccion: datos.fechaTransaccion,
    p_banco_emisor: datos.bancoEmisor,
    p_monto_declarado: datos.montoDeclarado,
    p_idempotency_key: entrada.idempotencyKey,
    p_comprobante_path: datos.comprobantePath ?? null,
  });

  if (error) return fallo(error, "reportar tu pago");

  const d = esFila(data) ? data : {};
  revalidatePath(RUTAS_PASAJERO.misPaquetes);
  revalidatePath(urlReservaPaquete(entrada.reservaId));

  return {
    success: true,
    data: {
      reservaId: texto(d.reserva_id) || entrada.reservaId,
      codigoReserva: texto(d.codigo_reserva),
      pagoId: texto(d.pago_id),
      estado: texto(d.estado) || "PAGO_EN_VERIFICACION",
      totalUsd: numero(d.total_usd, 0),
      totalBs: numero(d.total_bs, 0),
      tasaBcv: numero(d.tasa_bcv, 0),
      tasaBcvFecha: texto(d.tasa_bcv_fecha),
      moneda: texto(d.moneda) || "VES",
      repetido: d.repetido === true,
    },
  };
}

// ─── 3. Liberar reserva sin pago pendiente ───────────────────────────────────

export async function liberarReservaPaqueteWeb(
  reservaId: string
): Promise<ResultadoAccion<{ ok: boolean; liberada: boolean; cuposLiberados: number }>> {
  if (!UUID_RE.test(texto(reservaId))) return invalido();

  const { supabase, uid } = await haySesion();
  if (!uid) return SIN_SESION;

  const { data, error } = await supabase.rpc("fn_liberar_reserva_paquete", {
    p_reserva_id: reservaId,
  });
  if (error) return fallo(error, "liberar tu reserva");

  const d = esFila(data) ? data : {};
  revalidatePath(RUTAS_PASAJERO.misPaquetes);
  revalidatePath(urlReservaPaquete(reservaId));

  return {
    success: true,
    data: {
      ok: d.ok === true,
      liberada: d.liberada === true,
      cuposLiberados: Math.max(0, Math.trunc(numero(d.cupos_liberados, 0))),
    },
  };
}

export interface EstadoVerificacionReservaPaquete {
  estado: "PENDIENTE" | "APROBADO" | "RECHAZADO" | "OTRO";
  motivoRechazo?: string | null;
}

/** Consulta ligera del estado de verificación de pago de una reserva de paquete propia del pasajero. */
export async function consultarEstadoReservaPaquete(reservaId: string): Promise<EstadoVerificacionReservaPaquete> {
  if (!UUID_RE.test(texto(reservaId))) return { estado: "OTRO" };
  const { supabase, uid } = await haySesion();
  if (!uid) return { estado: "OTRO" };

  try {
    const { data, error } = await supabase
      .from("reservas_paquetes")
      .select("id, estado, pago:pagos!pago_id ( estado_verificacion, verificado, rechazado_at, motivo_rechazo )")
      .eq("id", reservaId)
      .eq("comprador_id", uid)
      .maybeSingle();

    if (error || !data) return { estado: "OTRO" };

    if (data.estado === "PAGADA" || data.estado === "COMPLETADA") {
      return { estado: "APROBADO", motivoRechazo: null };
    }
    if (data.estado === "CANCELADA" || data.estado === "EXPIRADA") {
      return { estado: "OTRO", motivoRechazo: null };
    }

    const pago = Array.isArray(data.pago) ? data.pago[0] : data.pago;
    const verificacion = estadoVerificacionPago(pago);
    if (verificacion === "APROBADO") return { estado: "APROBADO", motivoRechazo: null };
    if (verificacion === "RECHAZADO") {
      const motivo = esFila(pago) ? texto(pago.motivo_rechazo).trim() || null : null;
      return { estado: "RECHAZADO", motivoRechazo: motivo };
    }
    if (verificacion === "PENDIENTE") return { estado: "PENDIENTE", motivoRechazo: null };

    return { estado: "OTRO", motivoRechazo: null };
  } catch {
    return { estado: "OTRO" };
  }
}
