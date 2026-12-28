// ─── Tipos de unidad y amenidades de buses ───────────────────────────────────
// Coinciden exactamente con los CHECK de `public.buses` (tipo_unidad, amenidades).

export const TIPOS_UNIDAD = ["ESTANDAR", "EJECUTIVO", "SEMI_CAMA", "CAMA"] as const;

export type TipoUnidad = (typeof TIPOS_UNIDAD)[number];

export const ETIQUETA_TIPO_UNIDAD: Record<TipoUnidad, string> = {
  ESTANDAR: "Estándar",
  EJECUTIVO: "Ejecutivo",
  SEMI_CAMA: "Semi-cama",
  CAMA: "Bus Cama",
};

export const AMENIDADES_BUS = [
  "aire_acondicionado",
  "wifi",
  "bano",
  "usb",
  "reclinable",
  "tv",
  "equipaje_incluido",
] as const;

export type AmenidadBus = (typeof AMENIDADES_BUS)[number];

export const ETIQUETA_AMENIDAD_BUS: Record<AmenidadBus, string> = {
  aire_acondicionado: "Aire acondicionado",
  wifi: "Wi-Fi a bordo",
  bano: "Baño",
  usb: "Puertos USB",
  reclinable: "Asientos reclinables",
  tv: "TV / entretenimiento",
  equipaje_incluido: "Equipaje incluido",
};

const SET_TIPOS = new Set<string>(TIPOS_UNIDAD);
const SET_AMENIDADES = new Set<string>(AMENIDADES_BUS);

/** Devuelve un TipoUnidad válido; cae en "ESTANDAR" si el valor es desconocido o nulo. */
export function normalizarTipoUnidad(raw: unknown): TipoUnidad {
  if (typeof raw !== "string") return "ESTANDAR";
  const limpio = raw.trim().toUpperCase();
  return SET_TIPOS.has(limpio) ? (limpio as TipoUnidad) : "ESTANDAR";
}

/** Filtra, normaliza y deduplica un valor desconocido en un arreglo válido de AmenidadBus. */
export function normalizarAmenidades(raw: unknown): AmenidadBus[] {
  if (!Array.isArray(raw)) return [];
  const vistas = new Set<AmenidadBus>();
  const resultado: AmenidadBus[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clave = item.trim().toLowerCase();
    if (SET_AMENIDADES.has(clave) && !vistas.has(clave as AmenidadBus)) {
      const valida = clave as AmenidadBus;
      vistas.add(valida);
      resultado.push(valida);
    }
  }
  return resultado;
}
