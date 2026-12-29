"use server";

import { supabaseSitio } from "@/lib/sitio/consultas";
import { consumirLimitePorIp, minutosTexto, textoEntrada } from "@/lib/sitio/limites";
import { telefonoParaGuardar } from "@/lib/ve";

export interface EntradaSolicitudBajaWeb {
  email: string;
  telefono?: string | null;
  motivo?: string | null;
}

export type ResultadoSolicitudBajaWeb =
  | { ok: true; folio: string; slaFechaLimite: string }
  | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Máximo 5 solicitudes cada 15 minutos por IP.
const LIMITE_BAJA_WEB = {
  prefijo: "baja-web",
  maximo: 5,
  ventanaSegundos: 15 * 60,
} as const;

type RespuestaRpcBaja = {
  id?: string;
  folio?: string;
  sla_fecha_limite?: string;
};

function extraerRespuestaRpc(data: unknown): { folio: string; slaFechaLimite: string } | null {
  if (!data || typeof data !== "object") return null;
  const r = data as RespuestaRpcBaja;
  const folio = typeof r.folio === "string" ? r.folio.trim() : "";
  if (!folio) return null;
  const slaRaw = typeof r.sla_fecha_limite === "string" ? r.sla_fecha_limite.trim() : "";
  const slaFechaLimite = slaRaw || new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
  return { folio, slaFechaLimite };
}

export async function solicitarBajaWeb(
  entrada: EntradaSolicitudBajaWeb
): Promise<ResultadoSolicitudBajaWeb> {
  const raw = (entrada ?? {}) as Partial<Record<keyof EntradaSolicitudBajaWeb, unknown>>;

  const email = textoEntrada(raw.email, 160).toLowerCase();
  if (email.length < 5 || !EMAIL_RE.test(email)) {
    return { ok: false, error: "Escribe un correo electrónico válido." };
  }

  const telefonoCrudo = textoEntrada(raw.telefono, 30);
  let telefono: string | null = null;
  if (telefonoCrudo) {
    telefono = telefonoParaGuardar(telefonoCrudo);
    if (!telefono) {
      return {
        ok: false,
        error: "Escribe un teléfono venezolano válido, por ejemplo 0414-123.45.67, o déjalo vacío.",
      };
    }
  }

  const motivo = textoEntrada(raw.motivo, 300) || null;

  const admin = supabaseSitio();
  if (admin) {
    const limite = await consumirLimitePorIp(
      admin,
      LIMITE_BAJA_WEB.prefijo,
      LIMITE_BAJA_WEB.maximo,
      LIMITE_BAJA_WEB.ventanaSegundos
    );
    if (!limite.permitido) {
      return {
        ok: false,
        error: `Recibimos varias solicitudes seguidas desde tu conexión. Intenta de nuevo en ${minutosTexto(limite.reintentarEnSegundos)}.`,
      };
    }
  }

  const paramsRpc = {
    p_email: email,
    p_telefono: telefono,
    p_motivo: motivo,
  };

  if (!admin) {
    return {
      ok: false,
      error:
        "El formulario de solicitud web está en mantenimiento en este momento. Escríbenos desde el Centro de ayuda y tramitamos tu baja.",
    };
  }

  try {
    const { data, error } = await admin.rpc("fn_solicitar_baja_web", paramsRpc);
    const resultado = !error ? extraerRespuestaRpc(data) : null;
    const ultimoError = error ?? null;
    if (error) {
      console.error("[solicitarBajaWeb] fn_solicitar_baja_web falló:", error.code, error.message);
    }

    if (!resultado) {
      if (ultimoError?.code === "42883" || ultimoError?.code === "PGRST202") {
        return {
          ok: false,
          error:
            "El formulario de solicitud web está en mantenimiento en este momento. Escríbenos desde el Centro de ayuda y tramitamos tu baja.",
        };
      }
      return {
        ok: false,
        error:
          ultimoError?.hint?.trim() ||
          "No pudimos registrar tu solicitud en este momento. Intenta de nuevo o escríbenos desde el Centro de ayuda.",
      };
    }

    return {
      ok: true,
      folio: resultado.folio,
      slaFechaLimite: resultado.slaFechaLimite,
    };
  } catch (err) {
    console.error("[solicitarBajaWeb] Error inesperado:", err);
    return {
      ok: false,
      error: "No pudimos registrar tu solicitud. Revisa tu conexión e intenta de nuevo.",
    };
  }
}
