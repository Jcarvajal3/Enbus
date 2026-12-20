"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";
import type { EstadoTraslado, TipoTraslado, TipoVehiculo } from "@/lib/types/modulos";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS_TRASLADO: TipoTraslado[] = ["aeropuerto", "interurbano"];
const TIPOS_VEHICULO: TipoVehiculo[] = ["sedan", "van", "minibus", "bus"];
const ESTADOS_TRASLADO: EstadoTraslado[] = [
  "SOLICITADO",
  "CONFIRMADO",
  "ASIGNADO",
  "EN_CURSO",
  "COMPLETADO",
  "CANCELADO",
];

async function perfilStaff() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Tu sesión expiró. Inicia sesión de nuevo." };
  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || !["admin_cooperativa", "taquillero"].includes(profile.role) || !profile.cooperativa_id) {
    return { ok: false as const, error: "No tienes permiso para operar traslados." };
  }
  return { ok: true as const, supabase, role: profile.role as string, cooperativaId: profile.cooperativa_id as string };
}

export async function guardarTarifaTraslado(
  formData: FormData,
  tarifaId?: string
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (tarifaId !== undefined && !UUID_RE.test(tarifaId)) return { error: "Tarifa inválida." };
  const ctx = await perfilStaff();
  if (!ctx.ok) return { error: ctx.error };
  if (ctx.role !== "admin_cooperativa") {
    return { error: "Solo el administrador puede editar tarifas de traslado." };
  }

  const tipo = String(formData.get("tipo") ?? "aeropuerto") as TipoTraslado;
  const tipo_vehiculo = String(formData.get("tipo_vehiculo") ?? "sedan") as TipoVehiculo;
  const nombre = String(formData.get("nombre") ?? "").trim();
  const origen_zona = String(formData.get("origen_zona") ?? "").trim();
  const destino_zona = String(formData.get("destino_zona") ?? "").trim();
  const max_pasajeros = Number(formData.get("max_pasajeros") ?? 4);
  const max_maletas = Number(formData.get("max_maletas") ?? 2);
  const precio_base_usd = Number(formData.get("precio_base_usd") ?? 0);
  const recargo_nocturno_usd = Number(formData.get("recargo_nocturno_usd") ?? 0);
  const recargo_maleta_usd = Number(formData.get("recargo_maleta_usd") ?? 0);
  const duracion_estimada_min = Number(formData.get("duracion_estimada_min") ?? 60);
  const activo = formData.get("activo") === "on";

  if (!TIPOS_TRASLADO.includes(tipo) || !TIPOS_VEHICULO.includes(tipo_vehiculo)) {
    return { error: "Selecciona un tipo de traslado y de vehículo válidos." };
  }
  if (!nombre || !origen_zona || !destino_zona) {
    return { error: "Completa el nombre, el origen y el destino." };
  }
  if (!Number.isFinite(precio_base_usd) || precio_base_usd <= 0) {
    return { error: "El precio base en USD debe ser mayor a 0." };
  }

  const payload = {
    tipo,
    tipo_vehiculo,
    nombre,
    origen_zona,
    destino_zona,
    max_pasajeros: Math.max(1, Math.min(80, Math.round(max_pasajeros))),
    max_maletas: Math.max(0, Math.round(max_maletas)),
    precio_base_usd,
    recargo_nocturno_usd: Math.max(0, recargo_nocturno_usd),
    recargo_maleta_usd: Math.max(0, recargo_maleta_usd),
    duracion_estimada_min: Math.max(10, Math.min(1440, Math.round(duracion_estimada_min))),
    activo,
  };

  if (tarifaId) {
    const { error } = await ctx.supabase
      .from("traslado_tarifas")
      .update(payload)
      .eq("id", tarifaId)
      .eq("cooperativa_id", ctx.cooperativaId);
    if (error) return { error: humanizeError(error, "actualizar la tarifa de traslado") };
  } else {
    const { error } = await ctx.supabase
      .from("traslado_tarifas")
      .insert({ ...payload, cooperativa_id: ctx.cooperativaId });
    if (error) return { error: humanizeError(error, "crear la tarifa de traslado") };
  }

  revalidatePath("/cooperativas/traslados");
  return { success: true };
}

export async function asignarTraslado(
  reservaId: string,
  busId: string,
  choferId: string | null
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (!UUID_RE.test(reservaId) || !UUID_RE.test(busId)) {
    return { error: "Selecciona una reserva y una unidad válidas." };
  }
  const ctx = await perfilStaff();
  if (!ctx.ok) return { error: ctx.error };

  const { error } = await ctx.supabase.rpc("fn_asignar_traslado", {
    p_reserva_id: reservaId,
    p_bus_id: busId,
    p_chofer_id: choferId && UUID_RE.test(choferId) ? choferId : null,
  });
  if (error) return { error: humanizeError(error, "asignar unidad al traslado") };

  revalidatePath("/cooperativas/traslados");
  revalidatePath("/cooperativas/viajes");
  return { success: true };
}

export async function cambiarEstadoTraslado(
  reservaId: string,
  estado: EstadoTraslado
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (!UUID_RE.test(reservaId) || !ESTADOS_TRASLADO.includes(estado)) {
    return { error: "Datos inválidos." };
  }
  const ctx = await perfilStaff();
  if (!ctx.ok) return { error: ctx.error };

  const { error } = await ctx.supabase.rpc("fn_actualizar_estado_traslado", {
    p_reserva_id: reservaId,
    p_estado: estado,
  });
  if (error) return { error: humanizeError(error, "actualizar el estado del traslado") };

  revalidatePath("/cooperativas/traslados");
  return { success: true };
}
