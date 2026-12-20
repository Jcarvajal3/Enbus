"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function slugify(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function listaLineas(valor: FormDataEntryValue | null): string[] {
  return String(valor ?? "")
    .split(/\r?\n|,/)
    .map((x) => x.trim())
    .filter(Boolean);
}

async function perfilAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: "Tu sesión expiró. Inicia sesión de nuevo." };
  const { data: profile } = await supabase.from("profiles").select("cooperativa_id, role").eq("id", user.id).single();
  if (!profile || profile.role !== "admin_cooperativa" || !profile.cooperativa_id) {
    return { ok: false as const, error: "Solo el administrador puede gestionar paquetes turísticos." };
  }
  return { ok: true as const, supabase, cooperativaId: profile.cooperativa_id as string };
}

export async function guardarPaquete(
  formData: FormData,
  paqueteId?: string
): Promise<{ success: true; error?: undefined } | { success?: undefined; error: string }> {
  if (paqueteId !== undefined && !UUID_RE.test(paqueteId)) return { error: "Paquete inválido." };
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };

  const titulo = String(formData.get("titulo") ?? "").trim();
  const destino = String(formData.get("destino") ?? "").trim();
  const resumen = String(formData.get("resumen") ?? "").trim() || null;
  const descripcion = String(formData.get("descripcion") ?? "").trim() || null;
  const punto_encuentro = String(formData.get("punto_encuentro") ?? "").trim() || null;
  const duracion_dias = Math.max(1, Math.min(60, Math.round(Number(formData.get("duracion_dias") ?? 1))));
  const duracion_noches = Math.max(0, Math.min(60, Math.round(Number(formData.get("duracion_noches") ?? 0))));
  const incluye = listaLineas(formData.get("incluye"));
  const no_incluye = listaLineas(formData.get("no_incluye"));
  const politica_cancelacion = String(formData.get("politica_cancelacion") ?? "").trim() || null;
  const publicado = formData.get("publicado") === "on";
  const slug = slugify(String(formData.get("slug") ?? "") || titulo);

  if (!titulo || !destino || !slug) {
    return { error: "Completa al menos el título y el destino del paquete." };
  }

  const payload = {
    slug,
    titulo,
    destino,
    resumen,
    descripcion,
    punto_encuentro,
    duracion_dias,
    duracion_noches,
    incluye,
    no_incluye,
    politica_cancelacion,
    publicado,
    activo: true,
  };

  if (paqueteId) {
    const { error } = await ctx.supabase
      .from("paquetes")
      .update(payload)
      .eq("id", paqueteId)
      .eq("cooperativa_id", ctx.cooperativaId);
    if (error) return { error: humanizeError(error, "actualizar el paquete") };
  } else {
    const { error } = await ctx.supabase
      .from("paquetes")
      .insert({ ...payload, cooperativa_id: ctx.cooperativaId });
    if (error) {
      if (error.code === "23505") return { error: "Ya tienes un paquete con ese identificador (slug)." };
      return { error: humanizeError(error, "crear el paquete") };
    }
  }

  revalidatePath("/cooperativas/paquetes");
  revalidatePath("/");
  return { success: true };
}

export async function agregarItinerarioPaquete(formData: FormData) {
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };
  const paquete_id = String(formData.get("paquete_id") ?? "");
  const dia = Math.max(1, Math.round(Number(formData.get("dia") ?? 1)));
  const orden = Math.max(1, Math.round(Number(formData.get("orden") ?? 1)));
  const hora_ref = String(formData.get("hora_ref") ?? "").trim() || null;
  const titulo = String(formData.get("titulo") ?? "").trim();
  const descripcion = String(formData.get("descripcion") ?? "").trim() || null;
  if (!UUID_RE.test(paquete_id) || !titulo) return { error: "Completa el título del paso del itinerario." };

  const { error } = await ctx.supabase
    .from("paquete_itinerario")
    .insert({ paquete_id, dia, orden, hora_ref, titulo, descripcion });
  if (error) return { error: humanizeError(error, "agregar paso al itinerario") };

  revalidatePath("/cooperativas/paquetes");
  return { success: true as const };
}

export async function agregarVariantePaquete(formData: FormData) {
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };
  const paquete_id = String(formData.get("paquete_id") ?? "");
  const nombre = String(formData.get("nombre") ?? "").trim();
  const precio_usd = Number(formData.get("precio_usd") ?? 0);
  const anticipoRaw = String(formData.get("anticipo_usd") ?? "").trim();
  const anticipo_usd = anticipoRaw ? Number(anticipoRaw) : null;
  const personas_por_u = Math.max(1, Math.min(20, Math.round(Number(formData.get("personas_por_u") ?? 1))));
  if (!UUID_RE.test(paquete_id) || !nombre || !Number.isFinite(precio_usd) || precio_usd <= 0) {
    return { error: "Completa el nombre y un precio USD válido." };
  }

  const { error } = await ctx.supabase
    .from("paquete_variantes")
    .insert({ paquete_id, nombre, precio_usd, anticipo_usd, personas_por_u, activo: true });
  if (error) return { error: humanizeError(error, "agregar plan al paquete") };

  revalidatePath("/cooperativas/paquetes");
  revalidatePath("/");
  return { success: true as const };
}

export async function agregarSalidaPaquete(formData: FormData) {
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };
  const paquete_id = String(formData.get("paquete_id") ?? "");
  const inicioRaw = String(formData.get("fecha_inicio") ?? "").trim();
  const finRaw = String(formData.get("fecha_fin") ?? "").trim();
  const cupos_totales = Math.max(1, Math.min(500, Math.round(Number(formData.get("cupos_totales") ?? 20))));
  if (!UUID_RE.test(paquete_id) || !inicioRaw || !finRaw) {
    return { error: "Indica las fechas de inicio y fin de la salida." };
  }

  const { error } = await ctx.supabase.from("paquete_salidas").insert({
    paquete_id,
    cooperativa_id: ctx.cooperativaId,
    fecha_inicio: new Date(`${inicioRaw}:00-04:00`).toISOString(),
    fecha_fin: new Date(`${finRaw}:00-04:00`).toISOString(),
    cupos_totales,
    estado: "ABIERTA",
  });
  if (error) return { error: humanizeError(error, "programar salida del paquete") };

  revalidatePath("/cooperativas/paquetes");
  return { success: true as const };
}

export async function eliminarItinerarioItem(itemId: string) {
  const ctx = await perfilAdmin();
  if (!ctx.ok) return { error: ctx.error };
  if (!UUID_RE.test(itemId)) return { error: "Ítem inválido." };
  const { error } = await ctx.supabase.from("paquete_itinerario").delete().eq("id", itemId);
  if (error) return { error: humanizeError(error, "quitar paso del itinerario") };
  revalidatePath("/cooperativas/paquetes");
  return { success: true as const };
}
