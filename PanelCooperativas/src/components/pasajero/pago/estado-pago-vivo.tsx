"use client";

// ─── Seguimiento en vivo de verificación de pago ─────────────────────────────
// Reemplaza la línea de tiempo estática al terminar una compra digital (boletos o paquetes):
// escucha el canal privado `usuario:${userId}` (Realtime Broadcast) y respalda con sondeo
// cada 12 s (pausado si la pestaña está oculta) hasta que la cooperativa aprueba o rechaza.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ClockIcon,
  HeadsetIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  StorefrontIcon,
  WarningCircleIcon,
  WhatsappLogoIcon,
  type Icon,
} from "@phosphor-icons/react";
import { consultarEstadoCompraBoleto } from "@/app/(sitio)/comprar/boleto/acciones";
import { consultarEstadoReservaPaquete } from "@/app/(sitio)/comprar/paquete/acciones";
import { buttonVariants } from "@/components/ui/button";
import { urlBoleto } from "@/lib/pasajero/rutas";
import { soporteContextualHref } from "@/lib/sitio/urls";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const INTERVALO_SONDEO_MS = 12_000;
const INTERVALO_MINUTOS_MS = 30_000;

type EstadoVivo = "PENDIENTE" | "APROBADO" | "RECHAZADO";
type EstadoHito = "hecho" | "activo" | "error" | "pendiente";

interface Hito {
  icono: Icon;
  texto: string;
  estado: EstadoHito;
}

export interface EstadoPagoVivoProps {
  tipo: "boleto" | "paquete";
  referenciaId: string;
  codigoReferencia?: string;
  hrefDetalle: string;
  modo: "pago" | "taquilla";
  onSalir?: () => void;
}

function LineaTiempoVivo({ hitos }: { hitos: Hito[] }) {
  return (
    <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0" aria-label="Estado de tu compra">
      {hitos.map((h, i) => {
        const Icono = h.estado === "hecho" ? CheckIcon : h.estado === "error" ? WarningCircleIcon : h.icono;
        const lineaHecha = i > 0 && hitos[i - 1].estado === "hecho" && h.estado === "hecho";
        const lineaActiva = i > 0 && hitos[i - 1].estado === "hecho" && h.estado === "activo";
        const etiquetaEstado =
          h.estado === "hecho"
            ? " (hecho)"
            : h.estado === "activo"
              ? " (en curso)"
              : h.estado === "error"
                ? " (requiere atención)"
                : " (pendiente)";

        return (
          <li key={h.texto} className="relative flex flex-col items-center gap-2 text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-5 right-1/2 h-0.5 w-[calc(100%+0.5rem)] transition-colors",
                  lineaHecha ? "bg-success-text" : lineaActiva ? "bg-accent-strong/50" : "bg-surface-dark"
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 inline-flex size-10 items-center justify-center rounded-full transition-colors [&_svg]:size-5",
                h.estado === "hecho" && "bg-success-text text-background",
                h.estado === "activo" &&
                  "bg-accent-light text-accent-strong ring-2 ring-accent-strong/35 motion-safe:animate-pulse",
                h.estado === "error" && "bg-destructive-light text-destructive-text ring-2 ring-destructive/30",
                h.estado === "pendiente" && "bg-surface-dark text-muted-foreground"
              )}
            >
              <Icono aria-hidden weight={h.estado === "error" ? "fill" : "bold"} />
            </span>
            <span
              className={cn(
                "text-[13px] leading-tight font-semibold",
                h.estado === "error"
                  ? "text-destructive-text"
                  : h.estado === "pendiente"
                    ? "text-muted-foreground"
                    : "text-foreground"
              )}
            >
              {h.texto}
              <span className="sr-only">{etiquetaEstado}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function EstadoPagoVivo({
  tipo,
  referenciaId,
  codigoReferencia,
  hrefDetalle,
  modo,
  onSalir,
}: EstadoPagoVivoProps) {
  const [estado, setEstado] = useState<EstadoVivo>("PENDIENTE");
  const [motivoRechazo, setMotivoRechazo] = useState<string | null>(null);
  const [boletoIdResuelto, setBoletoIdResuelto] = useState<string | null>(null);
  const [minutosTranscurridos, setMinutosTranscurridos] = useState(0);

  const enCursoRef = useRef(false);
  const activoPago = modo === "pago" && Boolean(referenciaId) && estado === "PENDIENTE";

  const verificar = useCallback(async () => {
    if (!referenciaId || enCursoRef.current) return;
    enCursoRef.current = true;
    try {
      if (tipo === "boleto") {
        const res = await consultarEstadoCompraBoleto(referenciaId);
        if (res.boletoId) setBoletoIdResuelto(res.boletoId);
        if (res.estado === "APROBADO") {
          setMotivoRechazo(null);
          setEstado("APROBADO");
        } else if (res.estado === "RECHAZADO") {
          setMotivoRechazo(res.motivoRechazo ?? null);
          setEstado("RECHAZADO");
        }
      } else {
        const res = await consultarEstadoReservaPaquete(referenciaId);
        if (res.estado === "APROBADO") {
          setMotivoRechazo(null);
          setEstado("APROBADO");
        } else if (res.estado === "RECHAZADO") {
          setMotivoRechazo(res.motivoRechazo ?? null);
          setEstado("RECHAZADO");
        }
      }
    } catch {
      /* si falla un sondeo puntual, seguimos intentando en el próximo ciclo */
    } finally {
      enCursoRef.current = false;
    }
  }, [referenciaId, tipo]);

  // Contador de minutos en espera (solo mientras el pago está pendiente).
  useEffect(() => {
    if (!activoPago) return;
    const inicioMs = Date.now();
    const id = window.setInterval(() => {
      const mins = Math.floor((Date.now() - inicioMs) / 60_000);
      setMinutosTranscurridos(mins);
    }, INTERVALO_MINUTOS_MS);
    return () => window.clearInterval(id);
  }, [activoPago]);

  // Suscripción en vivo (Realtime Broadcast) + sondeo resiliente cada 12 s.
  useEffect(() => {
    if (!activoPago) return;

    let cancelado = false;
    const supabase = createClient();
    let canal: ReturnType<typeof supabase.channel> | null = null;

    const consultarSiVisible = () => {
      if (!cancelado && !document.hidden) void verificar();
    };

    const arranque = window.setTimeout(consultarSiVisible, 1_500);
    const sondeo = window.setInterval(consultarSiVisible, INTERVALO_SONDEO_MS);
    const alCambiarVisibilidad = () => {
      if (!document.hidden) consultarSiVisible();
    };
    document.addEventListener("visibilitychange", alCambiarVisibilidad);

    void (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        const userId = data?.user?.id;
        if (!userId || cancelado) return;
        canal = supabase
          .channel(`usuario:${userId}`, { config: { private: true } })
          .on("broadcast", { event: "cambio" }, () => {
            if (!cancelado) void verificar();
          })
          .subscribe();
      } catch {
        /* sin canal realtime, el sondeo cada 12 s mantiene el estado actualizado */
      }
    })();

    return () => {
      cancelado = true;
      window.clearTimeout(arranque);
      window.clearInterval(sondeo);
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      if (canal) void supabase.removeChannel(canal);
    };
  }, [activoPago, verificar]);

  const codigoLimpio = codigoReferencia?.trim();
  const soporte = soporteContextualHref({
    contexto: "pago",
    codigo: codigoLimpio,
    mensaje: codigoLimpio
      ? `Hola, reporté mi pago (${codigoLimpio}) y quiero consultar la verificación.`
      : "Hola, reporté mi pago y quiero consultar la verificación.",
  });
  const IconoSoporte = soporte.tipo === "whatsapp" ? WhatsappLogoIcon : HeadsetIcon;

  const hrefFinal = tipo === "boleto" && boletoIdResuelto ? urlBoleto(boletoIdResuelto) : hrefDetalle;
  const etiquetaPase = tipo === "boleto" ? "Boleto con QR" : "Voucher con QR";

  if (modo === "taquilla") {
    const hitosTaquilla: Hito[] = [
      { icono: ClockIcon, texto: "Apartado", estado: "hecho" },
      { icono: StorefrontIcon, texto: "Paga en taquilla", estado: "activo" },
      { icono: QrCodeIcon, texto: etiquetaPase, estado: "pendiente" },
    ];
    return (
      <div className="rounded-xl bg-card p-5 shadow-card">
        <LineaTiempoVivo hitos={hitosTaquilla} />
      </div>
    );
  }

  const hitosPago: Hito[] = [
    { icono: CheckIcon, texto: "Pago enviado", estado: "hecho" },
    {
      icono: ShieldCheckIcon,
      texto: "Cooperativa verificando",
      estado: estado === "APROBADO" ? "hecho" : estado === "RECHAZADO" ? "error" : "activo",
    },
    {
      icono: QrCodeIcon,
      texto: etiquetaPase,
      estado: estado === "APROBADO" ? "hecho" : "pendiente",
    },
  ];

  const esperaLarga = estado === "PENDIENTE" && minutosTranscurridos >= 5;
  const textoEspera =
    minutosTranscurridos < 1
      ? "Esperando confirmación · hace menos de 1 min"
      : `Esperando confirmación · hace ${minutosTranscurridos} min`;

  return (
    <section
      aria-label="Seguimiento de verificación del pago"
      className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card"
    >
      <LineaTiempoVivo hitos={hitosPago} />

      <div aria-live="polite" className="flex flex-col gap-3">
        {estado === "PENDIENTE" && (
          <div className="flex items-center justify-center gap-2 rounded-lg bg-surface px-3.5 py-2.5 text-center text-[13px] font-medium text-muted-foreground">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full bg-accent-strong motion-safe:animate-pulse"
            />
            <span className="tabular-nums">{textoEspera}</span>
          </div>
        )}

        {estado === "APROBADO" && (
          <div
            role="status"
            className="flex flex-col items-center gap-3 rounded-xl border border-success-text/20 bg-success-light p-4 text-center"
          >
            <div className="flex items-center gap-2 text-success-text">
              <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0" />
              <p className="text-[16px] font-semibold">¡Pago verificado! Tu pase QR ya está listo</p>
            </div>
            <Link
              href={hrefFinal}
              onClick={onSalir}
              className={buttonVariants({ size: "lg", className: "w-full sm:w-auto" })}
            >
              Ver y descargar mi pase QR
              <ArrowRightIcon aria-hidden weight="bold" />
            </Link>
          </div>
        )}

        {estado === "RECHAZADO" && (
          <div
            role="alert"
            className="flex flex-col items-start gap-3 rounded-xl border border-destructive/25 bg-destructive-light p-4"
          >
            <div className="flex items-start gap-2.5 text-destructive-text">
              <WarningCircleIcon aria-hidden weight="fill" className="mt-0.5 size-5 shrink-0" />
              <div className="flex flex-col gap-1">
                <p className="text-[15px] font-semibold">No pudimos verificar tu pago</p>
                <p className="text-[14px] leading-snug">
                  {motivoRechazo ||
                    "La cooperativa no pudo confirmar tu comprobante. Revisa los datos e inténtalo de nuevo."}
                </p>
              </div>
            </div>
            <Link
              href={hrefFinal}
              onClick={onSalir}
              className={buttonVariants({ variant: "destructive", size: "lg", className: "w-full sm:w-auto" })}
            >
              Reportar pago de nuevo
            </Link>
          </div>
        )}
      </div>

      {esperaLarga ? (
        <div className="flex flex-col items-start justify-between gap-2.5 rounded-lg border border-warning-text/25 bg-warning-light px-3.5 py-3 text-[13px] text-warning-deep sm:flex-row sm:items-center">
          <p className="leading-snug">
            ¿Lleva varios minutos en revisión? Puedes consultar el estado con soporte.
          </p>
          {soporte.externo ? (
            <a
              href={soporte.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-warning-deep underline underline-offset-4"
            >
              <IconoSoporte aria-hidden weight="bold" className="size-4 shrink-0" />
              Consultar con soporte
            </a>
          ) : (
            <Link
              href={soporte.href}
              className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-warning-deep underline underline-offset-4"
            >
              <IconoSoporte aria-hidden weight="bold" className="size-4 shrink-0" />
              Consultar con soporte
            </Link>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-border pt-3 text-[13px] text-muted-foreground">
          <span>¿Dudas con tu verificación?</span>
          {soporte.externo ? (
            <a
              href={soporte.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-4 hover:text-accent-strong"
            >
              <IconoSoporte aria-hidden weight="bold" className="size-4 shrink-0" />
              Hablar con soporte
            </a>
          ) : (
            <Link
              href={soporte.href}
              className="inline-flex items-center gap-1 font-semibold text-foreground underline underline-offset-4 hover:text-accent-strong"
            >
              <IconoSoporte aria-hidden weight="bold" className="size-4 shrink-0" />
              Ir a ayuda y soporte
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
