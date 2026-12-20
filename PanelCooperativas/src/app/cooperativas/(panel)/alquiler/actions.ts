"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function enviarCotizacionAlquiler(
  formData: FormData
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  const solicitudId = String(formData.get("solicitud_id") ?? "");
  const monto = Number(formData.get("monto_total_usd") ?? 0);
  const anticipo = Number(formData.get("anticipo_usd") ?? 0);
  const busIdRaw = String(formData.get("bus_id") ?? "").trim();
  const condiciones = String(formData.get("condiciones") ?? "").trim() || null;
  const incluyeChofer = formData.get("incluye_chofer") === "on";
  const incluyePeajes = formData.get("incluye_peajes") === "on";
  const validaHastaRaw = String(formData.get("valida_hasta") ?? "").trim();

  if (!UUID_RE.test(solicitudId)) return { error: "Solicitud inválida." };
  if (!Number.isFinite(monto) || monto <= 0) return { error: "El monto total debe ser mayor a 0." };
  if (!Number.isFinite(anticipo) || anticipo < 0 || anticipo > monto) {
    return { error: "El anticipo debe estar entre 0 y el monto total." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_enviar_cotizacion_alquiler", {
    p_solicitud_id: solicitudId,
    p_monto_total_usd: monto,
    p_anticipo_usd: anticipo,
    p_bus_id: busIdRaw && UUID_RE.test(busIdRaw) ? busIdRaw : null,
    p_condiciones: condiciones,
    p_incluye_chofer: incluyeChofer,
    p_incluye_peajes: incluyePeajes,
    p_valida_hasta: validaHastaRaw ? new Date(`${validaHastaRaw}T23:59:59-04:00`).toISOString() : null,
  });
  if (error) return { error: humanizeError(error, "enviar la cotización") };

  revalidatePath("/cooperativas/alquiler");
  return { success: true };
}
