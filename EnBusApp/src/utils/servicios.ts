import { supabase } from './supabase';

export type ModuloServicio =
  | 'pasajes'
  | 'encomiendas'
  | 'traslados'
  | 'alquiler'
  | 'paquetes'
  | 'posadas';

export type TipoVehiculo = 'bus' | 'minibus' | 'van' | 'sedan';
export type TipoTraslado = 'aeropuerto' | 'interurbano';

export interface TrasladoTarifaApp {
  id: string;
  cooperativa_id: string;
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
}

export interface PaqueteApp {
  id: string;
  cooperativa_id: string;
  slug: string;
  titulo: string;
  resumen: string | null;
  destino: string;
  punto_encuentro: string | null;
  duracion_dias: number;
  duracion_noches: number;
  incluye: string[];
  no_incluye: string[];
  fotos: string[];
}

export interface PosadaApp {
  id: string;
  cooperativa_id: string;
  nombre: string;
  estado_geo: string;
  ciudad: string;
  direccion: string;
  descripcion: string | null;
  servicios: string[];
  fotos: string[];
}

/** Módulos activos de un aliado/cooperativa. */
export async function listarModulosCooperativa(cooperativaId: string): Promise<ModuloServicio[]> {
  const { data, error } = await supabase
    .from('cooperativa_modulos')
    .select('modulo')
    .eq('cooperativa_id', cooperativaId)
    .eq('activo', true);
  if (error) return [];
  return (data ?? []).map((f) => f.modulo as ModuloServicio);
}

/** Tarifas activas de traslados ejecutivos y aeropuerto. */
export async function listarTarifasTraslado(tipo?: TipoTraslado): Promise<TrasladoTarifaApp[]> {
  let q = supabase
    .from('traslado_tarifas')
    .select(
      'id, cooperativa_id, tipo, nombre, origen_zona, destino_zona, tipo_vehiculo, max_pasajeros, max_maletas, precio_base_usd, recargo_nocturno_usd, recargo_maleta_usd, duracion_estimada_min'
    )
    .eq('activo', true)
    .order('precio_base_usd', { ascending: true });
  if (tipo) q = q.eq('tipo', tipo);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as TrasladoTarifaApp[];
}

export async function reservarTraslado(params: {
  tarifaId: string;
  origenDireccion: string;
  destinoDireccion: string;
  fechaHoraInicioIso: string;
  pasajeros: number;
  maletas?: number;
  numeroVuelo?: string;
  notas?: string;
}) {
  const { data, error } = await supabase.rpc('fn_crear_reserva_traslado', {
    p_tarifa_id: params.tarifaId,
    p_origen_direccion: params.origenDireccion,
    p_destino_direccion: params.destinoDireccion,
    p_fecha_hora_inicio: params.fechaHoraInicioIso,
    p_pasajeros: params.pasajeros,
    p_maletas: params.maletas ?? 0,
    p_numero_vuelo: params.numeroVuelo ?? null,
    p_notas: params.notas ?? null,
  });
  if (error) throw error;
  return data;
}

export async function solicitarAlquiler(params: {
  origen: string;
  destino: string;
  fechaSalidaIso: string;
  fechaRegresoIso: string;
  pasajeros: number;
  cooperativaId?: string;
  tipoVehiculo?: TipoVehiculo;
  itinerarioNotas?: string;
}) {
  const { data, error } = await supabase.rpc('fn_crear_solicitud_alquiler', {
    p_origen: params.origen,
    p_destino: params.destino,
    p_fecha_salida: params.fechaSalidaIso,
    p_fecha_regreso: params.fechaRegresoIso,
    p_pasajeros: params.pasajeros,
    p_cooperativa_id: params.cooperativaId ?? null,
    p_tipo_vehiculo: params.tipoVehiculo ?? null,
    p_itinerario_notas: params.itinerarioNotas ?? null,
  });
  if (error) throw error;
  return data;
}

export async function aceptarCotizacionAlquiler(cotizacionId: string) {
  const { data, error } = await supabase.rpc('fn_aceptar_cotizacion_alquiler', {
    p_cotizacion_id: cotizacionId,
  });
  if (error) throw error;
  return data;
}

export async function listarPaquetesPublicados(): Promise<PaqueteApp[]> {
  const { data, error } = await supabase
    .from('paquetes')
    .select(
      'id, cooperativa_id, slug, titulo, resumen, destino, punto_encuentro, duracion_dias, duracion_noches, incluye, no_incluye, fotos'
    )
    .eq('activo', true)
    .eq('publicado', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as PaqueteApp[];
}

export async function reservarPaquete(params: {
  salidaId: string;
  varianteId: string;
  cantidad: number;
  pasajeros?: { nombre_completo: string; cedula?: string; telefono?: string; notas?: string }[];
}) {
  const { data, error } = await supabase.rpc('fn_reservar_paquete', {
    p_salida_id: params.salidaId,
    p_variante_id: params.varianteId,
    p_cantidad: params.cantidad,
    p_pasajeros: params.pasajeros ?? [],
  });
  if (error) throw error;
  return data;
}

export async function listarPosadasPublicadas(): Promise<PosadaApp[]> {
  const { data, error } = await supabase
    .from('posadas')
    .select('id, cooperativa_id, nombre, estado_geo, ciudad, direccion, descripcion, servicios, fotos')
    .eq('activo', true)
    .eq('publicada', true)
    .order('nombre', { ascending: true });
  if (error) throw error;
  return (data ?? []) as PosadaApp[];
}

export async function reservarPosada(params: {
  habitacionId: string;
  checkIn: string;
  checkOut: string;
  huespedes: number;
}) {
  const { data, error } = await supabase.rpc('fn_reservar_posada', {
    p_habitacion_id: params.habitacionId,
    p_check_in: params.checkIn,
    p_check_out: params.checkOut,
    p_huespedes: params.huespedes,
  });
  if (error) throw error;
  return data;
}

/** Reporta un pago (total o abono parcial) para una orden de traslado, alquiler, paquete o posada. */
export async function reportarPagoOrden(params: {
  ordenId: string;
  metodoPagoId: string;
  moneda: 'VES' | 'USD';
  montoUsd: number;
  montoDeclarado: number;
  numeroReferencia?: string;
  bancoEmisor?: string;
  fechaTransaccion?: string;
  esAbono?: boolean;
  idempotencyKey?: string;
  comprobantePath?: string;
}) {
  const { data, error } = await supabase.rpc('fn_registrar_pago_orden', {
    p_orden_id: params.ordenId,
    p_metodo_pago_id: params.metodoPagoId,
    p_moneda: params.moneda,
    p_monto_usd: params.montoUsd,
    p_monto_declarado: params.montoDeclarado,
    p_numero_referencia: params.numeroReferencia ?? null,
    p_banco_emisor: params.bancoEmisor ?? null,
    p_fecha_transaccion: params.fechaTransaccion ?? null,
    p_es_abono: params.esAbono ?? false,
    p_idempotency_key: params.idempotencyKey ?? null,
    p_comprobante_path: params.comprobantePath ?? null,
  });
  if (error) throw error;
  return data;
}
