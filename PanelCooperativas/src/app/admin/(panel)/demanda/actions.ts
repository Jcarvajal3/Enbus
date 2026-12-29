"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireSuperAdmin, esUuid } from "@/lib/data/admin-auth";
import { humanizeError } from "@/lib/errores";
import {
  ESTADOS_BAJA_WEB,
  ESTADOS_DEMANDA,
  ESTADOS_SOPORTE_WEB,
  type EstadoBajaWeb,
  type EstadoDemanda,
  type EstadoSoporteWeb,
} from "@/lib/data/admin-demanda";

export interface ResultadoAccionDemanda {
  success: boolean;
  error?: string;
}

const SET_ESTADOS_DEMANDA = new Set<string>(ESTADOS_DEMANDA);
const SET_ESTADOS_SOPORTE = new Set<string>(ESTADOS_SOPORTE_WEB);
const SET_ESTADOS_BAJA = new Set<string>(ESTADOS_BAJA_WEB);

const REGISTRO_NO_ENCONTRADO = "No encontramos el registro. Actualiza la página e intenta de nuevo.";

export async function actualizarEstadoDemanda(
  id: string,
  estado: EstadoDemanda
): Promise<ResultadoAccionDemanda> {
  try {
    await requireSuperAdmin();
    if (!esUuid(id)) return { success: false, error: REGISTRO_NO_ENCONTRADO };
    if (!SET_ESTADOS_DEMANDA.has(estado)) {
      return { success: false, error: "Estado de lista de espera no válido." };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("solicitudes_demanda")
      .update({ estado })
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[actualizarEstadoDemanda]", error);
      return { success: false, error: humanizeError(error, "actualizar la solicitud de lista de espera") };
    }
    if (!data) return { success: false, error: REGISTRO_NO_ENCONTRADO };

    revalidatePath("/admin/demanda");
    return { success: true };
  } catch (error) {
    console.error("[actualizarEstadoDemanda]", error);
    return { success: false, error: humanizeError(error, "actualizar la solicitud de lista de espera") };
  }
}

export async function actualizarEstadoSoporteWeb(
  id: string,
  estado: EstadoSoporteWeb
): Promise<ResultadoAccionDemanda> {
  try {
    await requireSuperAdmin();
    if (!esUuid(id)) return { success: false, error: REGISTRO_NO_ENCONTRADO };
    if (!SET_ESTADOS_SOPORTE.has(estado)) {
      return { success: false, error: "Estado de soporte no válido." };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("solicitudes_soporte_web")
      .update({ estado })
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[actualizarEstadoSoporteWeb]", error);
      return { success: false, error: humanizeError(error, "actualizar el ticket de soporte") };
    }
    if (!data) return { success: false, error: REGISTRO_NO_ENCONTRADO };

    revalidatePath("/admin/demanda");
    return { success: true };
  } catch (error) {
    console.error("[actualizarEstadoSoporteWeb]", error);
    return { success: false, error: humanizeError(error, "actualizar el ticket de soporte") };
  }
}

export async function actualizarEstadoBajaWeb(
  id: string,
  estado: EstadoBajaWeb,
  notasAdmin?: string
): Promise<ResultadoAccionDemanda> {
  try {
    const admin = await requireSuperAdmin();
    if (!esUuid(id)) return { success: false, error: REGISTRO_NO_ENCONTRADO };
    if (!SET_ESTADOS_BAJA.has(estado)) {
      return { success: false, error: "Estado de solicitud de baja no válido." };
    }

    const payload: {
      estado: EstadoBajaWeb;
      notas_admin?: string | null;
      atendida_por?: string | null;
      atendida_at?: string | null;
    } = { estado };

    if (notasAdmin !== undefined) {
      const limpio = notasAdmin.trim().slice(0, 500);
      payload.notas_admin = limpio.length > 0 ? limpio : null;
    }

    if (estado === "COMPLETADA" || estado === "RECHAZADA") {
      payload.atendida_por = admin.id;
      payload.atendida_at = new Date().toISOString();
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("solicitudes_baja_web")
      .update(payload)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("[actualizarEstadoBajaWeb]", error);
      return { success: false, error: humanizeError(error, "actualizar la solicitud de baja") };
    }
    if (!data) return { success: false, error: REGISTRO_NO_ENCONTRADO };

    revalidatePath("/admin/demanda");
    return { success: true };
  } catch (error) {
    console.error("[actualizarEstadoBajaWeb]", error);
    return { success: false, error: humanizeError(error, "actualizar la solicitud de baja") };
  }
}
