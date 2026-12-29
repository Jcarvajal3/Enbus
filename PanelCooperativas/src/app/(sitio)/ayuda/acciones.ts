"use server";

import { humanizeError, parseDetalleEB } from "@/lib/errores";
import { supabaseSitio } from "@/lib/sitio/consultas";
import { consumirLimitePorIp, minutosTexto, textoEntrada } from "@/lib/sitio/limites";
import { createClient } from "@/lib/supabase/server";

export const CATEGORIAS_SOPORTE = [
  "PAGO",
  "BOLETO",
  "ENCOMIENDA",
  "PAQUETE",
  "CUENTA",
  "OTRO",
] as const;

export type CategoriaSoporte = (typeof CATEGORIAS_SOPORTE)[number];

export type CampoSoporte = "categoria" | "nombre" | "contacto" | "mensaje";

export type ResultadoSoporteWeb =
  | { ok: true; folio: string }
  | { ok: false; error: string; campo?: CampoSoporte };

export interface EntradaSoporteWeb {
  categoria: unknown;
  referenciaCodigo?: unknown;
  nombre: unknown;
  contacto: unknown;
  mensaje: unknown;
  rutaOrigen?: unknown;
}

const SET_CATEGORIAS = new Set<string>(CATEGORIAS_SOPORTE);
const CAMPOS_VALIDOS = new Set<string>(["categoria", "nombre", "contacto", "mensaje"]);

// 5 tickets cada 10 minutos por IP.
const LIMITE_SOPORTE = { prefijo: "soporte-web", maximo: 5, ventanaSegundos: 10 * 60 } as const;

/**
 * Crea una solicitud de soporte web (`fn_crear_soporte_web`) y devuelve el folio `SOP-XXXXXX`.
 * Si el pasajero tiene sesión activa, `createClient()` vincula `auth.uid()` automáticamente.
 */
export async function enviarSoporteWeb(entrada: EntradaSoporteWeb): Promise<ResultadoSoporteWeb> {
  const categoriaRaw = textoEntrada(entrada?.categoria, 24).toUpperCase();
  if (!SET_CATEGORIAS.has(categoriaRaw)) {
    return { ok: false, campo: "categoria", error: "Elige una categoría válida para tu consulta." };
  }
  const categoria = categoriaRaw as CategoriaSoporte;

  const nombre = textoEntrada(entrada?.nombre, 100);
  if (nombre.length < 2) {
    return { ok: false, campo: "nombre", error: "Escribe tu nombre (al menos 2 caracteres)." };
  }

  const contacto = textoEntrada(entrada?.contacto, 160);
  if (contacto.length < 5) {
    return { ok: false, campo: "contacto", error: "Indícanos un WhatsApp o correo donde responderte." };
  }

  const mensaje = textoEntrada(entrada?.mensaje, 1200);
  if (mensaje.length < 10) {
    return { ok: false, campo: "mensaje", error: "Cuéntanos brevemente qué ocurrió (al menos 10 caracteres)." };
  }

  const referenciaCodigo = textoEntrada(entrada?.referenciaCodigo, 60) || null;
  const rutaOrigen = textoEntrada(entrada?.rutaOrigen, 200) || "/ayuda";

  try {
    const adminSupabase = supabaseSitio();
    if (!adminSupabase) {
      return {
        ok: false,
        error: "El buzón web está temporalmente en mantenimiento. Intenta de nuevo en unos minutos.",
      };
    }

    const limite = await consumirLimitePorIp(
      adminSupabase,
      LIMITE_SOPORTE.prefijo,
      LIMITE_SOPORTE.maximo,
      LIMITE_SOPORTE.ventanaSegundos
    );
    if (!limite.permitido) {
      return {
        ok: false,
        error: `Enviaste varias solicitudes seguidas. Espera ${minutosTexto(limite.reintentarEnSegundos)} y vuelve a intentarlo.`,
      };
    }

    let usuarioId: string | null = null;
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      try {
        const supabase = await createClient();
        const { data: authData } = await supabase.auth.getUser();
        usuarioId = authData.user?.id ?? null;
      } catch {
        // Visitante anónimo.
      }
    }

    const { data, error } = await adminSupabase.rpc("fn_crear_soporte_web", {
      p_categoria: categoria,
      p_nombre: nombre,
      p_contacto: contacto,
      p_mensaje: mensaje,
      p_referencia_codigo: referenciaCodigo,
      p_ruta_origen: rutaOrigen,
      p_usuario_id: usuarioId,
    });

    if (error) {
      if (error.code === "42883" || error.code === "PGRST202") {
        console.warn("[enviarSoporteWeb] fn_crear_soporte_web no disponible:", error.message);
        return {
          ok: false,
          error: "El buzón web está temporalmente en mantenimiento. Intenta de nuevo en unos minutos.",
        };
      }
      const detalle = parseDetalleEB(error);
      const campo =
        typeof detalle.campo === "string" && CAMPOS_VALIDOS.has(detalle.campo)
          ? (detalle.campo as CampoSoporte)
          : undefined;
      return { ok: false, campo, error: humanizeError(error, "enviar tu solicitud") };
    }

    const folio =
      data && typeof data === "object" && typeof (data as Record<string, unknown>).folio === "string"
        ? String((data as Record<string, unknown>).folio).trim()
        : "";

    if (!folio) {
      return { ok: false, error: "Recibimos tu solicitud pero no pudimos generar el folio. Intenta de nuevo." };
    }

    return { ok: true, folio };
  } catch (err) {
    console.error("[enviarSoporteWeb] Error inesperado:", err);
    return { ok: false, error: humanizeError(err, "enviar tu solicitud") };
  }
}
