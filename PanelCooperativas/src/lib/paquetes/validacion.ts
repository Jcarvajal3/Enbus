// ─── Validaciones puras para paquetes turísticos y salidas ────────────────────
// Reutilizables en cliente y servidor. Todas las operaciones de fecha trabajan
// sobre cadenas `YYYY-MM-DD` sin depender de la zona horaria del entorno.

import { hoyVE, sumarDiasVE } from "@/lib/fechas";
import {
  LIMITES_PAQUETE,
  esTipoDuracionPaquete,
  type GuardarPaqueteInput,
  type GuardarSalidaInput,
} from "@/lib/types/paquetes";

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export interface ResultadoValidacion {
  valido: boolean;
  errores: Partial<Record<string, string>>;
}

function esFechaCalendarioValida(valor: string): boolean {
  if (!FECHA_ISO_RE.test(valor)) return false;
  const [y, m, d] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, d));
  return (
    fecha.getUTCFullYear() === y &&
    fecha.getUTCMonth() === m - 1 &&
    fecha.getUTCDate() === d
  );
}

function cerrarValidacion(errores: Partial<Record<string, string>>): ResultadoValidacion {
  return { valido: Object.keys(errores).length === 0, errores };
}

/**
 * Recorta espacios, descarta vacíos, evita duplicados (sin distinguir mayúsculas)
 * y limita la lista a `max` elementos.
 */
export function limpiarListaTextos(items: string[], max: number): string[] {
  const limite = Math.max(0, Math.trunc(max));
  if (!Array.isArray(items) || limite === 0) return [];

  const vistos = new Set<string>();
  const resultado: string[] = [];

  for (const raw of items) {
    if (typeof raw !== "string") continue;
    const limpio = raw.trim();
    if (!limpio) continue;
    const clave = limpio.toLowerCase();
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    resultado.push(limpio);
    if (resultado.length >= limite) break;
  }

  return resultado;
}

/**
 * Calcula `fecha_fin` (`YYYY-MM-DD`) sumando `duracionDias - 1` días a `fechaInicio`.
 * Puro sobre calendario UTC: no sufre desfases entre UTC y America/Caracas.
 */
export function calcularFechaFin(fechaInicio: string, duracionDias: number): string {
  const inicio = (fechaInicio ?? "").trim();
  if (!esFechaCalendarioValida(inicio)) return inicio;
  const dias = Math.max(1, Math.trunc(Number.isFinite(duracionDias) ? duracionDias : 1));
  return sumarDiasVE(inicio, dias - 1);
}

/** Valida los campos de creación o edición de un paquete turístico. */
export function validarPaqueteInput(input: GuardarPaqueteInput): ResultadoValidacion {
  const errores: Partial<Record<string, string>> = {};

  const titulo = (input.titulo ?? "").trim();
  if (titulo.length < LIMITES_PAQUETE.MIN_TITULO) {
    errores.titulo = `El título debe tener al menos ${LIMITES_PAQUETE.MIN_TITULO} caracteres.`;
  } else if (titulo.length > LIMITES_PAQUETE.MAX_TITULO) {
    errores.titulo = `El título no puede superar ${LIMITES_PAQUETE.MAX_TITULO} caracteres.`;
  }

  const descCorta = (input.descripcion_corta ?? "").trim();
  if (descCorta.length > LIMITES_PAQUETE.MAX_DESC_CORTA) {
    errores.descripcion_corta = `La descripción corta no puede superar ${LIMITES_PAQUETE.MAX_DESC_CORTA} caracteres.`;
  }

  const desc = (input.descripcion ?? "").trim();
  if (desc.length > LIMITES_PAQUETE.MAX_DESC) {
    errores.descripcion = `La descripción no puede superar ${LIMITES_PAQUETE.MAX_DESC} caracteres.`;
  }

  if (!(input.estado_destino ?? "").trim()) {
    errores.estado_destino = "Elige el estado de destino.";
  }
  if (!(input.ciudad_destino ?? "").trim()) {
    errores.ciudad_destino = "Elige la ciudad de destino.";
  }

  if (!esTipoDuracionPaquete(input.tipo_duracion)) {
    errores.tipo_duracion = "Elige un tipo de duración válido.";
  } else {
    const dias = input.duracion_dias;
    const noches = input.duracion_noches;
    if (!Number.isInteger(dias) || dias < 1 || dias > LIMITES_PAQUETE.MAX_DIAS) {
      errores.duracion_dias = `Los días deben estar entre 1 y ${LIMITES_PAQUETE.MAX_DIAS}.`;
    } else if (input.tipo_duracion === "FULL_DAY" && dias !== 1) {
      errores.duracion_dias = "Un paquete full day dura exactamente 1 día.";
    } else if (input.tipo_duracion === "MULTI_DIA" && dias < 2) {
      errores.duracion_dias = "Un paquete de varios días debe durar al menos 2 días.";
    }

    if (!Number.isInteger(noches) || noches < 0 || noches > LIMITES_PAQUETE.MAX_NOCHES) {
      errores.duracion_noches = `Las noches deben estar entre 0 y ${LIMITES_PAQUETE.MAX_NOCHES}.`;
    } else if (input.tipo_duracion === "FULL_DAY" && noches !== 0) {
      errores.duracion_noches = "Un paquete full day no incluye noches.";
    } else if (Number.isInteger(dias) && noches > dias) {
      errores.duracion_noches = "Las noches no pueden ser mayores que la cantidad de días.";
    }
  }

  if (typeof input.precio_usd !== "number" || !Number.isFinite(input.precio_usd) || input.precio_usd <= 0) {
    errores.precio_usd = "Indica un precio en USD mayor a 0.";
  }

  if (!Array.isArray(input.incluye) || input.incluye.length > LIMITES_PAQUETE.MAX_INCLUYE) {
    errores.incluye = `Puedes agregar hasta ${LIMITES_PAQUETE.MAX_INCLUYE} elementos en lo que incluye.`;
  }

  if (!Array.isArray(input.no_incluye) || input.no_incluye.length > LIMITES_PAQUETE.MAX_NO_INCLUYE) {
    errores.no_incluye = `Puedes agregar hasta ${LIMITES_PAQUETE.MAX_NO_INCLUYE} elementos en lo que no incluye.`;
  }

  if (!Array.isArray(input.itinerario)) {
    errores.itinerario = "Revisa el itinerario del paquete.";
  } else if (input.itinerario.length > LIMITES_PAQUETE.MAX_ITINERARIO) {
    errores.itinerario = `El itinerario admite hasta ${LIMITES_PAQUETE.MAX_ITINERARIO} actividades.`;
  } else {
    const invalido = input.itinerario.some(
      (item) =>
        !item ||
        !Number.isInteger(item.dia) ||
        item.dia < 1 ||
        item.dia > LIMITES_PAQUETE.MAX_DIAS ||
        typeof item.titulo !== "string" ||
        item.titulo.trim().length === 0
    );
    if (invalido) {
      errores.itinerario = "Cada paso del itinerario necesita un día válido y un título.";
    }
  }

  if (!Array.isArray(input.fotos)) {
    errores.fotos = "Revisa la galería de fotos.";
  } else if (input.fotos.length > LIMITES_PAQUETE.MAX_FOTOS) {
    errores.fotos = `Puedes subir hasta ${LIMITES_PAQUETE.MAX_FOTOS} fotos por paquete.`;
  }

  const puntoEncuentro = (input.punto_encuentro ?? "").trim();
  if (puntoEncuentro.length > LIMITES_PAQUETE.MAX_PUNTO_ENCUENTRO) {
    errores.punto_encuentro = `El punto de encuentro no puede superar ${LIMITES_PAQUETE.MAX_PUNTO_ENCUENTRO} caracteres.`;
  }

  const recomendaciones = (input.recomendaciones ?? "").trim();
  if (recomendaciones.length > LIMITES_PAQUETE.MAX_RECOMENDACIONES) {
    errores.recomendaciones = `Las recomendaciones no pueden superar ${LIMITES_PAQUETE.MAX_RECOMENDACIONES} caracteres.`;
  }

  const politica = (input.politica_cancelacion ?? "").trim();
  if (politica.length > LIMITES_PAQUETE.MAX_POLITICA) {
    errores.politica_cancelacion = `La política de cancelación no puede superar ${LIMITES_PAQUETE.MAX_POLITICA} caracteres.`;
  }

  return cerrarValidacion(errores);
}

/** Valida los campos de creación o edición de una salida programada. */
export function validarSalidaInput(input: GuardarSalidaInput, esNueva: boolean): ResultadoValidacion {
  const errores: Partial<Record<string, string>> = {};

  const fechaInicio = (input.fecha_inicio ?? "").trim();
  const fechaFin = (input.fecha_fin ?? "").trim();
  const inicioValido = esFechaCalendarioValida(fechaInicio);
  const finValido = esFechaCalendarioValida(fechaFin);

  if (!inicioValido) {
    errores.fecha_inicio = "Elige una fecha de inicio válida.";
  } else if (esNueva && fechaInicio < hoyVE()) {
    errores.fecha_inicio = "La fecha de inicio no puede ser anterior a hoy.";
  }

  if (!finValido) {
    errores.fecha_fin = "Elige una fecha de cierre válida.";
  } else if (inicioValido && fechaFin < fechaInicio) {
    errores.fecha_fin = "La fecha de cierre no puede ser anterior a la de inicio.";
  }

  const hora = (input.hora_salida ?? "").trim();
  if (hora && !HORA_RE.test(hora)) {
    errores.hora_salida = "Indica una hora de salida válida (HH:MM).";
  }

  if (
    !Number.isInteger(input.cupos_totales) ||
    input.cupos_totales < LIMITES_PAQUETE.MIN_CUPOS_SALIDA ||
    input.cupos_totales > LIMITES_PAQUETE.MAX_CUPOS_SALIDA
  ) {
    errores.cupos_totales = `Los cupos deben estar entre ${LIMITES_PAQUETE.MIN_CUPOS_SALIDA} y ${LIMITES_PAQUETE.MAX_CUPOS_SALIDA}.`;
  }

  if (input.precio_override_usd !== null && input.precio_override_usd !== undefined) {
    if (
      typeof input.precio_override_usd !== "number" ||
      !Number.isFinite(input.precio_override_usd) ||
      input.precio_override_usd <= 0
    ) {
      errores.precio_override_usd = "El precio especial debe ser mayor a 0 USD.";
    }
  }

  const notas = (input.notas ?? "").trim();
  if (notas.length > LIMITES_PAQUETE.MAX_NOTAS_SALIDA) {
    errores.notas = `Las notas no pueden superar ${LIMITES_PAQUETE.MAX_NOTAS_SALIDA} caracteres.`;
  }

  return cerrarValidacion(errores);
}

/** Valida el motivo de cancelación de una salida o reserva de paquete. */
export function validarMotivoCancelacion(motivo: string): ResultadoValidacion {
  const errores: Partial<Record<string, string>> = {};
  const limpio = (motivo ?? "").trim();

  if (limpio.length < LIMITES_PAQUETE.MIN_MOTIVO) {
    errores.motivo = `Escribe el motivo de la cancelación (mínimo ${LIMITES_PAQUETE.MIN_MOTIVO} caracteres).`;
  } else if (limpio.length > LIMITES_PAQUETE.MAX_MOTIVO) {
    errores.motivo = `El motivo no puede superar ${LIMITES_PAQUETE.MAX_MOTIVO} caracteres.`;
  }

  return cerrarValidacion(errores);
}
