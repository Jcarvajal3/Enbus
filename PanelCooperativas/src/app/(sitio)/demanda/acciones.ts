"use server";

// Acción pública de captura de demanda / lista de espera (`public.solicitudes_demanda`).
// Acepta visitantes anónimos y usuarios autenticados (si hay sesión, `fn_registrar_demanda`
// vincula automáticamente `auth.uid()`). Protegida por límite de frecuencia por IP.

import { supabaseSitio } from "@/lib/sitio/consultas";
import { consumirLimitePorIp, minutosTexto, textoEntrada } from "@/lib/sitio/limites";
import { registrarEventoServidor } from "@/lib/sitio/telemetria-servidor";
import { createClient } from "@/lib/supabase/server";
import { normalizarCiudad, telefonoParaGuardar } from "@/lib/ve.generated";

export const VERTICALES_DEMANDA = [
  "pasaje",
  "encomienda",
  "posada",
  "traslado",
  "paquete",
] as const;

export type VerticalDemanda = (typeof VERTICALES_DEMANDA)[number];

export interface EntradaDemanda {
  vertical: VerticalDemanda;
  origen?: string | null;
  destino?: string | null;
  fechaDeseada?: string | null;
  referenciaItem?: string | null;
  nombre?: string | null;
  contactoWhatsapp?: string | null;
  contactoEmail?: string | null;
  nota?: string | null;
  rutaPath?: string | null;
}

export type ResultadoDemanda =
  | { ok: true }
  | { ok: false; error: string };

const SET_VERTICALES = new Set<string>(VERTICALES_DEMANDA);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

// 10 solicitudes cada 10 minutos por IP.
const LIMITE_DEMANDA = { prefijo: "demanda-sitio", maximo: 10, ventanaSegundos: 10 * 60 } as const;

export async function registrarDemanda(entrada: EntradaDemanda): Promise<ResultadoDemanda> {
  const raw = (entrada ?? {}) as Partial<Record<keyof EntradaDemanda, unknown>>;

  const verticalRaw = textoEntrada(raw.vertical, 24).toLowerCase();
  if (!SET_VERTICALES.has(verticalRaw)) {
    return { ok: false, error: "No reconocimos el tipo de solicitud. Actualiza la página e intenta de nuevo." };
  }
  const vertical = verticalRaw as VerticalDemanda;

  const whatsappCrudo = textoEntrada(raw.contactoWhatsapp, 30);
  const emailCrudo = textoEntrada(raw.contactoEmail, 160).toLowerCase();

  let whatsapp: string | null = null;
  if (whatsappCrudo) {
    whatsapp = telefonoParaGuardar(whatsappCrudo);
    if (!whatsapp) {
      return {
        ok: false,
        error: "Escribe un número de WhatsApp válido de Venezuela, por ejemplo 0414-123.45.67.",
      };
    }
  }

  let email: string | null = null;
  if (emailCrudo) {
    if (!EMAIL_RE.test(emailCrudo)) {
      return { ok: false, error: "Escribe un correo electrónico válido." };
    }
    email = emailCrudo;
  }

  if (!whatsapp && !email) {
    return { ok: false, error: "Déjanos tu WhatsApp o tu correo para poder avisarte." };
  }

  const origenTexto = textoEntrada(raw.origen, 80);
  const destinoTexto = textoEntrada(raw.destino, 80);
  const origenNorm = origenTexto ? normalizarCiudad(origenTexto) || origenTexto : null;
  const destinoNorm = destinoTexto ? normalizarCiudad(destinoTexto) || destinoTexto : null;

  const fechaCruda = textoEntrada(raw.fechaDeseada, 20);
  const fechaDeseada = fechaCruda && FECHA_ISO_RE.test(fechaCruda) ? fechaCruda : null;

  const referenciaItem = textoEntrada(raw.referenciaItem, 120) || null;
  const nombre = textoEntrada(raw.nombre, 100) || null;
  const nota = textoEntrada(raw.nota, 300) || null;
  const rutaPath = textoEntrada(raw.rutaPath, 200) || null;

  const admin = supabaseSitio();
  if (admin) {
    const limite = await consumirLimitePorIp(
      admin,
      LIMITE_DEMANDA.prefijo,
      LIMITE_DEMANDA.maximo,
      LIMITE_DEMANDA.ventanaSegundos
    );
    if (!limite.permitido) {
      return {
        ok: false,
        error: `Recibimos varias solicitudes seguidas desde tu conexión. Intenta de nuevo en ${minutosTexto(limite.reintentarEnSegundos)}.`,
      };
    }
  }

  const paramsRpc = {
    p_vertical: vertical,
    p_origen: origenNorm,
    p_destino: destinoNorm,
    p_fecha_deseada: fechaDeseada,
    p_referencia_item: referenciaItem,
    p_nombre: nombre,
    p_contacto_whatsapp: whatsapp,
    p_contacto_email: email,
    p_nota: nota,
  };

  if (!admin) {
    return {
      ok: false,
      error: "El servicio de avisos no está disponible en este momento. Intenta más tarde.",
    };
  }

  let usuarioId: string | null = null;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      usuarioId = data.user?.id ?? null;
    } catch {
      // Visitante anónimo.
    }
  }

  try {
    const { error } = await admin.rpc("fn_registrar_demanda", {
      ...paramsRpc,
      p_usuario_id: usuarioId,
    });
    if (error) {
      console.error("fn_registrar_demanda falló:", error.message);
      return {
        ok: false,
        error: error.hint?.trim() || "No pudimos guardar tu aviso. Revisa los datos e intenta de nuevo.",
      };
    }

    void registrarEventoServidor({
      evento: "waitlist_enviada",
      rutaPath,
      origen: origenNorm,
      destino: destinoNorm,
      meta: {
        vertical,
        ...(referenciaItem ? { referencia_item: referenciaItem } : {}),
      },
    });

    return { ok: true };
  } catch (err) {
    console.error("Error inesperado en registrarDemanda:", err);
    return {
      ok: false,
      error: "No pudimos registrar tu solicitud. Revisa tu conexión e intenta de nuevo.",
    };
  }
}
