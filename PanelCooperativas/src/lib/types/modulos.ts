// ─── Tipos de los módulos multiservicio (migraciones 20261219000001..000007) ──

export type TipoVehiculo = "bus" | "minibus" | "van" | "sedan";

export type Chofer = {
  id: string;
  cooperativa_id: string;
  profile_id: string | null;
  nombre_completo: string;
  cedula: string | null;
  telefono: string | null;
  licencia_grado: string | null;
  licencia_vence: string | null;
  notas: string | null;
  activo: boolean;
  created_at: string;
};

export type VehiculoBloqueo = {
  id: string;
  cooperativa_id: string;
  bus_id: string;
  inicio: string;
  fin: string;
  motivo: string;
  referencia_tipo: "manual" | "mantenimiento" | "traslado" | "alquiler" | "paquete";
  referencia_id: string | null;
  created_at: string;
};

export type TipoOrden = "boleto" | "encomienda" | "traslado" | "alquiler" | "paquete" | "posada";
export type EstadoOrden = "PENDIENTE" | "ABONO_PARCIAL" | "PAGADA" | "CANCELADA" | "REEMBOLSADA";

export type Orden = {
  id: string;
  codigo_orden: string;
  cooperativa_id: string;
  comprador_id: string;
  tipo: TipoOrden;
  referencia_id: string;
  monto_total_usd: number;
  monto_pagado_usd: number;
  permite_abono: boolean;
  anticipo_minimo_usd: number | null;
  estado: EstadoOrden;
  created_at: string;
};

export type TipoTraslado = "aeropuerto" | "interurbano";
export type EstadoTraslado = "SOLICITADO" | "CONFIRMADO" | "ASIGNADO" | "EN_CURSO" | "COMPLETADO" | "CANCELADO";

export type TrasladoTarifa = {
  id: string;
  tipo: TipoTraslado;
  nombre: string;
  origen_zona: string;
  destino_zona: string;
  tipo_vehiculo: TipoVehiculo;
  max_pasajeros: number;
  max_maletas: number;
  precio_base_usd: number;
  recargo_nocturno_usd: number;
  recargo_maleta_usd: number;
  duracion_estimada_min: number;
  activo: boolean;
};

export type TrasladoReserva = {
  id: string;
  codigo: string;
  tipo: TipoTraslado;
  origen_direccion: string;
  destino_direccion: string;
  fecha_hora_inicio: string;
  fecha_hora_fin: string;
  numero_vuelo: string | null;
  pasajeros: number;
  maletas: number;
  precio_total_usd: number;
  estado: EstadoTraslado;
  bus_id: string | null;
  chofer_id: string | null;
  orden_id: string | null;
};

export type AlquilerSolicitud = {
  id: string;
  codigo: string;
  origen: string;
  destino: string;
  fecha_salida: string;
  fecha_regreso: string;
  pasajeros: number;
  tipo_vehiculo_preferido: TipoVehiculo | null;
  itinerario_notas: string | null;
  estado: "ABIERTA" | "COTIZADA" | "ACEPTADA" | "RECHAZADA" | "CANCELADA";
  created_at: string;
};

export type AlquilerReserva = {
  id: string;
  codigo: string;
  fecha_salida: string;
  fecha_regreso: string;
  monto_total_usd: number;
  anticipo_usd: number;
  estado: "PENDIENTE_ANTICIPO" | "CONFIRMADA" | "EN_CURSO" | "COMPLETADA" | "CANCELADA";
  bus_id: string | null;
  chofer_id: string | null;
};

export type Paquete = {
  id: string;
  slug: string;
  titulo: string;
  resumen: string | null;
  destino: string;
  punto_encuentro: string | null;
  duracion_dias: number;
  duracion_noches: number;
  publicado: boolean;
  activo: boolean;
};

export type PaqueteSalida = {
  id: string;
  paquete_id: string;
  fecha_inicio: string;
  fecha_fin: string;
  cupos_totales: number;
  cupos_reservados: number;
  viaje_id: string | null;
  estado: "ABIERTA" | "AGOTADA" | "CERRADA" | "CANCELADA";
};

export type Posada = {
  id: string;
  nombre: string;
  estado_geo: string;
  ciudad: string;
  direccion: string;
  publicada: boolean;
  activo: boolean;
};

export type PosadaReserva = {
  id: string;
  codigo: string;
  check_in: string;
  check_out: string;
  noches: number;
  huespedes: number;
  monto_total_usd: number;
  estado: "RESERVADA" | "CONFIRMADA" | "CHECK_IN" | "CHECK_OUT" | "CANCELADA";
};
