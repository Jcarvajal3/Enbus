import { NextResponse } from "next/server";
import { supabaseSitio } from "@/lib/sitio/consultas";
import { consumirLimitePorIp } from "@/lib/sitio/limites";
import {
  esEventoConversion,
  recortarCampoEvento,
  sanitizarMetaEvento,
} from "@/lib/sitio/telemetria";

// 60 eventos por minuto por IP: suficiente para navegación normal, frena spam.
const LIMITE_EVENTOS = { prefijo: "eventos-sitio", maximo: 60, ventanaSegundos: 60 } as const;

export async function POST(request: Request) {
  let cuerpo: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: "Cuerpo inválido." }, { status: 400 });
    }
    cuerpo = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  if (!esEventoConversion(cuerpo.evento)) {
    return NextResponse.json({ ok: false, error: "Evento no permitido." }, { status: 400 });
  }

  const supabase = supabaseSitio();
  if (!supabase) {
    // Degradar limpiamente sin romper clientes cuando el entorno local no tiene service role.
    return NextResponse.json({ ok: true });
  }

  try {
    const limite = await consumirLimitePorIp(
      supabase,
      LIMITE_EVENTOS.prefijo,
      LIMITE_EVENTOS.maximo,
      LIMITE_EVENTOS.ventanaSegundos
    );
    if (!limite.permitido) {
      return NextResponse.json({ ok: true });
    }

    const fila = {
      evento: cuerpo.evento,
      ruta_path: recortarCampoEvento(cuerpo.rutaPath ?? cuerpo.ruta_path, 200),
      origen: recortarCampoEvento(cuerpo.origen, 80),
      destino: recortarCampoEvento(cuerpo.destino, 80),
      experimento: recortarCampoEvento(cuerpo.experimento, 80),
      variante: recortarCampoEvento(cuerpo.variante, 60),
      meta: sanitizarMetaEvento(cuerpo.meta),
    };

    const { error } = await supabase.from("eventos_conversion").insert(fila);
    if (error) {
      console.warn("No se pudo guardar evento de conversión:", error.message);
    }
  } catch (err) {
    console.warn("Error registrando evento de conversión:", err);
  }

  return NextResponse.json({ ok: true });
}
