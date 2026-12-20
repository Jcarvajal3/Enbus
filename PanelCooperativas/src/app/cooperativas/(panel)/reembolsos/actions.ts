"use server";

// ─── Reembolsos: bandeja y registro de devoluciones (#27, P-49) ─────────────
// Todo pasa por RPC SECURITY DEFINER (fase 3): el servidor valida que los
// boletos sean de la cooperativa del usuario, marca el reembolso como hecho y
// avisa al pasajero en la misma transacción.

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { codigoEB, humanizeError, parseDetalleEB } from "@/lib/errores";
import type {
  FiltroReembolsos,
  MetodoReembolso,
  Reembolso,
  ReembolsoPaquete,
  ResultadoRegistrarReembolso,
  ResultadoRegistrarReembolsoPaquete,
} from "@/lib/types/reembolsos";

export type ResultadoAccion<T> =
  | { success: true; data: T; error?: undefined; codigo?: undefined; campo?: undefined }
  | {
      success: false;
      data?: undefined;
      error: string;
      /** Código EB_* si lo hubo. */
      codigo?: string;
      /** Campo del formulario que causó el error (detail.campo). */
      campo?: string;
    };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METODOS: MetodoReembolso[] = ["PAGO_MOVIL", "TRANSFERENCIA_BANCARIA", "ZELLE", "EFECTIVO"];

function fallo(error: unknown, accion: string): { success: false; error: string; codigo?: string; campo?: string } {
  const campo = parseDetalleEB(error).campo;
  return {
    success: false,
    error: humanizeError(error, accion),
    codigo: codigoEB(error) ?? undefined,
    campo: typeof campo === "string" ? campo : undefined,
  };
}

/** Boletos cancelados con dinero por devolver (o ya devuelto) de la cooperativa. */
export async function listarReembolsos(
  estado: FiltroReembolsos = "TODOS"
): Promise<ResultadoAccion<Reembolso[]>> {
  const pEstado: FiltroReembolsos = estado === "PENDIENTE" || estado === "PROCESADO" ? estado : "TODOS";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_reembolsos", { p_estado: pEstado });
  if (error) {
    console.error("[listarReembolsos] Error:", error);
    return fallo(error, "cargar los reembolsos");
  }
  const filas = ((data ?? []) as Reembolso[]).map((r) => ({ ...r, monto_usd: Number(r.monto_usd ?? 0) }));
  return { success: true, data: filas };
}

/**
 * Registra que la cooperativa ya devolvió el dinero de uno o varios boletos de
 * una misma compra. La referencia es obligatoria salvo en efectivo.
 */
export async function registrarReembolso(input: {
  boletoIds: string[];
  metodo: MetodoReembolso;
  referencia: string;
  nota?: string;
}): Promise<ResultadoAccion<ResultadoRegistrarReembolso>> {
  const ids = Array.from(new Set((input.boletoIds ?? []).filter((id) => UUID_RE.test(id ?? ""))));
  if (ids.length === 0) {
    return { success: false, error: "No encontramos los boletos de esta devolución. Actualiza la lista." };
  }
  if (!METODOS.includes(input.metodo)) {
    return { success: false, error: "Elige cómo devolviste el dinero.", campo: "metodo" };
  }
  const referencia = (input.referencia ?? "").trim();
  if (input.metodo !== "EFECTIVO" && referencia.replace(/[^A-Za-z0-9]/g, "").length < 4) {
    return {
      success: false,
      error: "Escribe la referencia de la devolución (mínimo 4 caracteres).",
      campo: "referencia",
    };
  }
  const nota = (input.nota ?? "").trim();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_registrar_reembolso", {
    p_boleto_ids: ids,
    p_metodo: input.metodo,
    p_referencia: referencia || null,
    p_nota: nota ? nota.slice(0, 500) : null,
  });
  if (error) {
    console.error("[registrarReembolso] Error:", error);
    return fallo(error, "registrar la devolución");
  }

  revalidatePath("/cooperativas/reembolsos");
  return { success: true, data: (data ?? { procesados: 0, ya_procesados: 0 }) as ResultadoRegistrarReembolso };
}

/** Reservas de paquetes canceladas con dinero por devolver (o ya devuelto) de la agencia. */
export async function listarReembolsosPaquetes(
  estado: FiltroReembolsos = "TODOS"
): Promise<ResultadoAccion<ReembolsoPaquete[]>> {
  const pEstado: FiltroReembolsos = estado === "PENDIENTE" || estado === "PROCESADO" ? estado : "TODOS";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_reembolsos_paquetes", { p_estado: pEstado });
  if (error) {
    // Tolerante si la migración de reservas de paquetes (3A) aún no se ha aplicado.
    if (error.code === "PGRST202" || error.code === "42883") {
      return { success: true, data: [] };
    }
    console.error("[listarReembolsosPaquetes] Error:", error);
    return fallo(error, "cargar los reembolsos de paquetes");
  }
  const filas = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    reserva_id: String(r.reserva_id ?? ""),
    codigo: String(r.codigo_reserva ?? r.codigo ?? ""),
    paquete_id: String(r.paquete_id ?? ""),
    paquete_titulo: String(r.paquete_titulo ?? "Paquete turístico"),
    salida_id: String(r.salida_id ?? ""),
    fecha_inicio: String(r.fecha_inicio ?? ""),
    cantidad_personas: Number(r.cantidad_personas ?? 1),
    titular_nombre: String(r.contacto_nombre ?? r.titular_nombre ?? "Cliente"),
    titular_cedula: (r.titular_cedula as string | null) ?? null,
    titular_telefono: (r.contacto_telefono ?? r.titular_telefono ?? null) as string | null,
    cancelada_at: String(r.cancelado_at ?? r.cancelada_at ?? ""),
    motivo_cancelacion: (r.motivo_cancelacion as string | null) ?? null,
    cancelado_por: (r.cancelado_por ?? "AGENCIA") as ReembolsoPaquete["cancelado_por"],
    monto_usd: Number(r.monto_usd ?? 0),
    pago_id: (r.pago_id as string | null) ?? null,
    pago_metodo: (r.pago_metodo as ReembolsoPaquete["pago_metodo"]) ?? null,
    pago_banco_emisor: (r.pago_banco_emisor as string | null) ?? null,
    pago_referencia: (r.pago_referencia as string | null) ?? null,
    pago_moneda: (r.pago_moneda as ReembolsoPaquete["pago_moneda"]) ?? null,
    pago_estado: (r.pago_estado as ReembolsoPaquete["pago_estado"]) ?? null,
    procesado: Boolean(r.procesado),
    procesado_at: (r.procesado_at as string | null) ?? null,
    reembolso_metodo: (r.reembolso_metodo as ReembolsoPaquete["reembolso_metodo"]) ?? null,
    reembolso_referencia: (r.reembolso_referencia as string | null) ?? null,
    reembolso_nota: (r.reembolso_nota as string | null) ?? null,
  }));
  return { success: true, data: filas };
}

/**
 * Registra que la agencia ya devolvió el dinero de una reserva de paquete cancelada.
 * La referencia es obligatoria salvo en efectivo.
 */
export async function registrarReembolsoPaquete(input: {
  reservaId: string;
  metodo: MetodoReembolso;
  referencia: string;
  nota?: string;
}): Promise<ResultadoAccion<ResultadoRegistrarReembolsoPaquete>> {
  if (!UUID_RE.test(input.reservaId ?? "")) {
    return { success: false, error: "No encontramos la reserva de esta devolución. Actualiza la lista." };
  }
  if (!METODOS.includes(input.metodo)) {
    return { success: false, error: "Elige cómo devolviste el dinero.", campo: "metodo" };
  }
  const referencia = (input.referencia ?? "").trim();
  if (input.metodo !== "EFECTIVO" && referencia.replace(/[^A-Za-z0-9]/g, "").length < 4) {
    return {
      success: false,
      error: "Escribe la referencia de la devolución (mínimo 4 caracteres).",
      campo: "referencia",
    };
  }
  const nota = (input.nota ?? "").trim();

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_registrar_reembolso_paquete", {
    p_reserva_id: input.reservaId,
    p_metodo: input.metodo,
    p_referencia: referencia || null,
    p_nota: nota ? nota.slice(0, 500) : null,
  });
  if (error) {
    console.error("[registrarReembolsoPaquete] Error:", error);
    return fallo(error, "registrar la devolución");
  }

  revalidatePath("/cooperativas/reembolsos");
  revalidatePath("/cooperativas/reservas-paquetes");
  return {
    success: true,
    data: (data ?? { ok: true, ya_procesado: false }) as ResultadoRegistrarReembolsoPaquete,
  };
}
