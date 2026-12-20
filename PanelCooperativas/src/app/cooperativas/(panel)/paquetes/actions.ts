"use server";

import { revalidatePath, updateTag } from "next/cache";
import { codigoEB, humanizeError, parseDetalleEB, type DetalleEB } from "@/lib/errores";
import {
  limpiarListaTextos,
  validarMotivoCancelacion,
  validarPaqueteInput,
  validarSalidaInput,
} from "@/lib/paquetes/validacion";
import { createClient } from "@/lib/supabase/server";
import {
  LIMITES_PAQUETE,
  TAG_PAQUETES_PUBLICOS,
  esEstadoPaquete,
  normalizarItinerario,
  normalizarPaquete,
  normalizarSalidaPaquete,
  type EstadoPaquete,
  type GuardarPaqueteInput,
  type GuardarSalidaInput,
  type Paquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResultadoPaquete<T> =
  | { success: true; data: T }
  | { success: false; error: string; codigo?: string; detalle?: DetalleEB };

function falloRpc<T>(error: unknown, accion: string): ResultadoPaquete<T> {
  const detalle = parseDetalleEB(error);
  return {
    success: false,
    error: humanizeError(error, accion),
    codigo: codigoEB(error) ?? undefined,
    detalle: Object.keys(detalle).length > 0 ? detalle : undefined,
  };
}

function primerError(errores: Partial<Record<string, string>>, fallback: string): string {
  for (const mensaje of Object.values(errores)) {
    if (typeof mensaje === "string" && mensaje.trim()) return mensaje;
  }
  return fallback;
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function revalidarPaquetes(paqueteId?: string | null): void {
  updateTag(TAG_PAQUETES_PUBLICOS);
  revalidatePath("/cooperativas/paquetes");
  if (paqueteId && UUID_RE.test(paqueteId)) {
    revalidatePath(`/cooperativas/paquetes/${paqueteId}`);
  }
  revalidatePath("/paquetes");
  revalidatePath("/paquetes/[slug]", "page");
  revalidatePath("/");
}

function normalizarOpcional(valor: string | null | undefined): string | null {
  const limpio = (valor ?? "").trim();
  return limpio.length > 0 ? limpio : null;
}

/**
 * Crea o actualiza un paquete turístico de la agencia mediante `fn_guardar_paquete`.
 */
export async function guardarPaquete(
  input: GuardarPaqueteInput
): Promise<ResultadoPaquete<Paquete>> {
  const paqueteId = input.id ? input.id.trim() : null;
  if (paqueteId !== null && !UUID_RE.test(paqueteId)) {
    return {
      success: false,
      error: "No encontramos ese paquete. Actualiza la página e intenta de nuevo.",
      codigo: "EB_NO_ENCONTRADO",
    };
  }

  const incluye = limpiarListaTextos(input.incluye, LIMITES_PAQUETE.MAX_INCLUYE);
  const noIncluye = limpiarListaTextos(input.no_incluye, LIMITES_PAQUETE.MAX_NO_INCLUYE);
  const fotos = limpiarListaTextos(input.fotos, LIMITES_PAQUETE.MAX_FOTOS);
  const itinerario = normalizarItinerario(input.itinerario);

  const payloadValidacion: GuardarPaqueteInput = {
    ...input,
    id: paqueteId,
    titulo: (input.titulo ?? "").trim(),
    descripcion_corta: normalizarOpcional(input.descripcion_corta),
    descripcion: normalizarOpcional(input.descripcion),
    estado_destino: (input.estado_destino ?? "").trim(),
    ciudad_destino: (input.ciudad_destino ?? "").trim(),
    ciudad_salida: normalizarOpcional(input.ciudad_salida),
    punto_encuentro: normalizarOpcional(input.punto_encuentro),
    precio_usd:
      typeof input.precio_usd === "number" && Number.isFinite(input.precio_usd)
        ? Math.round(input.precio_usd * 100) / 100
        : Number.NaN,
    incluye,
    no_incluye: noIncluye,
    itinerario,
    recomendaciones: normalizarOpcional(input.recomendaciones),
    politica_cancelacion: normalizarOpcional(input.politica_cancelacion),
    fotos,
  };

  const validacion = validarPaqueteInput(payloadValidacion);
  if (!validacion.valido) {
    return {
      success: false,
      error: primerError(validacion.errores, "Revisa los datos del paquete."),
      codigo: "EB_DATOS_INVALIDOS",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_guardar_paquete", {
    p_paquete_id: paqueteId,
    p_titulo: payloadValidacion.titulo,
    p_descripcion_corta: payloadValidacion.descripcion_corta,
    p_descripcion: payloadValidacion.descripcion,
    p_estado_destino: payloadValidacion.estado_destino,
    p_ciudad_destino: payloadValidacion.ciudad_destino,
    p_ciudad_salida: payloadValidacion.ciudad_salida,
    p_punto_encuentro: payloadValidacion.punto_encuentro,
    p_tipo_duracion: payloadValidacion.tipo_duracion,
    p_duracion_dias: payloadValidacion.duracion_dias,
    p_duracion_noches: payloadValidacion.duracion_noches,
    p_precio_usd: payloadValidacion.precio_usd,
    p_incluye: payloadValidacion.incluye,
    p_no_incluye: payloadValidacion.no_incluye,
    p_itinerario: payloadValidacion.itinerario,
    p_recomendaciones: payloadValidacion.recomendaciones,
    p_politica_cancelacion: payloadValidacion.politica_cancelacion,
    p_fotos: payloadValidacion.fotos,
  });

  if (error) {
    console.error("[guardarPaquete] fn_guardar_paquete:", error);
    return falloRpc(error, "guardar el paquete");
  }

  const paquete = normalizarPaquete(esObjeto(data) ? data : {});
  revalidarPaquetes(paquete.id || paqueteId);
  return { success: true, data: paquete };
}

/**
 * Cambia el estado editorial de un paquete (`BORRADOR`, `PUBLICADO`, `PAUSADO`, `ARCHIVADO`).
 */
export async function cambiarEstadoPaquete(
  paqueteId: string,
  estado: EstadoPaquete
): Promise<ResultadoPaquete<Paquete>> {
  const id = (paqueteId ?? "").trim();
  if (!UUID_RE.test(id)) {
    return {
      success: false,
      error: "No encontramos ese paquete. Actualiza la página e intenta de nuevo.",
      codigo: "EB_NO_ENCONTRADO",
    };
  }
  if (!esEstadoPaquete(estado)) {
    return {
      success: false,
      error: "El estado seleccionado no es válido.",
      codigo: "EB_DATOS_INVALIDOS",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_cambiar_estado_paquete", {
    p_paquete_id: id,
    p_estado: estado,
  });

  if (error) {
    console.error("[cambiarEstadoPaquete] fn_cambiar_estado_paquete:", error);
    return falloRpc(error, "cambiar el estado del paquete");
  }

  const paquete = normalizarPaquete(esObjeto(data) ? data : { id, estado });
  revalidarPaquetes(paquete.id || id);
  return { success: true, data: paquete };
}

/**
 * Crea o actualiza una salida programada de un paquete mediante `fn_guardar_salida_paquete`.
 */
export async function guardarSalidaPaquete(
  input: GuardarSalidaInput
): Promise<ResultadoPaquete<PaqueteSalida>> {
  const salidaId = input.id ? input.id.trim() : null;
  const paqueteId = (input.paquete_id ?? "").trim();

  if (salidaId !== null && !UUID_RE.test(salidaId)) {
    return {
      success: false,
      error: "No encontramos esa salida. Actualiza la página e intenta de nuevo.",
      codigo: "EB_NO_ENCONTRADO",
    };
  }
  if (!UUID_RE.test(paqueteId)) {
    return {
      success: false,
      error: "No encontramos el paquete de esta salida. Actualiza la página e intenta de nuevo.",
      codigo: "EB_NO_ENCONTRADO",
    };
  }

  const precioOverride =
    input.precio_override_usd === null || input.precio_override_usd === undefined
      ? null
      : typeof input.precio_override_usd === "number" && Number.isFinite(input.precio_override_usd)
        ? Math.round(input.precio_override_usd * 100) / 100
        : Number.NaN;

  const payloadValidacion: GuardarSalidaInput = {
    id: salidaId,
    paquete_id: paqueteId,
    fecha_inicio: (input.fecha_inicio ?? "").trim(),
    fecha_fin: (input.fecha_fin ?? "").trim(),
    hora_salida: normalizarOpcional(input.hora_salida),
    cupos_totales: input.cupos_totales,
    precio_override_usd: precioOverride,
    notas: normalizarOpcional(input.notas),
  };

  const validacion = validarSalidaInput(payloadValidacion, salidaId === null);
  if (!validacion.valido) {
    return {
      success: false,
      error: primerError(validacion.errores, "Revisa los datos de la salida."),
      codigo: "EB_DATOS_INVALIDOS",
    };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_guardar_salida_paquete", {
    p_salida_id: salidaId,
    p_paquete_id: payloadValidacion.paquete_id,
    p_fecha_inicio: payloadValidacion.fecha_inicio,
    p_fecha_fin: payloadValidacion.fecha_fin,
    p_hora_salida: payloadValidacion.hora_salida,
    p_cupos_totales: payloadValidacion.cupos_totales,
    p_precio_override_usd: payloadValidacion.precio_override_usd,
    p_notas: payloadValidacion.notas,
  });

  if (error) {
    console.error("[guardarSalidaPaquete] fn_guardar_salida_paquete:", error);
    return falloRpc(error, "guardar la salida del paquete");
  }

  const salida = normalizarSalidaPaquete(esObjeto(data) ? data : {});
  revalidarPaquetes(salida.paquete_id || paqueteId);
  return { success: true, data: salida };
}

/**
 * Cancela una salida programada con motivo obligatorio mediante `fn_cancelar_salida_paquete`.
 */
export async function cancelarSalidaPaquete(
  salidaId: string,
  motivo: string
): Promise<ResultadoPaquete<{ ok: true; salida_id: string }>> {
  const id = (salidaId ?? "").trim();
  if (!UUID_RE.test(id)) {
    return {
      success: false,
      error: "No encontramos esa salida. Actualiza la página e intenta de nuevo.",
      codigo: "EB_NO_ENCONTRADO",
    };
  }

  const validacion = validarMotivoCancelacion(motivo);
  if (!validacion.valido) {
    return {
      success: false,
      error: primerError(validacion.errores, "Escribe el motivo de la cancelación."),
      codigo: "EB_MOTIVO_REQUERIDO",
    };
  }

  const motivoLimpio = motivo.trim();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_cancelar_salida_paquete", {
    p_salida_id: id,
    p_motivo: motivoLimpio,
  });

  if (error) {
    console.error("[cancelarSalidaPaquete] fn_cancelar_salida_paquete:", error);
    return falloRpc(error, "cancelar la salida del paquete");
  }

  const res = esObjeto(data) ? data : {};
  const paqueteId = typeof res.paquete_id === "string" ? res.paquete_id : null;
  const salidaIdResp = typeof res.salida_id === "string" ? res.salida_id : id;

  revalidarPaquetes(paqueteId);
  return { success: true, data: { ok: true, salida_id: salidaIdResp } };
}
