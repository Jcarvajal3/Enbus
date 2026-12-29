export const VERTICALES_DEMANDA = ["pasaje", "encomienda", "posada", "traslado", "paquete"] as const;
export type VerticalDemanda = (typeof VERTICALES_DEMANDA)[number];

export const ESTADOS_DEMANDA = ["PENDIENTE", "NOTIFICADA", "ATENDIDA", "DESCARTADA"] as const;
export type EstadoDemanda = (typeof ESTADOS_DEMANDA)[number];

export const CATEGORIAS_SOPORTE_WEB = ["PAGO", "BOLETO", "ENCOMIENDA", "PAQUETE", "CUENTA", "OTRO"] as const;
export type CategoriaSoporteWeb = (typeof CATEGORIAS_SOPORTE_WEB)[number];

export const ESTADOS_SOPORTE_WEB = ["ABIERTA", "EN_REVISION", "RESUELTA"] as const;
export type EstadoSoporteWeb = (typeof ESTADOS_SOPORTE_WEB)[number];

export const ESTADOS_BAJA_WEB = ["RECIBIDA", "EN_REVISION", "COMPLETADA", "RECHAZADA"] as const;
export type EstadoBajaWeb = (typeof ESTADOS_BAJA_WEB)[number];

export type NivelSlaOperador = "OPTIMO" | "ATENCION" | "CRITICO" | "SIN_DATOS";

export interface TotalesDemanda {
  waitlist_pendientes: number;
  waitlist_periodo: number;
  busquedas_vacias: number;
  errores_404: number;
  soporte_abierto: number;
  bajas_pendientes: number;
}

export interface RutaSinCobertura {
  origen: string | null;
  destino: string | null;
  vertical: string;
  busquedas_vacias: number;
  waitlist_count: number;
  total_demanda: number;
}

export interface DemandaPorVertical {
  vertical: string;
  pendientes: number;
  total: number;
}

export interface Top404 {
  ruta_path: string;
  hits: number;
  ultimo_visto: string;
  referrer: string | null;
}

export interface MetricaExperimento {
  experimento: string;
  variante: string;
  exposiciones: number;
  conversiones: number;
}

export interface MetricasDemandaCobertura {
  totales: TotalesDemanda;
  rutas_sin_cobertura: RutaSinCobertura[];
  demanda_por_vertical: DemandaPorVertical[];
  top_404: Top404[];
  experimentos: MetricaExperimento[];
}

export interface SlaOperador {
  cooperativa_id: string;
  nombre: string;
  tipo_aliado: string | null;
  pagos_verificados: number;
  pagos_pendientes: number;
  pagos_rechazados: number;
  minutos_mediana_verificacion: number | null;
  minutos_promedio_verificacion: number | null;
  tasa_aprobacion: number | null;
  calificacion_promedio: number | null;
  total_calificaciones: number;
  total_opiniones: number;
  opiniones_positivas_pct: number | null;
  nivel_sla: NivelSlaOperador;
}

export interface SolicitudDemandaRow {
  id: string;
  vertical: VerticalDemanda;
  origen: string | null;
  destino: string | null;
  fecha_deseada: string | null;
  referencia_item: string | null;
  nombre: string | null;
  contacto_whatsapp: string | null;
  contacto_email: string | null;
  nota: string | null;
  estado: EstadoDemanda;
  created_at: string;
}

export interface SolicitudSoporteWebRow {
  id: string;
  folio: string;
  categoria: CategoriaSoporteWeb;
  referencia_codigo: string | null;
  nombre: string;
  contacto: string;
  mensaje: string;
  ruta_origen: string | null;
  estado: EstadoSoporteWeb;
  created_at: string;
}

export interface SolicitudBajaWebRow {
  id: string;
  folio: string;
  email: string;
  telefono: string | null;
  motivo: string | null;
  estado: EstadoBajaWeb;
  sla_fecha_limite: string;
  notas_admin: string | null;
  atendida_at: string | null;
  created_at: string;
}

export interface DatosAdminDemanda {
  dias: number;
  ahoraIso: string;
  metricas: MetricasDemandaCobertura;
  slaOperadores: SlaOperador[];
  solicitudesDemanda: SolicitudDemandaRow[];
  solicitudesSoporte: SolicitudSoporteWebRow[];
  solicitudesBaja: SolicitudBajaWebRow[];
  migracionPendiente: boolean;
}
