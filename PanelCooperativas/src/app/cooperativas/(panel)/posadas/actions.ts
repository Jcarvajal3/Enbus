"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function perfilAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Tu sesión expiró. Inicia sesión de nuevo." };
  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || profile.role !== "admin_cooperativa" || !profile.cooperativa_id) {
    return { ok: false as const, error: "Solo el administrador puede gestionar las posadas." };
  }
  return { ok: true as const, supabase, cooperativaId: profile.cooperativa_id as string };
}

export async function guardarPosada(formData: FormData, posadaId?: string) {
  if (posadaId !== undefined && !UUID_RE.test(posadaId)) return { error: "Posada inválida." };
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };

  const nombre = String(formData.get("nombre") ?? "").trim();
  const estado_geo = String(formData.get("estado_geo") ?? "").trim();
  const ciudad = String(formData.get("ciudad") ?? "").trim();
  const direccion = String(formData.get("direccion") ?? "").trim();
  const descripcion = String(formData.get("descripcion") ?? "").trim() || null;
  const servicios = String(formData.get("servicios") ?? "")
    .split(/\r?\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
  const publicada = formData.get("publicada") === "on";

  if (!nombre || !estado_geo || !ciudad || !direccion) {
    return { error: "Completa nombre, estado, ciudad y dirección." };
  }

  const payload = { nombre, estado_geo, ciudad, direccion, descripcion, servicios, publicada, activo: true };

  if (posadaId) {
    const { error } = await ctx.supabase
      .from("posadas")
      .update(payload)
      .eq("id", posadaId)
      .eq("cooperativa_id", ctx.cooperativaId);
    if (error) return { error: humanizeError(error, "actualizar la posada") };
  } else {
    const { error } = await ctx.supabase
      .from("posadas")
      .insert({ ...payload, cooperativa_id: ctx.cooperativaId });
    if (error) return { error: humanizeError(error, "crear la posada") };
  }

  revalidatePath("/cooperativas/posadas");
  revalidatePath("/");
  return { success: true as const };
}

export async function agregarHabitacionPosada(formData: FormData) {
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };
  const posada_id = String(formData.get("posada_id") ?? "");
  const nombre = String(formData.get("nombre") ?? "").trim();
  const capacidad = Math.max(1, Math.min(20, Math.round(Number(formData.get("capacidad") ?? 2))));
  const cantidad_total = Math.max(1, Math.min(200, Math.round(Number(formData.get("cantidad_total") ?? 1))));
  const precio_noche_usd = Number(formData.get("precio_noche_usd") ?? 0);

  if (!UUID_RE.test(posada_id) || !nombre || !Number.isFinite(precio_noche_usd) || precio_noche_usd <= 0) {
    return { error: "Completa el nombre y un precio por noche válido en USD." };
  }

  const { error } = await ctx.supabase
    .from("posada_habitaciones")
    .insert({ posada_id, nombre, capacidad, cantidad_total, precio_noche_usd, activo: true });
  if (error) return { error: humanizeError(error, "agregar habitación") };

  revalidatePath("/cooperativas/posadas");
  revalidatePath("/");
  return { success: true as const };
}
