"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { humanizeError, parseDetalleEB } from "@/lib/errores";
import { leerMonto } from "@/lib/dinero";
import { formatCiudad, mismaCiudad, terminalVE, terminalesParaSalir } from "@/lib/ciudades";
import { datosFaltantesRuta } from "@/lib/rutas";

const MSG_MISMA_CIUDAD = "El origen y el destino deben ser ciudades distintas.";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HORA_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CAPACIDAD_MAX = 80;
const MAX_SALIDAS_INICIALES = 50;
const MSG_RUTA_NO_ENCONTRADA = "No encontramos esa ruta en tu cooperativa. Actualiza la página.";
/** Tope razonable del pasaje en USD (evita un error de tipeo como 1500 en vez de 15,00). */
const PRECIO_MAXIMO_USD = 1000;

export type CampoErrorRuta = "duracion" | "destino" | "terminal" | "terminal_destino" | "salidas";

type SalidaInicial = { hora: string; dias: number[]; capacidad: number };

/**
 * Duración en minutos: "Horas" (0–48) + "Minutos" (0–59), o el campo antiguo en minutos.
 * `null` si se dejó en blanco (una ruta inactiva puede no tenerla todavía); NaN si no es válida.
 */
function leerDuracion(formData: FormData): number | null {
  const horasTxt = formData.get("duracion_horas");
  const minutosTxt = formData.get("duracion_minutos");
  if (horasTxt !== null || minutosTxt !== null) {
    const h = String(horasTxt ?? "").trim();
    const m = String(minutosTxt ?? "").trim();
    if (h === "" && m === "") return null;
    const horas = h === "" ? 0 : Number(h);
    const minutos = m === "" ? 0 : Number(m);
    if (!Number.isInteger(horas) || horas < 0 || horas > 48) return NaN;
    if (!Number.isInteger(minutos) || minutos < 0 || minutos > 59) return NaN;
    return horas * 60 + minutos;
  }
  const antiguo = String(formData.get("duracion_estimada_min") ?? "").trim();
  return antiguo === "" ? null : parseInt(antiguo, 10);
}

/** "15,50" | "15.50" | "1.250,00" -> número (lector único de montos; NaN si no es válido). */
function parsePrecio(valor: FormDataEntryValue | null): number {
  return leerMonto(String(valor ?? "")) ?? NaN;
}

/**
 * Terminal elegido para una ciudad: su nombre legible, `null` si no se indicó, o `undefined`
 * si no es del catálogo o no queda en esa ciudad ni en su estado.
 */
function leerTerminal(claveTerminal: string, ciudad: string, estado: string): string | null | undefined {
  if (!claveTerminal) return null;
  const terminal = terminalVE(claveTerminal);
  if (!terminal) return undefined;
  const opciones = terminalesParaSalir(ciudad, estado);
  const valido = [...opciones.ciudad, ...opciones.estado].some((t) => t.clave === terminal.clave);
  return valido ? terminal.nombre : undefined;
}

/** Valida las salidas iniciales enviadas al crear una ruta (formato, rangos y solapes entre ellas). */
function leerSalidasIniciales(formData: FormData): { salidas: SalidaInicial[]; error?: undefined } | { salidas?: undefined; error: string } {
  const bruto = String(formData.get("salidas_json") ?? "").trim();
  if (!bruto) return { salidas: [] };

  let parsed: unknown;
  try {
    parsed = JSON.parse(bruto);
  } catch {
    return { error: "Revisa las salidas de la ruta." };
  }
  if (!Array.isArray(parsed)) return { error: "Revisa las salidas de la ruta." };
  if (parsed.length > MAX_SALIDAS_INICIALES) {
    return { error: `Puedes agregar hasta ${MAX_SALIDAS_INICIALES} salidas a la vez.` };
  }

  const salidas: SalidaInicial[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== "object") return { error: "Revisa las salidas de la ruta." };
    const obj = item as Record<string, unknown>;
    const hora = String(obj.hora ?? "").trim();
    if (!HORA_RE.test(hora)) return { error: "Elige una hora de salida válida en todas las salidas." };
    const diasBrutos = Array.isArray(obj.dias) ? obj.dias : [];
    const dias = [...new Set(diasBrutos.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
    if (dias.length === 0) return { error: "Elige al menos un día de la semana en todas las salidas." };
    const capacidad = Number(obj.capacidad);
    if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > CAPACIDAD_MAX) {
      return { error: `Los asientos deben estar entre 1 y ${CAPACIDAD_MAX}.` };
    }
    const solapa = salidas.some((s) => s.hora === hora && s.dias.some((d) => dias.includes(d)));
    if (solapa) {
      return { error: "Hay dos salidas a la misma hora que comparten algún día. Cámbiala o quita una." };
    }
    salidas.push({ hora, dias, capacidad });
  }
  return { salidas };
}

function campoDesdeRpc(error: unknown): CampoErrorRuta | undefined {
  const campo = parseDetalleEB(error).campo;
  if (campo === "duracion" || campo === "destino" || campo === "terminal" || campo === "terminal_destino" || campo === "salidas") {
    return campo;
  }
  if (campo === "hora" || campo === "dias" || campo === "capacidad" || campo === "desde" || campo === "hasta") {
    return "salidas";
  }
  return undefined;
}

export async function guardarRuta(formData: FormData, rutaId?: string) {
  if (rutaId !== undefined && !UUID_RE.test(rutaId ?? "")) return { error: MSG_RUTA_NO_ENCONTRADA };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Tu sesión expiró. Inicia sesión de nuevo." };

  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || profile.role !== "admin_cooperativa" || !profile.cooperativa_id) {
    return { error: "Solo el administrador de la cooperativa puede crear o editar rutas." };
  }

  // Claves de lib/data/venezuela.ts ("carabobo", "valencia"): texto corto, sin espacios raros.
  const clave = (k: string) => String(formData.get(k) ?? "").trim().slice(0, 80);
  const estado_origen = clave("estado_origen");
  const ciudad_origen = clave("ciudad_origen");
  const estado_destino = clave("estado_destino");
  const ciudad_destino = clave("ciudad_destino");
  const duracion_estimada_min = leerDuracion(formData);
  // Precio de referencia en USD: el pasajero paga en Bs a la tasa BCV del día.
  // En blanco = sin precio todavía (solo vale mientras la ruta está inactiva).
  const precioTexto = String(formData.get("precio_pasaje") ?? "").trim();
  const precio_pasaje = precioTexto === "" ? null : Math.round(parsePrecio(precioTexto) * 100) / 100;
  const activa = formData.get("activa") === "on";

  if (!estado_origen || !ciudad_origen || !estado_destino || !ciudad_destino) {
    return { error: "Elige el estado y la ciudad de origen y de destino." };
  }
  // Una ruta inactiva se puede guardar sin duración ni precio (borrador); para activarla, los dos son obligatorios.
  if (duracion_estimada_min === null) {
    if (activa) {
      return {
        error: "Para activar la ruta escribe cuánto dura el viaje (por ejemplo, 8 h 30 min), o déjala inactiva.",
        campo: "duracion" as const,
      };
    }
  } else if (isNaN(duracion_estimada_min) || duracion_estimada_min <= 0) {
    return {
      error: "Escribe cuánto dura el viaje: horas de 0 a 48 y minutos de 0 a 59 (por ejemplo, 8 h 30 min).",
      campo: "duracion" as const,
    };
  }
  if (precio_pasaje === null) {
    if (activa) return { error: "Para activar la ruta escribe el precio del pasaje en dólares, o déjala inactiva." };
  } else if (isNaN(precio_pasaje) || precio_pasaje <= 0 || precio_pasaje > PRECIO_MAXIMO_USD) {
    return { error: "Escribe el precio del pasaje en dólares, por ejemplo 15 o 15,50." };
  }
  if (mismaCiudad(ciudad_origen, ciudad_destino)) {
    return { error: MSG_MISMA_CIUDAD, campo: "destino" as const };
  }

  // Terminales de salida y de llegada (opcionales): del catálogo, en la ciudad o en su estado.
  // Se guarda el nombre legible: es lo que ve el pasajero en la app al buscar el viaje.
  const terminal_origen = leerTerminal(clave("terminal"), ciudad_origen, estado_origen);
  if (terminal_origen === undefined) {
    return {
      error: `Ese terminal de salida no queda en ${formatCiudad(ciudad_origen)} ni en su estado. Elige otro o déjalo sin indicar.`,
      campo: "terminal" as const,
    };
  }
  const terminal_destino = leerTerminal(clave("terminal_destino"), ciudad_destino, estado_destino);
  if (terminal_destino === undefined) {
    return {
      error: `Ese terminal de llegada no queda en ${formatCiudad(ciudad_destino)} ni en su estado. Elige otro o déjalo sin indicar.`,
      campo: "terminal_destino" as const,
    };
  }

  if (rutaId) {
    const payload = {
      cooperativa_id: profile.cooperativa_id,
      estado_origen,
      ciudad_origen,
      estado_destino,
      ciudad_destino,
      terminal_origen,
      terminal_destino,
      duracion_estimada_min,
      precio_pasaje,
      activa,
    };
    const { data: filas, error } = await supabase
      .from("rutas")
      .update(payload)
      .eq("id", rutaId)
      .eq("cooperativa_id", profile.cooperativa_id)
      .select("id");
    if (error) return { error: humanizeError(error, "actualizar la ruta") };
    if (!filas || filas.length === 0) return { error: MSG_RUTA_NO_ENCONTRADA };

    revalidatePath("/cooperativas/rutas");
    revalidatePath("/cooperativas/viajes");
    revalidatePath("/cooperativas/dashboard");
    return { success: true };
  }

  // Alta nueva: crea la ruta y sus salidas iniciales en una sola transacción.
  const salidasRes = leerSalidasIniciales(formData);
  if (salidasRes.error) return { error: salidasRes.error, campo: "salidas" as const };

  const { data, error } = await supabase.rpc("fn_crear_ruta_con_horarios", {
    p_estado_origen: estado_origen,
    p_ciudad_origen: ciudad_origen,
    p_estado_destino: estado_destino,
    p_ciudad_destino: ciudad_destino,
    p_terminal_origen: terminal_origen,
    p_terminal_destino: terminal_destino,
    p_duracion_estimada_min: duracion_estimada_min,
    p_precio_pasaje: precio_pasaje,
    p_activa: activa,
    p_horarios: salidasRes.salidas,
  });
  if (error) {
    console.error("[guardarRuta] fn_crear_ruta_con_horarios:", error);
    return { error: humanizeError(error, "crear la ruta"), campo: campoDesdeRpc(error) };
  }

  const res = (data ?? {}) as {
    ruta?: unknown;
    horarios_creados?: number;
    viajes_creados?: number;
    hasta?: string | null;
  };
  revalidatePath("/cooperativas/rutas");
  revalidatePath("/cooperativas/viajes");
  revalidatePath("/cooperativas/dashboard");
  return {
    success: true,
    creada: res.ruta,
    horariosCreados: Number(res.horarios_creados ?? 0),
    viajesCreados: Number(res.viajes_creados ?? 0),
    hasta: typeof res.hasta === "string" ? res.hasta : null,
  };
}

export async function checkDesactivarRuta(rutaId: string) {
  if (!UUID_RE.test(rutaId ?? "")) return { error: MSG_RUTA_NO_ENCONTRADA };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Tu sesión expiró. Inicia sesión de nuevo." };

  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile?.cooperativa_id) return { error: MSG_RUTA_NO_ENCONTRADA };

  // Salidas futuras de la ruta. Las generadas por un horario suelen estar vacías y no deben
  // alarmar: solo cuentan como "con pasajeros" las que tienen boletos RESERVADO/PAGADO/USADO.
  const { data: viajes, error } = await supabase
    .from("viajes")
    .select("id")
    .eq("cooperativa_id", profile.cooperativa_id)
    .eq("ruta_id", rutaId)
    .eq("estado", "PROGRAMADO")
    .gt("fecha_hora_salida", new Date().toISOString())
    // Tope de seguridad (PostgREST corta en 1000): 30 días de horarios caben de sobra.
    .limit(1000);
  if (error) return { error: humanizeError(error, "revisar los viajes de la ruta") };

  const ids = (viajes ?? []).map((v) => v.id as string);
  let conPasajeros = 0;
  if (ids.length > 0) {
    const { data: boletos, error: errorBoletos } = await supabase
      .from("boletos")
      .select("viaje_id")
      .in("viaje_id", ids)
      .in("estado", ["RESERVADO", "PAGADO", "USADO"])
      .limit(5000);
    if (errorBoletos) return { error: humanizeError(errorBoletos, "revisar los viajes de la ruta") };
    conPasajeros = new Set((boletos ?? []).map((b) => b.viaje_id as string)).size;
  }

  return {
    hasViajes: conPasajeros > 0,
    /** Viajes futuros con pasajeros. */
    count: conPasajeros,
    /** Salidas futuras sin pasajeros (no alarman). */
    vacias: ids.length - conPasajeros,
  };
}

export async function toggleActivaRuta(rutaId: string, activa: boolean) {
  if (!UUID_RE.test(rutaId ?? "")) return { error: MSG_RUTA_NO_ENCONTRADA };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Tu sesión expiró. Inicia sesión de nuevo." };

  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || profile.role !== "admin_cooperativa") {
    return { error: "Solo el administrador de la cooperativa puede activar o desactivar rutas." };
  }

  // Activar exige los datos completos: una ruta en borrador no se puede publicar sin duración ni precio.
  if (activa === true) {
    const { data: ruta, error: errorRuta } = await supabase
      .from("rutas")
      .select("duracion_estimada_min, precio_pasaje")
      .eq("id", rutaId)
      .eq("cooperativa_id", profile.cooperativa_id)
      .maybeSingle();
    if (errorRuta) return { error: humanizeError(errorRuta, "revisar la ruta") };
    if (!ruta) return { error: MSG_RUTA_NO_ENCONTRADA };
    const faltan = datosFaltantesRuta(ruta);
    if (faltan.length > 0) {
      return {
        error: `Para activar esta ruta falta ${faltan.join(" y ")}. Edítala y complétalo.`,
        incompleta: true as const,
      };
    }
  }

  const { data: filas, error } = await supabase
    .from("rutas")
    .update({ activa: activa === true })
    .eq("id", rutaId)
    .eq("cooperativa_id", profile.cooperativa_id)
    .select("id");
  if (error) return { error: humanizeError(error, "cambiar el estado de la ruta") };
  if (!filas || filas.length === 0) return { error: MSG_RUTA_NO_ENCONTRADA };

  revalidatePath("/cooperativas/rutas");
  revalidatePath("/cooperativas/viajes");
  revalidatePath("/cooperativas/dashboard");
  return { success: true };
}
