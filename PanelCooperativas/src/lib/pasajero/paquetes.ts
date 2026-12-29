import "server-only";

// ─── Consultas públicas de paquetes turísticos (SOLO SERVIDOR) ───────────────
// Sigue el mismo patrón que `src/lib/pasajero/viajes.ts`: cliente de service role
// (`supabaseSitio`) seleccionando únicamente columnas públicas y filtrando aliados
// activos, no de prueba y con el módulo `paquetes_turisticos`. Ninguna función lanza:
// si faltan variables de entorno, la tabla aún no existe o hay error de red, devuelven
// [] o null sin tumbar SSR/ISR.

import { unstable_cache } from "next/cache";

import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { normalizarModulos, tieneModulo } from "@/lib/aliados";
import { hoyVE } from "@/lib/fechas";
import {
  TIPOS_METODO_PASAJERO,
  type MetodoPagoPasajero,
  type TipoMetodoPagoPasajero,
} from "@/lib/pasajero/pagos-comun";
import { supabaseSitio } from "@/lib/sitio/consultas";
import {
  TAG_PAQUETES_PUBLICOS,
  esTipoDuracionPaquete,
  normalizarPaquete,
  normalizarSalidaPaquete,
  precioEfectivoSalida,
  type Paquete,
  type PaqueteSalida,
  type TipoDuracionPaquete,
} from "@/lib/types/paquetes";
import { estadoVE, formatCiudad, normalizarCiudad } from "@/lib/ve.generated";

// ─── Tipos públicos ──────────────────────────────────────────────────────────

export interface AgenciaPublica {
  id: string;
  nombre: string;
  logo_url: string | null;
  calificacion_promedio: number;
  total_calificaciones: number;
}

export interface DestinoPaquete {
  ciudad: string;
  estado: string;
  etiqueta: string;
  estadoNombre: string;
}

export interface PaquetePublicoCard extends Paquete {
  agencia: AgenciaPublica;
  proxima_salida: PaqueteSalida | null;
  /** Precio efectivo más bajo entre las salidas futuras disponibles (o precio base). */
  precio_desde_usd: number;
  /** Total de salidas futuras (DISPONIBLE / LLENA). */
  total_salidas_futuras: number;
}

export interface PaquetePublicoDetalle extends Paquete {
  agencia: AgenciaPublica;
  salidas: PaqueteSalida[];
}

export interface SalidaPublicaParaCompra {
  salida: PaqueteSalida;
  paquete: Paquete;
  agencia: AgenciaPublica;
  precio_efectivo_usd: number;
  vendible: boolean;
  metodos_pago: MetodoPagoPasajero[];
}

export type OrdenPaquetes = "proxima" | "precio";

export interface FiltrosPaquetes {
  destino?: string | null;
  tipo?: TipoDuracionPaquete | string | null;
  fecha?: string | null;
  orden?: OrdenPaquetes | string | null;
}

// ─── Utilidades internas ─────────────────────────────────────────────────────

type Fila = Record<string, unknown>;

const CACHE_SEGUNDOS = 60;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ORDEN_METODO: Record<TipoMetodoPagoPasajero, number> = {
  PAGO_MOVIL: 0,
  TRANSFERENCIA_BANCARIA: 1,
  ZELLE: 2,
};

const SELECT_PAQUETE_PUBLICO = `
  id, cooperativa_id, titulo, slug, descripcion_corta, descripcion,
  estado_destino, ciudad_destino, ciudad_salida, punto_encuentro,
  tipo_duracion, duracion_dias, duracion_noches, precio_usd,
  incluye, no_incluye, itinerario, recomendaciones, politica_cancelacion,
  fotos, estado, destacado, created_at, updated_at,
  cooperativas!inner ( id, nombre, logo_url, calificacion_promedio, total_calificaciones, estado, es_prueba, modulos ),
  paquete_salidas (
    id, paquete_id, cooperativa_id, fecha_inicio, fecha_fin, hora_salida,
    cupos_totales, cupos_disponibles, precio_override_usd, estado, notas,
    motivo_cancelacion, created_at, updated_at
  )
`;

function uno(v: unknown): Fila | null {
  const x = Array.isArray(v) ? v[0] : v;
  return x && typeof x === "object" ? (x as Fila) : null;
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function txt(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function normalizarTextoBusqueda(valor: string | null | undefined): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[-_\s]+/g, " ")
    .trim();
}

function esAliadoPublicoPaquetes(coop: Fila | null): boolean {
  if (!coop) return false;
  if (coop.estado !== "ACTIVA") return false;
  if (coop.es_prueba === true) return false;
  const modulos = normalizarModulos(coop.modulos);
  return tieneModulo(modulos, "paquetes_turisticos");
}

function aAgenciaPublica(coop: Fila): AgenciaPublica {
  return {
    id: String(coop.id ?? ""),
    nombre: txt(coop.nombre) ?? "Agencia aliada",
    logo_url: txt(coop.logo_url),
    calificacion_promedio: num(coop.calificacion_promedio, 0),
    total_calificaciones: Math.max(0, Math.trunc(num(coop.total_calificaciones, 0))),
  };
}

function extraerSalidasFuturas(raw: unknown, hoy: string): PaqueteSalida[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Fila[])
    .map(normalizarSalidaPaquete)
    .filter(
      (s) =>
        (s.estado === "DISPONIBLE" || s.estado === "LLENA") &&
        FECHA_RE.test(s.fecha_inicio) &&
        s.fecha_inicio >= hoy
    )
    .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio));
}

interface PaqueteConSalidasInterno {
  card: PaquetePublicoCard;
  salidas: PaqueteSalida[];
}

function construirEntradaCatalogo(fila: Fila, hoy: string): PaqueteConSalidasInterno | null {
  const coop = uno(fila.cooperativas);
  if (!esAliadoPublicoPaquetes(coop) || !coop) return null;

  const paquete = normalizarPaquete(fila);
  if (!paquete.id || !paquete.slug || paquete.estado !== "PUBLICADO") return null;

  const salidas = extraerSalidasFuturas(fila.paquete_salidas, hoy);

  return {
    card: resumirCard(paquete, aAgenciaPublica(coop), salidas),
    salidas,
  };
}

function resumirCard(
  paquete: Paquete,
  agencia: AgenciaPublica,
  salidas: PaqueteSalida[]
): PaquetePublicoCard {
  // Priorizar salidas disponibles con cupos > 0; si todas están llenas, usar la más próxima.
  const disponibles = salidas.filter((s) => s.estado === "DISPONIBLE" && s.cupos_disponibles > 0);
  const proxima_salida = disponibles[0] ?? salidas[0] ?? null;

  const poolPrecio = disponibles.length > 0 ? disponibles : salidas;
  const precio_desde_usd = poolPrecio.reduce(
    (min, s) => Math.min(min, precioEfectivoSalida(s, paquete)),
    Number.POSITIVE_INFINITY
  );

  return {
    ...paquete,
    agencia,
    proxima_salida,
    precio_desde_usd: Number.isFinite(precio_desde_usd) ? precio_desde_usd : paquete.precio_usd,
    total_salidas_futuras: salidas.length,
  };
}

function compararProxima(a: PaquetePublicoCard, b: PaquetePublicoCard): number {
  const aConCupo = (a.proxima_salida?.cupos_disponibles ?? 0) > 0 && a.proxima_salida?.estado === "DISPONIBLE" ? 0 : 1;
  const bConCupo = (b.proxima_salida?.cupos_disponibles ?? 0) > 0 && b.proxima_salida?.estado === "DISPONIBLE" ? 0 : 1;
  if (aConCupo !== bConCupo) return aConCupo - bConCupo;

  const aFecha = a.proxima_salida?.fecha_inicio ?? "9999-12-31";
  const bFecha = b.proxima_salida?.fecha_inicio ?? "9999-12-31";
  return aFecha.localeCompare(bFecha);
}

// ─── Lecturas sin caché ──────────────────────────────────────────────────────

async function leerPaquetesConSalidasFuturas(): Promise<PaqueteConSalidasInterno[]> {
  const supabase = supabaseSitio();
  if (!supabase) return [];

  try {
    const hoy = hoyVE();
    const { data, error } = await supabase
      .from("paquetes")
      .select(SELECT_PAQUETE_PUBLICO)
      .eq("estado", "PUBLICADO")
      .eq("cooperativas.estado", "ACTIVA")
      .eq("cooperativas.es_prueba", false)
      .order("destacado", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(200);

    if (error) {
      console.error("No se pudieron leer los paquetes públicos:", error.message);
      return [];
    }

    const entradas: PaqueteConSalidasInterno[] = [];
    for (const fila of (data ?? []) as Fila[]) {
      const entrada = construirEntradaCatalogo(fila, hoy);
      if (entrada) entradas.push(entrada);
    }
    return entradas;
  } catch (err) {
    console.error("No se pudieron leer los paquetes públicos:", err);
    return [];
  }
}

async function leerPaquetePorSlug(slug: string): Promise<PaquetePublicoDetalle | null> {
  const supabase = supabaseSitio();
  if (!supabase) return null;

  try {
    const hoy = hoyVE();
    const { data, error } = await supabase
      .from("paquetes")
      .select(SELECT_PAQUETE_PUBLICO)
      .eq("slug", slug)
      .eq("estado", "PUBLICADO")
      .eq("cooperativas.estado", "ACTIVA")
      .eq("cooperativas.es_prueba", false)
      .maybeSingle();

    if (error) {
      console.error("No se pudo leer el paquete público:", error.message);
      return null;
    }
    if (!data) return null;

    const fila = data as unknown as Fila;
    const coop = uno(fila.cooperativas);
    if (!esAliadoPublicoPaquetes(coop) || !coop) return null;

    const paquete = normalizarPaquete(fila);
    if (!paquete.id || !paquete.slug) return null;

    const salidas = extraerSalidasFuturas(fila.paquete_salidas, hoy);
    return {
      ...paquete,
      agencia: aAgenciaPublica(coop),
      salidas,
    };
  } catch (err) {
    console.error("No se pudo leer el paquete público:", err);
    return null;
  }
}

async function leerSalidaParaCompra(salidaId: string): Promise<SalidaPublicaParaCompra | null> {
  const supabase = supabaseSitio();
  if (!supabase) return null;

  try {
    const hoy = hoyVE();
    const { data, error } = await supabase
      .from("paquete_salidas")
      .select(
        `
        id, paquete_id, cooperativa_id, fecha_inicio, fecha_fin, hora_salida,
        cupos_totales, cupos_disponibles, precio_override_usd, estado, notas,
        motivo_cancelacion, created_at, updated_at,
        paquetes!inner (
          id, cooperativa_id, titulo, slug, descripcion_corta, descripcion,
          estado_destino, ciudad_destino, ciudad_salida, punto_encuentro,
          tipo_duracion, duracion_dias, duracion_noches, precio_usd,
          incluye, no_incluye, itinerario, recomendaciones, politica_cancelacion,
          fotos, estado, destacado, created_at, updated_at
        ),
        cooperativas!inner (
          id, nombre, logo_url, calificacion_promedio, total_calificaciones, estado, es_prueba, modulos
        )
      `
      )
      .eq("id", salidaId)
      .maybeSingle();

    if (error) {
      console.error("No se pudo leer la salida del paquete:", error.message);
      return null;
    }
    if (!data) return null;

    const fila = data as unknown as Fila;
    const paqRow = uno(fila.paquetes);
    const coop = uno(fila.cooperativas);
    if (!paqRow || !coop || !esAliadoPublicoPaquetes(coop)) return null;

    const paquete = normalizarPaquete(paqRow);
    const salida = normalizarSalidaPaquete(fila);
    if (paquete.estado !== "PUBLICADO" || !salida.id || !paquete.id) return null;

    const vendible =
      salida.estado === "DISPONIBLE" &&
      salida.cupos_disponibles > 0 &&
      FECHA_RE.test(salida.fecha_inicio) &&
      salida.fecha_inicio >= hoy;

    let metodos_pago: MetodoPagoPasajero[] = [];
    const { data: metodosRaw, error: errMetodos } = await supabase
      .from("metodos_pago_cooperativa")
      .select("id, tipo, banco, titular, numero_cuenta, cedula_rif, email_zelle, instrucciones")
      .eq("cooperativa_id", coop.id as string)
      .eq("activo", true)
      .in("tipo", [...TIPOS_METODO_PASAJERO]);

    if (errMetodos) {
      console.error("No se pudieron leer los métodos de pago de la agencia:", errMetodos.message);
    } else if (Array.isArray(metodosRaw)) {
      metodos_pago = (metodosRaw as Fila[])
        .map((f) => ({
          id: String(f.id ?? ""),
          tipo: String(f.tipo ?? "") as TipoMetodoPagoPasajero,
          banco: txt(f.banco),
          titular: txt(f.titular) ?? "",
          numeroCuenta: txt(f.numero_cuenta),
          cedulaRif: txt(f.cedula_rif),
          emailZelle: txt(f.email_zelle),
          instrucciones: txt(f.instrucciones),
        }))
        .filter((m) => m.id && TIPOS_METODO_PASAJERO.includes(m.tipo))
        .sort((a, b) => ORDEN_METODO[a.tipo] - ORDEN_METODO[b.tipo]);
    }

    return {
      salida,
      paquete,
      agencia: aAgenciaPublica(coop),
      precio_efectivo_usd: precioEfectivoSalida(salida, paquete),
      vendible,
      metodos_pago,
    };
  } catch (err) {
    console.error("No se pudo leer la salida del paquete:", err);
    return null;
  }
}

async function leerSlugsPublicados(): Promise<string[]> {
  const supabase = supabaseSitio();
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from("paquetes")
      .select("slug, cooperativas!inner ( estado, es_prueba, modulos )")
      .eq("estado", "PUBLICADO")
      .eq("cooperativas.estado", "ACTIVA")
      .eq("cooperativas.es_prueba", false)
      .order("updated_at", { ascending: false })
      .limit(500);

    if (error) {
      console.error("No se pudieron leer los slugs de paquetes:", error.message);
      return [];
    }

    const slugs: string[] = [];
    for (const fila of (data ?? []) as Fila[]) {
      const coop = uno(fila.cooperativas);
      const slug = txt(fila.slug);
      if (slug && esAliadoPublicoPaquetes(coop)) slugs.push(slug);
    }
    return slugs;
  } catch (err) {
    console.error("No se pudieron leer los slugs de paquetes:", err);
    return [];
  }
}

// ─── Caché corta ─────────────────────────────────────────────────────────────

const cacheCatalogo = unstable_cache(leerPaquetesConSalidasFuturas, ["pasajero:paquetes-catalogo"], {
  revalidate: CACHE_SEGUNDOS,
  tags: [TAG_PAQUETES_PUBLICOS],
});
const cachePorSlug = unstable_cache(leerPaquetePorSlug, ["pasajero:paquete-slug"], {
  revalidate: CACHE_SEGUNDOS,
  tags: [TAG_PAQUETES_PUBLICOS],
});
const cacheSlugs = unstable_cache(leerSlugsPublicados, ["pasajero:paquetes-slugs"], {
  revalidate: 300,
  tags: [TAG_PAQUETES_PUBLICOS],
});

// ─── API pública ─────────────────────────────────────────────────────────────

/** Paquetes destacados para la portada: prioriza `destacado = true`, con cupos y salida más próxima. */
export async function paquetesDestacadosHome(limite = 4): Promise<PaquetePublicoCard[]> {
  const tope = Math.min(Math.max(Math.trunc(limite) || 4, 1), 12);
  try {
    const todos = await cacheCatalogo();
    return todos
      .map((item) => item.card)
      .sort((a, b) => {
        if (a.destacado !== b.destacado) return a.destacado ? -1 : 1;
        return compararProxima(a, b);
      })
      .slice(0, tope);
  } catch (err) {
    console.error("No se pudieron leer los paquetes destacados:", err);
    return [];
  }
}

/** Lista ordenada geográficamente sin duplicados de destinos con paquetes publicados y salidas futuras. */
export async function destinosConPaquetes(): Promise<DestinoPaquete[]> {
  try {
    const todos = await cacheCatalogo();
    const mapa = new Map<string, DestinoPaquete>();
    for (const { card: p } of todos) {
      const ciudad = p.ciudad_destino.trim();
      const estado = p.estado_destino.trim();
      if (!ciudad) continue;
      const key = `${normalizarCiudad(ciudad)}|${normalizarCiudad(estado)}`;
      if (!mapa.has(key)) {
        const etiqueta = formatDestinoPaquete(ciudad, estado);
        const estadoNombre = estadoVE(estado)?.nombre || formatCiudad(estado) || "Otros destinos";
        mapa.set(key, { ciudad, estado, etiqueta, estadoNombre });
      }
    }
    return [...mapa.values()].sort((a, b) => {
      if (a.estadoNombre !== b.estadoNombre) {
        if (a.estadoNombre === "Otros destinos") return 1;
        if (b.estadoNombre === "Otros destinos") return -1;
        const cmpEstado = a.estadoNombre.localeCompare(b.estadoNombre, "es", { sensitivity: "base" });
        if (cmpEstado !== 0) return cmpEstado;
      }
      return a.etiqueta.localeCompare(b.etiqueta, "es", { sensitivity: "base" });
    });
  } catch (err) {
    console.error("No se pudieron leer los destinos con paquetes:", err);
    return [];
  }
}

/** Catálogo público con filtros por destino, tipo de duración, fecha desde y orden. */
export async function buscarPaquetesPublicos(filtros: FiltrosPaquetes = {}): Promise<PaquetePublicoCard[]> {
  try {
    const todos = await cacheCatalogo();
    const destinoBuscado = normalizarTextoBusqueda(filtros.destino);
    const destinoClave = normalizarCiudad(filtros.destino);
    const tipo = typeof filtros.tipo === "string" && esTipoDuracionPaquete(filtros.tipo) ? filtros.tipo : null;
    const fecha = typeof filtros.fecha === "string" && FECHA_RE.test(filtros.fecha) ? filtros.fecha : null;
    const orden: OrdenPaquetes = filtros.orden === "precio" ? "precio" : "proxima";

    const filtrados: PaquetePublicoCard[] = [];
    for (const { card: p, salidas } of todos) {
      if (destinoBuscado || destinoClave) {
        const ciudadClave = normalizarCiudad(p.ciudad_destino);
        const estadoClave = normalizarCiudad(p.estado_destino);
        const ciudadNorm = normalizarTextoBusqueda(p.ciudad_destino);
        const estadoNorm = normalizarTextoBusqueda(p.estado_destino);
        const etiquetaNorm = normalizarTextoBusqueda(formatDestinoPaquete(p.ciudad_destino, p.estado_destino));
        const combinado = `${ciudadNorm} ${estadoNorm}`;
        const coincideClave =
          Boolean(destinoClave) && (ciudadClave === destinoClave || estadoClave === destinoClave);
        const coincideTexto =
          Boolean(destinoBuscado) &&
          (ciudadNorm.includes(destinoBuscado) ||
            estadoNorm.includes(destinoBuscado) ||
            combinado.includes(destinoBuscado) ||
            etiquetaNorm.includes(destinoBuscado));
        if (!coincideClave && !coincideTexto) {
          continue;
        }
      }
      if (tipo && p.tipo_duracion !== tipo) continue;

      if (fecha) {
        const salidasDesde = salidas.filter((s) => s.fecha_inicio >= fecha);
        if (salidasDesde.length === 0) continue;
        filtrados.push(resumirCard(p, p.agencia, salidasDesde));
      } else {
        filtrados.push(p);
      }
    }

    if (orden === "precio") {
      return filtrados.sort((a, b) => {
        if (a.precio_desde_usd !== b.precio_desde_usd) return a.precio_desde_usd - b.precio_desde_usd;
        return compararProxima(a, b);
      });
    }

    return filtrados.sort(compararProxima);
  } catch (err) {
    console.error("No se pudieron buscar los paquetes públicos:", err);
    return [];
  }
}

/** Detalle público completo de un paquete por su slug, con sus salidas futuras. */
export async function obtenerPaquetePublicoPorSlug(slug: string): Promise<PaquetePublicoDetalle | null> {
  const limpio = (slug ?? "").trim().toLowerCase();
  if (!limpio || limpio.length > 160) return null;
  try {
    return await cachePorSlug(limpio);
  } catch (err) {
    console.error("No se pudo leer el paquete por slug:", err);
    return null;
  }
}

/**
 * Carga la salida + paquete + datos públicos de la agencia + métodos de pago digitales activos
 * para el flujo `/comprar/paquete/[salidaId]`. Sin caché para mostrar cupos frescos.
 */
export async function obtenerSalidaParaCompra(salidaId: string): Promise<SalidaPublicaParaCompra | null> {
  const limpio = (salidaId ?? "").trim();
  if (!UUID_RE.test(limpio)) return null;
  return leerSalidaParaCompra(limpio);
}

/** Slugs de paquetes publicados (para `sitemap.ts`). */
export async function slugsPaquetesPublicados(): Promise<string[]> {
  try {
    return await cacheSlugs();
  } catch (err) {
    console.error("No se pudieron leer los slugs de paquetes:", err);
    return [];
  }
}
