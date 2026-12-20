"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";
import { cedulaParaGuardar, telefonoParaGuardar, TELEFONO_ERROR } from "@/lib/ve";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function perfilAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Tu sesión expiró. Inicia sesión de nuevo." };
  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || profile.role !== "admin_cooperativa" || !profile.cooperativa_id) {
    return { ok: false as const, error: "Solo el administrador puede gestionar los choferes." };
  }
  return { ok: true as const, supabase, cooperativaId: profile.cooperativa_id as string };
}

export async function guardarChofer(
  formData: FormData,
  choferId?: string
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (choferId !== undefined && !UUID_RE.test(choferId)) {
    return { error: "No encontramos ese chofer." };
  }
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };

  const nombre_completo = String(formData.get("nombre_completo") ?? "").trim().replace(/\s+/g, " ");
  const cedulaRaw = String(formData.get("cedula") ?? "").trim();
  const telefonoRaw = String(formData.get("telefono") ?? "").trim();
  const licencia_grado = String(formData.get("licencia_grado") ?? "").trim() || null;
  const licencia_vence = String(formData.get("licencia_vence") ?? "").trim() || null;
  const notas = String(formData.get("notas") ?? "").trim() || null;
  const activo = formData.get("activo") === "on";

  if (nombre_completo.length < 2 || nombre_completo.length > 80) {
    return { error: "El nombre del chofer debe tener entre 2 y 80 caracteres." };
  }
  const cedula = cedulaRaw ? cedulaParaGuardar(cedulaRaw) : null;
  if (cedulaRaw && !cedula) {
    return { error: "Revisa la cédula (ej. V-12345678)." };
  }
  const telefono = telefonoRaw ? telefonoParaGuardar(telefonoRaw) : null;
  if (telefonoRaw && !telefono) {
    return { error: TELEFONO_ERROR };
  }

  const payload = { nombre_completo, cedula, telefono, licencia_grado, licencia_vence, notas, activo };

  if (choferId) {
    const { data: filas, error } = await ctx.supabase
      .from("choferes")
      .update(payload)
      .eq("id", choferId)
      .eq("cooperativa_id", ctx.cooperativaId)
      .select("id");
    if (error) {
      if (error.code === "23505") return { error: "Ya tienes un chofer registrado con esa cédula." };
      return { error: humanizeError(error, "actualizar el chofer") };
    }
    if (!filas || filas.length === 0) return { error: "No encontramos ese chofer en tu empresa." };
  } else {
    const { error } = await ctx.supabase
      .from("choferes")
      .insert({ ...payload, cooperativa_id: ctx.cooperativaId });
    if (error) {
      if (error.code === "23505") return { error: "Ya tienes un chofer registrado con esa cédula." };
      return { error: humanizeError(error, "registrar el chofer") };
    }
  }

  revalidatePath("/cooperativas/choferes");
  revalidatePath("/cooperativas/traslados");
  return { success: true };
}

export async function eliminarChofer(
  choferId: string
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (!UUID_RE.test(choferId)) return { error: "No encontramos ese chofer." };
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };

  const { error } = await ctx.supabase
    .from("choferes")
    .delete()
    .eq("id", choferId)
    .eq("cooperativa_id", ctx.cooperativaId);
  if (error) return { error: humanizeError(error, "eliminar el chofer") };

  revalidatePath("/cooperativas/choferes");
  revalidatePath("/cooperativas/traslados");
  return { success: true };
}
