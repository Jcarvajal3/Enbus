// ─── Consultas públicas del sitio (SOLO SERVIDOR) ────────────────────────────
// Usan el cliente con service role: importar únicamente desde server components y
// server actions. Ninguna función lanza: sin configuración devuelven null o [], y
// ante un error lo registran y devuelven algo que la página sabe mostrar u ocultar.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { TasaRef } from "@/lib/dinero.generated";

// ─── Cliente ─────────────────────────────────────────────────────────────────

let cliente: SupabaseClient | null | undefined;

/**
 * Cliente admin de Supabase, o null si faltan las variables. A diferencia de
 * `createAdminClient()` del panel, no lanza: el sitio se ve igual sin configuración
 * y solo oculta lo que depende de los datos.
 */
export function supabaseSitio(): SupabaseClient | null {
  if (cliente !== undefined) return cliente;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  cliente = url && clave ? createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  return cliente;
}

// ─── Tipos ───────────────────────────────────────────────────────────────────

export interface Lugar {
  estado: string | null;
  ciudad: string | null;
}

export interface EncomiendaPublica {
  tracking_id: string;
  estado: string;
  cooperativa: string | null;
  origen: Lugar;
  destino: Lugar;
  creada_at: string;
  actualizada_at: string | null;
  historial: { estado: string; fecha: string }[];
}

export type ResultadoRastreo =
  | { tipo: "encontrada"; encomienda: EncomiendaPublica }
  | { tipo: "no_encontrada" }
  | { tipo: "error" };

export interface RutaPopular {
  ciudad_origen: string;
  ciudad_destino: string;
  desde_usd: number;
  duracion_min: number | null;
  cooperativas: number;
  salidas_proximas: number;
}

export interface Estadisticas {
  cooperativas: number;
  ciudades: number;
  rutas: number;
}

// ─── Utilidades ──────────────────────────────────────────────────────────────

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function texto(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

// ─── Consultas ───────────────────────────────────────────────────────────────

/** Tasa BCV vigente (`fn_tasa_bcv_vigente`), o null. */
export async function tasaBCV(): Promise<TasaRef | null> {
  const supabase = supabaseSitio();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .rpc("fn_tasa_bcv_vigente")
      .maybeSingle<{ tasa: number | string; fecha: string }>();
    if (error) {
      console.error("No se pudo leer la tasa BCV:", error.message);
      return null;
    }
    const tasa = numero(data?.tasa);
    if (!data || tasa === null || tasa <= 0 || !data.fecha) return null;
    return { tasa, fecha: String(data.fecha).slice(0, 10) };
  } catch (err) {
    console.error("No se pudo leer la tasa BCV:", err);
    return null;
  }
}

/** Rastreo público por código de seguimiento (`fn_rastrear_encomienda_publico`). null sin configuración. */
export async function rastrear(codigo: string): Promise<ResultadoRastreo | null> {
  const supabase = supabaseSitio();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("fn_rastrear_encomienda_publico", { p_tracking: codigo });
    if (error) {
      console.error("No se pudo rastrear la encomienda:", error.message);
      return { tipo: "error" };
    }
    if (!data || typeof data !== "object") return { tipo: "no_encontrada" };

    const d = data as Record<string, unknown>;
    const origen = (d.origen ?? {}) as Record<string, unknown>;
    const destino = (d.destino ?? {}) as Record<string, unknown>;
    const historial = Array.isArray(d.historial) ? (d.historial as Record<string, unknown>[]) : [];

    return {
      tipo: "encontrada",
      encomienda: {
        tracking_id: String(d.tracking_id ?? codigo),
        estado: String(d.estado ?? ""),
        cooperativa: texto(d.cooperativa),
        origen: { estado: texto(origen.estado), ciudad: texto(origen.ciudad) },
        destino: { estado: texto(destino.estado), ciudad: texto(destino.ciudad) },
        creada_at: String(d.creada_at ?? ""),
        actualizada_at: texto(d.actualizada_at),
        historial: historial
          .filter((h) => typeof h.estado === "string" && typeof h.fecha === "string")
          .map((h) => ({ estado: String(h.estado), fecha: String(h.fecha) })),
      },
    };
  } catch (err) {
    console.error("No se pudo rastrear la encomienda:", err);
    return { tipo: "error" };
  }
}

/** Rutas con más salidas próximas (`fn_rutas_populares`); [] sin configuración o ante un error. */
export async function rutasPopulares(limite = 8): Promise<RutaPopular[]> {
  const supabase = supabaseSitio();
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc("fn_rutas_populares", { p_limite: limite });
    if (error) {
      console.error("No se pudieron leer las rutas populares:", error.message);
      return [];
    }
    if (!Array.isArray(data)) return [];
    return (data as Record<string, unknown>[])
      .map((r) => ({
        ciudad_origen: String(r.ciudad_origen ?? ""),
        ciudad_destino: String(r.ciudad_destino ?? ""),
        desde_usd: numero(r.desde_usd) ?? NaN,
        duracion_min: numero(r.duracion_min),
        cooperativas: numero(r.cooperativas) ?? 0,
        salidas_proximas: numero(r.salidas_proximas) ?? 0,
      }))
      .filter((r) => r.ciudad_origen && r.ciudad_destino && Number.isFinite(r.desde_usd) && r.desde_usd > 0);
  } catch (err) {
    console.error("No se pudieron leer las rutas populares:", err);
    return [];
  }
}

/** Cifras reales para la portada (`fn_estadisticas_publicas`), o null. */
export async function estadisticas(): Promise<Estadisticas | null> {
  const supabase = supabaseSitio();
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.rpc("fn_estadisticas_publicas");
    if (error) {
      console.error("No se pudieron leer las estadísticas:", error.message);
      return null;
    }
    const d = (data ?? {}) as Record<string, unknown>;
    return {
      cooperativas: numero(d.cooperativas) ?? 0,
      ciudades: numero(d.ciudades) ?? 0,
      rutas: numero(d.rutas) ?? 0,
    };
  } catch (err) {
    console.error("No se pudieron leer las estadísticas:", err);
    return null;
  }
}

export interface PaquetePublico {
  id: string;
  titulo: string;
  subtitulo: string;
  precioUsd: number;
  agencia: string;
  incluye: string[];
}

export interface PosadaPublica {
  id: string;
  titulo: string;
  subtitulo: string;
  ubicacion: string;
  precioUsd: number;
  incluye: string[];
}

export interface TrasladoPublico {
  id: string;
  etiqueta: string;
  titulo: string;
  subtitulo: string;
  precioUsd: number;
  incluye: string[];
}

export interface CatalogoServiciosPublico {
  paquetes: PaquetePublico[];
  posadas: PosadaPublica[];
  traslados: TrasladoPublico[];
}

/**
 * Lee paquetes, posadas y tarifas de traslado reales desde Supabase (migraciones 20261219*).
 * Si las tablas aún no existen o están vacías, devuelve arreglos vacíos y la portada usa
 * su vista previa estática sin errores.
 */
export async function catalogoServiciosPublico(): Promise<CatalogoServiciosPublico> {
  const supabase = supabaseSitio();
  if (!supabase) return { paquetes: [], posadas: [], traslados: [] };

  try {
    const [paqRes, posRes, trRes] = await Promise.all([
      supabase
        .from("paquetes")
        .select("id, titulo, resumen, destino, incluye, cooperativas(nombre), paquete_variantes(precio_usd, activo)")
        .eq("activo", true)
        .eq("publicado", true)
        .limit(8),
      supabase
        .from("posadas")
        .select("id, nombre, ciudad, estado_geo, descripcion, servicios, posada_habitaciones(precio_noche_usd, activo)")
        .eq("activo", true)
        .eq("publicada", true)
        .limit(8),
      supabase
        .from("traslado_tarifas")
        .select("id, tipo, nombre, origen_zona, destino_zona, tipo_vehiculo, max_pasajeros, precio_base_usd, politica_espera")
        .eq("activo", true)
        .limit(6),
    ]);

    const paquetes: PaquetePublico[] = !paqRes.error && Array.isArray(paqRes.data)
      ? paqRes.data
          .map((p: Record<string, unknown>) => {
            const vars = Array.isArray(p.paquete_variantes) ? (p.paquete_variantes as Record<string, unknown>[]) : [];
            const precios = vars
              .filter((v) => v.activo !== false)
              .map((v) => numero(v.precio_usd))
              .filter((n): n is number => n !== null && n > 0);
            const coop = p.cooperativas as { nombre?: string } | { nombre?: string }[] | null;
            const agencia = (Array.isArray(coop) ? coop[0]?.nombre : coop?.nombre) ?? "Aliado EnBus";
            return {
              id: String(p.id),
              titulo: String(p.titulo ?? ""),
              subtitulo: texto(p.resumen) ?? String(p.destino ?? ""),
              precioUsd: precios.length ? Math.min(...precios) : 0,
              agencia,
              incluye: Array.isArray(p.incluye) ? p.incluye.map(String).filter(Boolean) : [],
            };
          })
          .filter((p) => p.titulo && p.precioUsd > 0)
      : [];

    const posadas: PosadaPublica[] = !posRes.error && Array.isArray(posRes.data)
      ? posRes.data
          .map((pos: Record<string, unknown>) => {
            const habs = Array.isArray(pos.posada_habitaciones) ? (pos.posada_habitaciones as Record<string, unknown>[]) : [];
            const precios = habs
              .filter((h) => h.activo !== false)
              .map((h) => numero(h.precio_noche_usd))
              .filter((n): n is number => n !== null && n > 0);
            return {
              id: String(pos.id),
              titulo: String(pos.nombre ?? ""),
              subtitulo: texto(pos.descripcion) ?? String(pos.estado_geo ?? ""),
              ubicacion: String(pos.ciudad ?? pos.estado_geo ?? "Venezuela"),
              precioUsd: precios.length ? Math.min(...precios) : 0,
              incluye: Array.isArray(pos.servicios) ? pos.servicios.map(String).filter(Boolean) : [],
            };
          })
          .filter((p) => p.titulo && p.precioUsd > 0)
      : [];

    const traslados: TrasladoPublico[] = !trRes.error && Array.isArray(trRes.data)
      ? trRes.data
          .map((t: Record<string, unknown>) => ({
            id: String(t.id),
            etiqueta: t.tipo === "aeropuerto" ? "Aeropuerto" : "Interurbano",
            titulo: `${String(t.origen_zona ?? "")} ↔ ${String(t.destino_zona ?? "")}`,
            subtitulo: `${String(t.tipo_vehiculo ?? "van")} · hasta ${numero(t.max_pasajeros) ?? 4} pasajeros`,
            precioUsd: numero(t.precio_base_usd) ?? 0,
            incluye: texto(t.politica_espera)
              ? [String(t.politica_espera), "Tarifa en Bs a tasa BCV"]
              : ["Conductor verificado", "Tarifa cerrada en Bs a tasa BCV"],
          }))
          .filter((t) => t.precioUsd > 0)
      : [];

    return { paquetes, posadas, traslados };
  } catch (err) {
    console.error("No se pudo leer el catálogo de servicios:", err);
    return { paquetes: [], posadas: [], traslados: [] };
  }
}
