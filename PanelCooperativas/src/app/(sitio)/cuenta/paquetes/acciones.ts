"use server";

// ─── Acciones de Mi cuenta → Paquetes ────────────────────────────────────────
// Todas corren con el cliente de sesión del pasajero (`sesionServidor`) contra
// las RPCs `SECURITY DEFINER` de la migración `20261220000004_paquetes_compra_web.sql`.

import { revalidatePath } from "next/cache";
import { esUuid } from "@/components/pasajero/cuenta/formato";
import {
  exito,
  falla,
  fallaDe,
  fallaDePago,
  SESION_VENCIDA,
  type ResultadoAccion,
} from "@/components/pasajero/cuenta/resultado";
import { sesionServidor, validarEntradaPago, type EntradaPago } from "@/components/pasajero/cuenta/servidor";
import { RUTAS_PASAJERO, urlReservaPaquete } from "@/lib/pasajero/rutas";

function refrescar(reservaId: string) {
  revalidatePath(RUTAS_PASAJERO.misPaquetes);
  revalidatePath(urlReservaPaquete(reservaId));
}

export interface EntradaPagoReservaPaquete extends EntradaPago {
  reservaId: string;
}

/** Reporta el pago digital de una reserva de paquete (`fn_checkout_paquete_web`). */
export async function reportarPagoReservaPaquete(
  entrada: EntradaPagoReservaPaquete
): Promise<ResultadoAccion<{ repetido: boolean }>> {
  const { supabase, uid } = await sesionServidor();
  if (!uid) return falla(SESION_VENCIDA, "EB_NO_AUTENTICADO");
  if (!entrada || !esUuid(entrada.reservaId)) return falla("No encontramos esta reserva.");

  const validada = await validarEntradaPago(supabase, entrada, uid);
  if ("error" in validada) return falla(validada.error);
  const e = validada.entrada;

  try {
    const { data, error } = await supabase.rpc("fn_checkout_paquete_web", {
      p_reserva_id: e.reservaId,
      p_metodo_pago_id: e.metodoPagoId,
      p_numero_referencia: e.numeroReferencia,
      p_fecha_transaccion: e.fechaTransaccion,
      p_banco_emisor: e.bancoEmisor,
      p_monto_declarado: e.montoDeclarado,
      p_idempotency_key: e.idempotencyKey,
      p_comprobante_path: e.comprobantePath ?? null,
    });
    if (error) return fallaDePago(error);

    refrescar(e.reservaId);
    const repetido = Boolean(data && typeof data === "object" && (data as { repetido?: unknown }).repetido);
    return exito({ repetido });
  } catch (err) {
    return fallaDe(err, "registrar tu pago");
  }
}

export interface DatosCancelacionPaquete {
  montoReembolsoUsd: number | null;
  cuposLiberados: number;
}

/** Cancela una reserva propia de paquete (`fn_cancelar_reserva_paquete_pasajero`). */
export async function cancelarReservaPaquetePasajero(entrada: {
  reservaId: string;
  motivo: string | null;
}): Promise<ResultadoAccion<DatosCancelacionPaquete>> {
  const { supabase, uid } = await sesionServidor();
  if (!uid) return falla(SESION_VENCIDA, "EB_NO_AUTENTICADO");
  if (!entrada || !esUuid(entrada.reservaId)) return falla("No encontramos esta reserva.");

  const motivo = typeof entrada.motivo === "string" ? entrada.motivo.trim().slice(0, 300) : "";

  try {
    const { data, error } = await supabase.rpc("fn_cancelar_reserva_paquete_pasajero", {
      p_reserva_id: entrada.reservaId,
      p_motivo: motivo || null,
    });
    if (error) return fallaDePago(error);

    const r = (data ?? {}) as { monto_reembolso?: number | string | null; cupos_liberados?: number | string | null };
    const reembolsoRaw = r.monto_reembolso != null ? Number(r.monto_reembolso) : null;
    const cupos = Math.max(0, Math.trunc(Number(r.cupos_liberados ?? 0) || 0));

    refrescar(entrada.reservaId);
    return exito({
      montoReembolsoUsd: reembolsoRaw !== null && Number.isFinite(reembolsoRaw) ? reembolsoRaw : null,
      cuposLiberados: cupos,
    });
  } catch (err) {
    return fallaDe(err, "cancelar tu reserva");
  }
}

/** Libera una reserva sin pago pendiente (`fn_liberar_reserva_paquete`). */
export async function liberarReservaPaquetePasajero(
  reservaId: string
): Promise<ResultadoAccion<{ liberada: boolean; cuposLiberados: number }>> {
  const { supabase, uid } = await sesionServidor();
  if (!uid) return falla(SESION_VENCIDA, "EB_NO_AUTENTICADO");
  if (!esUuid(reservaId)) return falla("No encontramos esta reserva.");

  try {
    const { data, error } = await supabase.rpc("fn_liberar_reserva_paquete", {
      p_reserva_id: reservaId,
    });
    if (error) return fallaDePago(error);

    const r = (data ?? {}) as { liberada?: unknown; cupos_liberados?: number | string | null };
    refrescar(reservaId);
    return exito({
      liberada: r.liberada === true,
      cuposLiberados: Math.max(0, Math.trunc(Number(r.cupos_liberados ?? 0) || 0)),
    });
  } catch (err) {
    return fallaDe(err, "liberar tu reserva");
  }
}
