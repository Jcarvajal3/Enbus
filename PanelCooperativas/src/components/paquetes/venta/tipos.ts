// ─── Reservas y venta de paquetes turísticos en el panel ─────────────────────
// Tipos, constantes y helpers puros compartidos entre la lista de reservas,
// el detalle lateral y el flujo simplificado de venta de 3 pasos.

import { formatBs, formatUsd, type MonedaPago } from "@/lib/dinero";
import { humanizeError } from "@/lib/errores";
import { formatFechaCalendario } from "@/lib/fechas";
import {
  formatDestinoPaquete,
  formatHoraSalida,
  formatRangoFechasSalida,
  normalizarTextoBusqueda,
} from "@/components/paquetes/helpers";
import {
  LIMITES_PAQUETE,
  type AcompanantePaquete,
  type CanalReservaPaquete,
  type EstadoReservaPaquete,
} from "@/lib/types/paquetes";
import {
  CEDULA_ERROR,
  TELEFONO_ERROR,
  cedulaValida,
  formatCedula,
  mostrarTelefono,
  telefonoValido,
  telefonoWhatsApp,
} from "@/lib/ve";

export const RUTA_RESERVAS_PAQUETES = "/cooperativas/reservas-paquetes";
export const RUTA_VENDER_PAQUETE = "/cooperativas/reservas-paquetes/vender";

export const UUID_RESERVA_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ─── Subestados visibles de una reserva de paquete ───────────────────────────

export type EstadoUiReservaPaquete =
  | EstadoReservaPaquete
  | "PAGO_EN_VERIFICACION"
  | "RESERVA_SIN_PAGAR"
  | "PAGO_RECHAZADO";

export interface PagoResumenReserva {
  id: string;
  estado_verificacion: string | null;
  moneda: MonedaPago | null;
  monto: number | null;
  monto_bs: number | null;
  tipo_pago: string | null;
  metodo_tipo: string | null;
  numero_referencia: string | null;
}

export interface ReservaPaquetePanel {
  id: string;
  codigo_reserva: string;
  cooperativa_id: string;
  paquete_id: string;
  salida_id: string;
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
  motivo_cancelacion: string | null;
  monto_reembolso: number | null;
  reembolso_procesado: boolean;
  reembolso_procesado_at: string | null;
  created_at: string;
  paquete: {
    id: string;
    titulo: string;
    ciudad_destino: string;
    estado_destino: string;
    punto_encuentro: string | null;
  } | null;
  salida: {
    id: string;
    fecha_inicio: string;
    fecha_fin: string;
    hora_salida: string | null;
  } | null;
  pago: PagoResumenReserva | null;
}

export interface PaqueteFiltroOpcion {
  id: string;
  titulo: string;
}

/** Paquete con sus salidas futuras `DISPONIBLE` y con cupos > 0 para la venta. */
export interface SalidaVentaPaquete {
  id: string;
  paquete_id: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_salida: string | null;
  cupos_totales: number;
  cupos_disponibles: number;
  precio_override_usd: number | null;
  notas: string | null;
}

export interface PaqueteParaVenta {
  id: string;
  titulo: string;
  ciudad_destino: string;
  estado_destino: string;
  punto_encuentro: string | null;
  tipo_duracion: "FULL_DAY" | "MULTI_DIA";
  duracion_dias: number;
  duracion_noches: number;
  precio_usd: number;
  fotos: string[];
  estado: string;
  salidas: SalidaVentaPaquete[];
}

/** Respuesta de `fn_vender_paquete_panel`. */
export interface CobroVentaPaquete {
  moneda: MonedaPago;
  esperado: number;
  recibido: number;
  vuelto: number;
  total_usd: number;
  total_bs: number | null;
  tasa: number | null;
  tasa_fecha: string | null;
}

export interface VentaPaqueteResultado {
  reserva_id: string;
  codigo_reserva: string;
  qr: string | null;
  paquete_id: string;
  paquete_titulo: string;
  salida_id: string;
  fecha_inicio: string;
  fecha_fin: string;
  hora_salida: string | null;
  cantidad_personas: number;
  titular_nombre: string;
  titular_cedula: string;
  titular_telefono: string | null;
  precio_unitario_usd: number;
  total_usd: number;
  total_bs: number | null;
  tasa_bcv: number | null;
  tasa_bcv_fecha: string | null;
  cobro: CobroVentaPaquete;
  pago_id: string;
  repetido: boolean;
}

// ─── Pasos del flujo simplificado de venta (3 pasos) ─────────────────────────

export const PASOS_VENTA_PAQUETE = ["paquete", "cliente", "cobro"] as const;
export type PasoVentaPaquete = (typeof PASOS_VENTA_PAQUETE)[number];

export const TITULOS_PASO_PAQUETE: Record<PasoVentaPaquete, string> = {
  paquete: "Paquete y cupos",
  cliente: "Cliente",
  cobro: "Cobro",
};

export const ETIQUETAS_PASO_PAQUETE = ["Paquete", "Cliente", "Cobro"] as const;

export const MOTIVOS_CANCELACION_RESERVA = [
  "Cliente solicitó cancelar",
  "Cambio de fecha",
  "Error en el registro",
  "Otro",
] as const;

export const PORCENTAJES_REEMBOLSO_RAPIDOS = [100, 50, 0] as const;

export const ETIQUETA_CANAL_RESERVA: Record<CanalReservaPaquete, string> = {
  PANEL: "Panel",
  WEB: "Sitio web",
  APP: "App",
};

// ─── Datos de cliente y validación ───────────────────────────────────────────

export interface DatosTitularPaquete {
  nombre: string;
  cedula: string;
  telefono: string;
}

export interface ErroresTitularPaquete {
  nombre: string | null;
  cedula: string | null;
  telefono: string | null;
}

export const TITULAR_VACIO: DatosTitularPaquete = {
  nombre: "",
  cedula: "",
  telefono: "",
};

export function erroresTitularPaquete(t: DatosTitularPaquete): ErroresTitularPaquete {
  const nombreLimpio = t.nombre.trim();
  return {
    nombre:
      nombreLimpio.length < 3
        ? "Escribe el nombre y apellido del titular (mínimo 3 caracteres)."
        : null,
    cedula: cedulaValida(t.cedula) ? null : CEDULA_ERROR,
    telefono: telefonoValido(t.telefono) ? null : TELEFONO_ERROR,
  };
}

export function titularPaqueteValido(t: DatosTitularPaquete): boolean {
  const e = erroresTitularPaquete(t);
  return !e.nombre && !e.cedula && !e.telefono;
}

export function erroresNotasPaquete(notas: string): string | null {
  if (notas.trim().length > LIMITES_PAQUETE.MAX_NOTAS_RESERVA) {
    return `Las notas no pueden superar los ${LIMITES_PAQUETE.MAX_NOTAS_RESERVA} caracteres.`;
  }
  return null;
}

// ─── Helpers de presentación ─────────────────────────────────────────────────

export function estadoUiDeReserva(
  reserva: Pick<ReservaPaquetePanel, "estado" | "pago">
): EstadoUiReservaPaquete {
  if (reserva.estado !== "RESERVADA") return reserva.estado;
  const verif = reserva.pago?.estado_verificacion?.toUpperCase();
  if (verif === "PENDIENTE") return "PAGO_EN_VERIFICACION";
  if (verif === "RECHAZADO") return "PAGO_RECHAZADO";
  return "RESERVA_SIN_PAGAR";
}

export function textoPersonas(cantidad: number): string {
  const n = Math.max(0, Math.trunc(cantidad));
  return `${n} ${n === 1 ? "persona" : "personas"}`;
}

export function textoCuposDisponibles(cantidad: number): string {
  const n = Math.max(0, Math.trunc(cantidad));
  return `${n} ${n === 1 ? "cupo disponible" : "cupos disponibles"}`;
}

export function textoBuscableReserva(r: ReservaPaquetePanel): string {
  return normalizarTextoBusqueda(
    [
      r.codigo_reserva,
      r.titular_nombre,
      r.titular_cedula,
      r.titular_cedula.replace(/\D/g, ""),
      r.paquete?.titulo ?? "",
    ].join(" ")
  );
}

/** Genera el resumen legible de una reserva para copiar o enviar por WhatsApp. */
export function construirResumenReserva(args: {
  codigo: string;
  paqueteTitulo: string;
  destino?: string | null;
  fechaInicio?: string | null;
  fechaFin?: string | null;
  horaSalida?: string | null;
  puntoEncuentro?: string | null;
  cantidadPersonas: number;
  titularNombre: string;
  titularCedula: string;
  totalUsd: number;
  totalBs?: number | null;
  estadoEtiqueta?: string;
}): string {
  const lineas: string[] = [
    `Reserva ${args.codigo}`,
    `Paquete: ${args.paqueteTitulo}`,
  ];
  if (args.destino) {
    lineas.push(`Destino: ${args.destino}`);
  }
  if (args.fechaInicio) {
    const fechaTxt =
      args.fechaFin && args.fechaFin !== args.fechaInicio
        ? formatRangoFechasSalida(args.fechaInicio, args.fechaFin)
        : formatFechaCalendario(args.fechaInicio);
    const horaTxt = formatHoraSalida(args.horaSalida);
    lineas.push(`Salida: ${fechaTxt}${horaTxt ? ` · ${horaTxt}` : ""}`);
  }
  if (args.puntoEncuentro) {
    lineas.push(`Punto de encuentro: ${args.puntoEncuentro}`);
  }
  lineas.push(`Titular: ${args.titularNombre} (${formatCedula(args.titularCedula)})`);
  lineas.push(`Personas: ${args.cantidadPersonas}`);
  const totalLinea =
    typeof args.totalBs === "number" && Number.isFinite(args.totalBs) && args.totalBs > 0
      ? `${formatUsd(args.totalUsd)} (${formatBs(args.totalBs)})`
      : formatUsd(args.totalUsd);
  lineas.push(`Total: ${totalLinea}`);
  if (args.estadoEtiqueta) {
    lineas.push(`Estado: ${args.estadoEtiqueta}`);
  }
  return lineas.join("\n");
}

export function resumenDesdeReserva(
  r: ReservaPaquetePanel,
  estadoEtiqueta?: string
): string {
  return construirResumenReserva({
    codigo: r.codigo_reserva,
    paqueteTitulo: r.paquete?.titulo ?? "Paquete turístico",
    destino: r.paquete
      ? formatDestinoPaquete(r.paquete.ciudad_destino, r.paquete.estado_destino)
      : null,
    fechaInicio: r.salida?.fecha_inicio,
    fechaFin: r.salida?.fecha_fin,
    horaSalida: r.salida?.hora_salida,
    puntoEncuentro: r.paquete?.punto_encuentro,
    cantidadPersonas: r.cantidad_personas,
    titularNombre: r.titular_nombre,
    titularCedula: r.titular_cedula,
    totalUsd: r.total_usd,
    totalBs: r.pago?.monto_bs ?? null,
    estadoEtiqueta,
  });
}

export function enlaceWhatsApp(telefono: string | null | undefined, texto: string): string {
  const num = telefono ? telefonoWhatsApp(telefono) : null;
  const encoded = encodeURIComponent(texto);
  if (num) return `https://wa.me/${num}?text=${encoded}`;
  return `https://wa.me/?text=${encoded}`;
}

export function telefonoLegible(telefono: string | null | undefined): string {
  if (!telefono) return "—";
  return mostrarTelefono(telefono) || telefono;
}

export const MSG_SIN_CONEXION_PAQUETE = "Esta operación requiere conexión a internet.";

export function mensajeExcepcionPaquete(err: unknown, accion: string): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return MSG_SIN_CONEXION_PAQUETE;
  }
  return humanizeError(err, accion);
}

export function nuevaClaveIdempotencia(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
