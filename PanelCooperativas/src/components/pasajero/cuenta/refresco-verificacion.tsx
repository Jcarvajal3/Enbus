"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowsClockwise, Headset } from "@phosphor-icons/react";
import { soporteContextualHref } from "@/lib/sitio/urls";
import { createClient } from "@/lib/supabase/client";

const INTERVALO_POLLING_MS = 15_000;
const ESPERA_EVENTO_MS = 450;

export interface PropsRefrescoVerificacionVivo {
  usuarioId: string;
  codigo: string;
  tipo: "boleto" | "paquete";
}

/**
 * Mantiene actualizada la pantalla mientras el pago está en verificación:
 * escucha el canal privado de Broadcast `usuario:${usuarioId}` (`cambio`) y
 * añade un respaldo por polling cada 15 s (pausado cuando la pestaña está oculta).
 */
export function RefrescoVerificacionVivo({ usuarioId, codigo, tipo }: PropsRefrescoVerificacionVivo) {
  const router = useRouter();
  const refrescarRef = useRef(() => router.refresh());

  useEffect(() => {
    refrescarRef.current = () => router.refresh();
  }, [router]);

  useEffect(() => {
    if (!usuarioId) return;

    const supabase = createClient();
    let activo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let canal: ReturnType<typeof supabase.channel> | null = null;

    const programarRefresco = () => {
      if (!activo) return;
      clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        if (activo) refrescarRef.current();
      }, ESPERA_EVENTO_MS);
    };

    const conectar = async () => {
      try {
        await supabase.realtime.setAuth();
      } catch {
        // Si falla el token de Realtime, el polling de 15 s mantiene el respaldo activo.
      }
      if (!activo) return;

      canal = supabase
        .channel(`usuario:${usuarioId}`, { config: { private: true } })
        .on("broadcast", { event: "cambio" }, () => {
          programarRefresco();
        })
        .subscribe();
    };

    void conectar();

    const intervalo = setInterval(() => {
      if (activo && document.visibilityState === "visible") {
        refrescarRef.current();
      }
    }, INTERVALO_POLLING_MS);

    const alVolverVisible = () => {
      if (activo && document.visibilityState === "visible") {
        refrescarRef.current();
      }
    };
    document.addEventListener("visibilitychange", alVolverVisible);

    return () => {
      activo = false;
      clearTimeout(temporizador);
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolverVisible);
      if (canal) {
        void supabase.removeChannel(canal);
      }
    };
  }, [usuarioId]);

  const mensajeSoporte =
    tipo === "paquete"
      ? `Hola, mi pago de la reserva de paquete ${codigo} sigue en verificación y necesito ayuda.`
      : `Hola, mi pago del boleto ${codigo} sigue en verificación y necesito ayuda.`;
  const soporte = soporteContextualHref({
    contexto: "pago",
    codigo,
    mensaje: mensajeSoporte,
  });

  const texto =
    tipo === "paquete"
      ? "Verificando tu pago en tiempo real… Esta pantalla se actualizará sola apenas la agencia confirme."
      : "Verificando tu pago en tiempo real… Esta pantalla se actualizará sola apenas la cooperativa confirme.";

  const claseEnlace =
    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--s-line-2)] bg-[var(--s-paper)] px-3.5 text-[13px] font-semibold text-[var(--s-ink)] no-underline transition-colors hover:bg-[var(--s-canvas)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--s-cielo-deep)]";

  return (
    <div
      role="status"
      aria-live="polite"
      data-no-imprimir
      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--r-md)] border border-[var(--s-cielo)] bg-[var(--s-cielo-soft)] px-4 py-3 text-[14px] text-[var(--s-ink)]"
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <span
          aria-hidden
          className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center text-[var(--s-cielo-deep)]"
        >
          <ArrowsClockwise className="size-4 motion-safe:animate-spin" weight="bold" />
        </span>
        <p className="m-0 leading-snug font-medium text-[var(--s-ink)]">{texto}</p>
      </div>

      {soporte.externo ? (
        <a href={soporte.href} target="_blank" rel="noopener noreferrer" className={claseEnlace}>
          <Headset aria-hidden className="size-4 text-[var(--s-cielo-deep)]" weight="regular" />
          ¿Necesitas ayuda?
        </a>
      ) : (
        <Link href={soporte.href} className={claseEnlace}>
          <Headset aria-hidden className="size-4 text-[var(--s-cielo-deep)]" weight="regular" />
          ¿Necesitas ayuda?
        </Link>
      )}
    </div>
  );
}
