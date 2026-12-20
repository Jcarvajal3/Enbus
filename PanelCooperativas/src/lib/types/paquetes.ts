// ─── Paquetes turísticos, salidas y reservas ────────────────────────────────
// Fuente única de constantes, tipos e helpers puros para agencias de viajes,
// sitio público y panel de aliados.

export const TAG_PAQUETES_PUBLICOS = "paquetes-publicos";

export const ESTADOS_PAQUETE = ["BORRADOR", "PUBLICADO", "PAUSADO", "ARCHIVADO"] as const;
export type EstadoPaquete = (typeof ESTADOS_PAQUETE)[number];

export const TIPOS_DURACION_PAQUETE = ["FULL_DAY", "MULTI_DIA"] as const;
export type TipoDuracionPaquete = (typeof TIPOS_DURACION_PAQUETE)[number];

export const ESTADOS_SALIDA_PAQUETE = ["DISPONIBLE", "LLENA", "COMPLETADA", "CANCELADA"] as const;
export type EstadoSalidaPaquete = (typeof ESTADOS_SALIDA_PAQUETE)[number];

export const ESTADOS_RESERVA_PAQUETE = [
  "RESERVADA",
  "PAGADA",
  "COMPLETADA",
  "CANCELADA",
  "EXPIRADA",
] as const;
export type EstadoReservaPaquete = (typeof ESTADOS_RESERVA_PAQUETE)[number];

export const CANALES_RESERVA_PAQUETE = ["PANEL", "WEB", "APP"] as const;
export type CanalReservaPaquete = (typeof CANALES_RESERVA_PAQUETE)[number];

export const MIMES_FOTO_PAQUETE = ["image/jpeg", "image/png", "image/webp"] as const;
export type MimeFotoPaquete = (typeof MIMES_FOTO_PAQUETE)[number];

export const LIMITES_PAQUETE = {
  MAX_FOTOS: 6,
  MAX_BYTES_FOTO: 5 * 1024 * 1024,
  MAX_CUPOS_SALIDA: 500,
  MIN_CUPOS_SALIDA: 1,
  MAX_PERSONAS_RESERVA: 20,
  MAX_DIAS: 30,
  MAX_NOCHES: 29,
  MAX_INCLUYE: 20,
  MAX_NO_INCLUYE: 20,
  MAX_ITINERARIO: 30,
  MAX_TITULO: 120,
  MIN_TITULO: 3,
  MAX_DESC_CORTA: 240,
  MAX_DESC: 4000,
  MAX_PUNTO_ENCUENTRO: 300,
  MAX_RECOMENDACIONES: 2000,
  MAX_POLITICA: 1500,
  MAX_NOTAS_SALIDA: 500,
  MAX_NOTAS_RESERVA: 500,
  MIN_MOTIVO: 5,
  MAX_MOTIVO: 300,
  BUCKET_FOTOS: "fotos-paquetes",
  MINUTOS_RESERVA_WEB: 30,
  PORCENTAJE_REEMBOLSO_PASAJERO: 95,
} as const;

export const ETIQUETA_TIPO_DURACION: Record<TipoDuracionPaquete, string> = {
  FULL_DAY: "Full day",
  MULTI_DIA: "Varios días",
};

export interface ItemItinerario {
  dia: number;
  titulo: string;
  detalle: string;
}

/** Fila normalizada de `public.paquetes`. */
export interface Paquete {
  id: string;
  cooperativa_id: string;
  titulo: string;
  slug: string;
  descripcion_corta: string | null;
  descripcion: string | null;
  estado_destino: string;
  ciudad_destino: string;
  ciudad_salida: string | null;
  punto_encuentro: string | null;
  tipo_duracion: TipoDuracionPaquete;
  duracion_dias: number;
  duracion_noches: number;
  precio_usd: number;
  incluye: string[];
  no_incluye: string[];
  itinerario: ItemItinerario[];
  recomendaciones: string | null;
  politica_cancelacion: string | null;
  fotos: string[];
  estado: EstadoPaquete;
  destacado: boolean;
  created_at: string;
  updated_at: string;
}

/** Fila normalizada de `public.paquete_salidas`. */
export interface PaqueteSalida {
  id: string;
  paquete_id: string;
  cooperativa_id: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_salida: string | null;
  cupos_totales: number;
  cupos_disponibles: number;
  precio_override_usd: number | null;
  estado: EstadoSalidaPaquete;
  notas: string | null;
  motivo_cancelacion: string | null;
  created_at: string;
  updated_at: string;
}

export type PaqueteConSalidas = Paquete & { salidas: PaqueteSalida[] };

export interface AcompanantePaquete {
  nombre: string;
  cedula?: string | null;
}

/** Fila normalizada de `public.reservas_paquetes` (reutilizable en panel, web y app). */
export interface ReservaPaquete {
  id: string;
  codigo_reserva: string;
  cooperativa_id: string;
  paquete_id: string;
  salida_id: string;
  comprador_id: string | null;
  pago_id: string | null;
  cantidad_personas: number;
  precio_unitario_usd: number;
  total_usd: number;
  titular_nombre: string;
  titular_cedula: string;
  titular_telefono: string | null;
  acompanantes: AcompanantePaquete[];
  notas: string | null;
  estado: EstadoReservaPaquete;
  canal: CanalReservaPaquete;
  qr_voucher_data: string | null;
  reserva_expira_at: string | null;
  motivo_cancelacion: string | null;
  cancelada_at: string | null;
  monto_reembolso: number | null;
  reembolso_procesado: boolean;
  reembolso_procesado_at: string | null;
  reembolso_metodo: string | null;
  reembolso_referencia: string | null;
  reembolso_nota: string | null;
  reembolso_procesado_por: string | null;
  creado_por: string | null;
  created_at: string;
  updated_at: string;
}

/** Entrada para crear o actualizar un paquete vía `fn_guardar_paquete`. */
export interface GuardarPaqueteInput {
  id?: string | null;
  titulo: string;
  descripcion_corta?: string | null;
  descripcion?: string | null;
  estado_destino: string;
  ciudad_destino: string;
  ciudad_salida?: string | null;
  punto_encuentro?: string | null;
  tipo_duracion: TipoDuracionPaquete;
  duracion_dias: number;
  duracion_noches: number;
  precio_usd: number;
  incluye: string[];
  no_incluye: string[];
  itinerario: ItemItinerario[];
  recomendaciones?: string | null;
  politica_cancelacion?: string | null;
  fotos: string[];
}

/** Entrada para crear o actualizar una salida vía `fn_guardar_salida_paquete`. */
export interface GuardarSalidaInput {
  id?: string | null;
  paquete_id: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_salida?: string | null;
  cupos_totales: number;
  precio_override_usd?: number | null;
  notas?: string | null;
}

// ─── Guards y normalizadores internos ────────────────────────────────────────

const SET_ESTADOS_PAQUETE = new Set<string>(ESTADOS_PAQUETE);
const SET_TIPOS_DURACION = new Set<string>(TIPOS_DURACION_PAQUETE);
const SET_ESTADOS_SALIDA = new Set<string>(ESTADOS_SALIDA_PAQUETE);

export function esEstadoPaquete(v: unknown): v is EstadoPaquete {
  return typeof v === "string" && SET_ESTADOS_PAQUETE.has(v);
}

export function esTipoDuracionPaquete(v: unknown): v is TipoDuracionPaquete {
  return typeof v === "string" && SET_TIPOS_DURACION.has(v);
}

export function esEstadoSalidaPaquete(v: unknown): v is EstadoSalidaPaquete {
  return typeof v === "string" && SET_ESTADOS_SALIDA.has(v);
}

function aNumero(valor: unknown, fallback = 0): number {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : fallback;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function aNumeroOpcional(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = aNumero(valor, Number.NaN);
  return Number.isFinite(n) ? n : null;
}

function aEntero(valor: unknown, fallback = 0): number {
  const n = aNumero(valor, fallback);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function aTexto(valor: unknown, fallback = ""): string {
  return typeof valor === "string" ? valor : fallback;
}

function aTextoOpcional(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : null;
}

function normalizarArregloTextos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

// ─── Helpers puros exportados ────────────────────────────────────────────────

/**
 * Convierte una ruta del bucket `fotos-paquetes` en URL pública.
 * Si ya es una URL `http://` o `https://`, la devuelve tal cual.
 */
export function urlFotoPaquete(path: string | null | undefined): string | null {
  const limpio = (path ?? "").trim();
  if (!limpio) return null;
  if (/^https?:\/\//i.test(limpio)) return limpio;

  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  if (!base) return null;

  const bucket = LIMITES_PAQUETE.BUCKET_FOTOS;
  const sinSlashes = limpio.replace(/^\/+/, "");
  const prefijoBucket = `${bucket}/`;
  const rutaObjeto = sinSlashes.startsWith(prefijoBucket)
    ? sinSlashes.slice(prefijoBucket.length).replace(/^\/+/, "")
    : sinSlashes;

  if (!rutaObjeto) return null;
  return `${base}/storage/v1/object/public/${bucket}/${rutaObjeto}`;
}

/** Precio efectivo por persona de una salida: override si existe, si no el base del paquete. */
export function precioEfectivoSalida(
  salida: Pick<PaqueteSalida, "precio_override_usd">,
  paquete: Pick<Paquete, "precio_usd">
): number {
  const override = salida.precio_override_usd;
  if (typeof override === "number" && Number.isFinite(override) && override > 0) {
    return override;
  }
  return Number.isFinite(paquete.precio_usd) ? paquete.precio_usd : 0;
}

/** Texto legible de duración: "Full day", "3 días · 2 noches" o "2 días". */
export function textoDuracionPaquete(
  p: Pick<Paquete, "tipo_duracion" | "duracion_dias" | "duracion_noches">
): string {
  if (p.tipo_duracion === "FULL_DAY") return ETIQUETA_TIPO_DURACION.FULL_DAY;
  const dias = Math.max(1, Math.trunc(p.duracion_dias || 1));
  const noches = Math.max(0, Math.trunc(p.duracion_noches || 0));
  const etiquetaDias = `${dias} ${dias === 1 ? "día" : "días"}`;
  if (noches === 0) return etiquetaDias;
  const etiquetaNoches = `${noches} ${noches === 1 ? "noche" : "noches"}`;
  return `${etiquetaDias} · ${etiquetaNoches}`;
}

/** Normaliza un jsonb de itinerario proveniente de Postgres o formularios. */
export function normalizarItinerario(raw: unknown): ItemItinerario[] {
  if (!Array.isArray(raw)) return [];
  const items: ItemItinerario[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entrada = raw[i];
    if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) continue;
    const obj = entrada as Record<string, unknown>;
    const diaRaw = aEntero(obj.dia, i + 1);
    const dia = diaRaw >= 1 ? diaRaw : i + 1;
    const titulo = aTexto(obj.titulo).trim();
    const detalle = aTexto(obj.detalle).trim();
    if (!titulo && !detalle) continue;
    items.push({ dia, titulo, detalle });
  }
  return items;
}

/** Convierte una fila cruda de `public.paquetes` (PostgREST/RPC) en `Paquete`. */
export function normalizarPaquete(row: Record<string, unknown>): Paquete {
  const tipoRaw = aTexto(row.tipo_duracion);
  const tipo_duracion: TipoDuracionPaquete = esTipoDuracionPaquete(tipoRaw) ? tipoRaw : "FULL_DAY";
  const estadoRaw = aTexto(row.estado);
  const estado: EstadoPaquete = esEstadoPaquete(estadoRaw) ? estadoRaw : "BORRADOR";

  return {
    id: aTexto(row.id),
    cooperativa_id: aTexto(row.cooperativa_id),
    titulo: aTexto(row.titulo),
    slug: aTexto(row.slug),
    descripcion_corta: aTextoOpcional(row.descripcion_corta),
    descripcion: aTextoOpcional(row.descripcion),
    estado_destino: aTexto(row.estado_destino),
    ciudad_destino: aTexto(row.ciudad_destino),
    ciudad_salida: aTextoOpcional(row.ciudad_salida),
    punto_encuentro: aTextoOpcional(row.punto_encuentro),
    tipo_duracion,
    duracion_dias: Math.max(1, aEntero(row.duracion_dias, 1)),
    duracion_noches: Math.max(0, aEntero(row.duracion_noches, 0)),
    precio_usd: aNumero(row.precio_usd, 0),
    incluye: normalizarArregloTextos(row.incluye),
    no_incluye: normalizarArregloTextos(row.no_incluye),
    itinerario: normalizarItinerario(row.itinerario),
    recomendaciones: aTextoOpcional(row.recomendaciones),
    politica_cancelacion: aTextoOpcional(row.politica_cancelacion),
    fotos: normalizarArregloTextos(row.fotos),
    estado,
    destacado: row.destacado === true,
    created_at: aTexto(row.created_at),
    updated_at: aTexto(row.updated_at),
  };
}

/** Convierte una fila cruda de `public.paquete_salidas` (PostgREST/RPC) en `PaqueteSalida`. */
export function normalizarSalidaPaquete(row: Record<string, unknown>): PaqueteSalida {
  const estadoRaw = aTexto(row.estado);
  const estado: EstadoSalidaPaquete = esEstadoSalidaPaquete(estadoRaw) ? estadoRaw : "DISPONIBLE";
  const cupos_totales = Math.max(0, aEntero(row.cupos_totales, 0));
  const disponiblesRaw = aNumeroOpcional(row.cupos_disponibles);
  const cupos_disponibles =
    disponiblesRaw !== null
      ? Math.max(0, Math.min(cupos_totales, Math.trunc(disponiblesRaw)))
      : cupos_totales;

  return {
    id: aTexto(row.id),
    paquete_id: aTexto(row.paquete_id),
    cooperativa_id: aTexto(row.cooperativa_id),
    fecha_inicio: aTexto(row.fecha_inicio),
    fecha_fin: aTexto(row.fecha_fin),
    hora_salida: aTextoOpcional(row.hora_salida),
    cupos_totales,
    cupos_disponibles,
    precio_override_usd: aNumeroOpcional(row.precio_override_usd),
    estado,
    notas: aTextoOpcional(row.notas),
    motivo_cancelacion: aTextoOpcional(row.motivo_cancelacion),
    created_at: aTexto(row.created_at),
    updated_at: aTexto(row.updated_at),
  };
}
