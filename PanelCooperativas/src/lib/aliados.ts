import { etiquetaRol } from "@/lib/estados";

// ─── Aliados comerciales y módulos del panel ─────────────────────────────────
// Fuente única de tipos de aliado, módulos habilitados, etiquetas y helpers de
// normalización. Evita strings sueltos en el panel y la navegación.

export const TIPOS_ALIADO = ["COOPERATIVA", "AGENCIA_VIAJES", "POSADA"] as const;
export type TipoAliado = (typeof TIPOS_ALIADO)[number];

export const MODULOS_ALIADO = [
  "boletos_bus",
  "encomiendas",
  "paquetes_turisticos",
  "hospedaje",
] as const;
export type ModuloAliado = (typeof MODULOS_ALIADO)[number];

export const MODULOS_POR_DEFECTO: Record<TipoAliado, ModuloAliado[]> = {
  COOPERATIVA: ["boletos_bus", "encomiendas"],
  AGENCIA_VIAJES: ["paquetes_turisticos"],
  POSADA: ["hospedaje"],
};

export const ETIQUETA_TIPO_ALIADO: Record<TipoAliado, string> = {
  COOPERATIVA: "Cooperativa",
  AGENCIA_VIAJES: "Agencia de viajes",
  POSADA: "Posada",
};

export const ETIQUETA_TIPO_ALIADO_CORTO: Record<TipoAliado, string> = {
  COOPERATIVA: "Cooperativa",
  AGENCIA_VIAJES: "Agencia",
  POSADA: "Posada",
};

export const ETIQUETA_TIPO_ALIADO_PLURAL: Record<TipoAliado, string> = {
  COOPERATIVA: "Cooperativas",
  AGENCIA_VIAJES: "Agencias de viajes",
  POSADA: "Posadas",
};

export const ETIQUETA_MODULO: Record<ModuloAliado, string> = {
  boletos_bus: "Boletos de bus",
  encomiendas: "Encomiendas",
  paquetes_turisticos: "Paquetes turísticos",
  hospedaje: "Hospedaje",
};

const SET_TIPOS = new Set<string>(TIPOS_ALIADO);
const SET_MODULOS = new Set<string>(MODULOS_ALIADO);

export function esTipoAliado(v: unknown): v is TipoAliado {
  return typeof v === "string" && SET_TIPOS.has(v);
}

export function esModuloAliado(v: unknown): v is ModuloAliado {
  return typeof v === "string" && SET_MODULOS.has(v);
}

export function normalizarTipoAliado(v: unknown): TipoAliado {
  return esTipoAliado(v) ? v : "COOPERATIVA";
}

/**
 * Normaliza la lista de módulos recibida desde la base o un fallback.
 * Si no es un arreglo (por ejemplo, base previa a la migración), devuelve los
 * módulos por defecto del tipo de aliado.
 */
export function normalizarModulos(modulos: unknown, tipo: TipoAliado = "COOPERATIVA"): ModuloAliado[] {
  if (!Array.isArray(modulos)) return [...MODULOS_POR_DEFECTO[tipo]];
  const unicos: ModuloAliado[] = [];
  for (const item of modulos) {
    if (esModuloAliado(item) && !unicos.includes(item)) {
      unicos.push(item);
    }
  }
  return unicos;
}

export function tieneModulo(
  modulos: readonly ModuloAliado[] | null | undefined,
  modulo: ModuloAliado
): boolean {
  return Array.isArray(modulos) && modulos.includes(modulo);
}

/** true si el aliado opera únicamente paquetes turísticos (sin transporte ni encomiendas). */
export function esSoloAgencia(modulos: readonly ModuloAliado[] | null | undefined): boolean {
  return (
    tieneModulo(modulos, "paquetes_turisticos") &&
    !tieneModulo(modulos, "boletos_bus") &&
    !tieneModulo(modulos, "encomiendas")
  );
}

/** Etiqueta del rol adaptada al tipo de aliado comercial. */
export function etiquetaRolPorAliado(
  rol: string | null | undefined,
  tipo?: TipoAliado | null
): string {
  if (tipo === "AGENCIA_VIAJES") {
    if (rol === "admin_cooperativa") return "Administrador";
    if (rol === "taquillero") return "Asesor de ventas";
  } else if (tipo === "POSADA") {
    if (rol === "admin_cooperativa") return "Administrador";
    if (rol === "taquillero") return "Recepcionista";
  }
  return etiquetaRol(rol);
}

const PARAM_TIPO_MAP: Record<string, TipoAliado> = {
  cooperativa: "COOPERATIVA",
  agencia: "AGENCIA_VIAJES",
  agencia_viajes: "AGENCIA_VIAJES",
  "agencia-viajes": "AGENCIA_VIAJES",
  posada: "POSADA",
};

/** Parsea un parámetro de URL o query string hacia un `TipoAliado` válido. */
export function paramTipoAliado(v: string | null | undefined): TipoAliado | null {
  if (typeof v !== "string") return null;
  const clave = v.trim().toLowerCase();
  return clave ? (PARAM_TIPO_MAP[clave] ?? null) : null;
}
