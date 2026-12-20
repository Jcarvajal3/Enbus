import { estadoVE, formatCiudad, normalizarCiudad } from "@/lib/ciudades";
import { CIUDADES_POR_ESTADO, ESTADOS_VENEZUELA } from "@/lib/data/venezuela";
import { formatFechaCalendario, formatHoraVE } from "@/lib/fechas";
import type { Paquete, PaqueteSalida } from "@/lib/types/paquetes";

export const UUID_PAQUETE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const RUTA_PAQUETES = "/cooperativas/paquetes";
export const RUTA_NUEVO_PAQUETE = "/cooperativas/paquetes/nuevo";

export function rutaEditarPaquete(id: string): string {
  return `${RUTA_PAQUETES}/${id}`;
}

export function rutaVenderSalida(paqueteId: string, salidaId: string): string {
  const qs = new URLSearchParams({ paquete: paqueteId, salida: salidaId });
  return `/cooperativas/reservas-paquetes/vender?${qs.toString()}`;
}

/** Formatea "Tucacas, Falcón" aceptando tanto claves normalizadas como nombres legibles. */
export function formatDestinoPaquete(
  ciudad: string | null | undefined,
  estado: string | null | undefined
): string {
  const ciudadTexto = ciudad ? formatCiudad(ciudad) : "";
  const estadoObj = estado ? estadoVE(estado) : null;
  const estadoTexto = estadoObj ? estadoObj.nombre : (estado ?? "").trim();

  if (ciudadTexto && estadoTexto) return `${ciudadTexto}, ${estadoTexto}`;
  return ciudadTexto || estadoTexto || "Sin destino";
}

/**
 * Resuelve el par estado/ciudad al `value` exacto de `ESTADOS_VENEZUELA` / `CIUDADES_POR_ESTADO`
 * si coincide por clave o por nombre normalizado.
 */
export function resolverEstadoDestinoClave(raw: string | null | undefined): string {
  const limpio = (raw ?? "").trim();
  if (!limpio) return "";
  const encontrado = estadoVE(limpio);
  if (encontrado) return encontrado.clave;
  const norm = normalizarCiudad(limpio);
  const porValor = ESTADOS_VENEZUELA.find((e) => e.value === norm || normalizarCiudad(e.label) === norm);
  return porValor?.value ?? "";
}

export function resolverCiudadDestinoClave(
  rawCiudad: string | null | undefined,
  estadoClave: string
): string {
  const limpio = (rawCiudad ?? "").trim();
  if (!limpio) return "";
  const opciones = CIUDADES_POR_ESTADO[estadoClave] ?? [];
  const norm = normalizarCiudad(limpio);
  const encontrada = opciones.find((c) => c.value === norm || normalizarCiudad(c.label) === norm);
  return encontrada?.value ?? limpio;
}

/** Formatea una fecha `YYYY-MM-DD` o rango `DD/MM/YYYY – DD/MM/YYYY` sin desfase de zona horaria. */
export function formatRangoFechasSalida(fechaInicio: string, fechaFin: string): string {
  const inicio = formatFechaCalendario(fechaInicio);
  const fin = formatFechaCalendario(fechaFin);
  if (!inicio) return fin || "Sin fecha";
  if (!fin || fechaInicio === fechaFin) return inicio;
  return `${inicio} – ${fin}`;
}

/** Formatea `HH:mm` o `HH:mm:ss` en 12 h venezolano, o `null` si no hay hora. */
export function formatHoraSalida(hora: string | null | undefined): string | null {
  const limpia = (hora ?? "").trim();
  if (!limpia) return null;
  return formatHoraVE(limpia) || null;
}

export interface ResumenSalidasPaquete {
  totalActivas: number;
  cuposDisponibles: number;
  cuposTotales: number;
  proximaFecha: string | null;
}

/** Agrega métricas de salidas futuras (`fecha_inicio >= hoy`) para un paquete. */
export function resumirSalidasFuturas(salidas: readonly PaqueteSalida[]): ResumenSalidasPaquete {
  let totalActivas = 0;
  let cuposDisponibles = 0;
  let cuposTotales = 0;
  let proximaFecha: string | null = null;

  for (const s of salidas) {
    if (s.estado === "CANCELADA" || s.estado === "COMPLETADA") continue;
    totalActivas += 1;
    cuposTotales += s.cupos_totales;
    if (s.estado === "DISPONIBLE") {
      cuposDisponibles += s.cupos_disponibles;
    }
    if (!proximaFecha || s.fecha_inicio < proximaFecha) {
      proximaFecha = s.fecha_inicio;
    }
  }

  return { totalActivas, cuposDisponibles, cuposTotales, proximaFecha };
}

/** Comparador simple sin tildes ni mayúsculas para búsqueda local. */
export function normalizarTextoBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export const MSG_SIN_CONEXION = "Sin conexión. Revisa tu internet e intenta de nuevo.";

/** Comprueba en cliente si el navegador reporta estar sin conexión. */
export function estaSinConexion(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Clave de búsqueda concatenada de un paquete (título, destino y ciudad de salida). */
export function textoBuscablePaquete(p: Paquete): string {
  return normalizarTextoBusqueda(
    [
      p.titulo,
      p.ciudad_destino,
      formatCiudad(p.ciudad_destino),
      p.estado_destino,
      estadoVE(p.estado_destino)?.nombre ?? "",
      p.ciudad_salida ? formatCiudad(p.ciudad_salida) : "",
    ].join(" ")
  );
}
