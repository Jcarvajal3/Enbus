"use client";

// ─── Paso 3: Confirmación de pago reportado ──────────────────────────────────

import Link from "next/link";
import {
  CalendarBlankIcon,
  CheckCircleIcon,
  CheckIcon,
  QrCodeIcon,
  ShieldCheckIcon,
  UsersIcon,
  type Icon,
} from "@phosphor-icons/react";
import { IconTile } from "@/components/icon-tile";
import { StatusBadge } from "@/components/status-badge";
import { hora12 } from "@/components/campos";
import { formatBs, formatUsd } from "@/lib/dinero";
import { formatFechaCalendario } from "@/lib/fechas";
import type { SalidaPublicaParaCompra } from "@/lib/pasajero/paquetes";
import { RUTAS_PASAJERO, urlReservaPaquete } from "@/lib/pasajero/rutas";
import { cn } from "@/lib/utils";
import type { ResultadoCheckoutPaquete, ResumenReservaPaquete } from "./tipos";

interface Hito {
  icono: Icon;
  texto: string;
  hecho: boolean;
}

function LineaTiempo({ hitos }: { hitos: Hito[] }) {
  return (
    <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0" aria-label="Qué sigue">
      {hitos.map((h, i) => {
        const Icono = h.hecho ? CheckIcon : h.icono;
        return (
          <li key={h.texto} className="relative flex flex-col items-center gap-2 text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-5 right-1/2 h-0.5 w-[calc(100%+0.5rem)]",
                  hitos[i - 1].hecho && h.hecho ? "bg-success-text" : "bg-surface-dark"
                )}
              />
            )}
            <span
              className={cn(
                "relative z-10 inline-flex size-10 items-center justify-center rounded-full [&_svg]:size-5",
                h.hecho ? "bg-success-text text-background" : "bg-surface-dark text-muted-foreground"
              )}
            >
              <Icono aria-hidden weight="bold" />
            </span>
            <span className={cn("text-[13px] leading-tight font-semibold", h.hecho ? "text-foreground" : "text-muted-foreground")}>
              {h.texto}
              <span className="sr-only">{h.hecho ? " (hecho)" : " (pendiente)"}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

const HITOS: Hito[] = [
  { icono: CheckIcon, texto: "Pago enviado", hecho: true },
  { icono: ShieldCheckIcon, texto: "Lo verifican", hecho: false },
  { icono: QrCodeIcon, texto: "Voucher con QR", hecho: false },
];

export function PasoListoPaquete({
  info,
  reserva,
  checkout,
}: {
  info: SalidaPublicaParaCompra;
  reserva: ResumenReservaPaquete;
  checkout: ResultadoCheckoutPaquete;
}) {
  const codigo = checkout.codigoReserva || reserva.codigoReserva;
  const reservaId = checkout.reservaId || reserva.reservaId;
  const fechaInicio = formatFechaCalendario(reserva.fechaInicio || info.salida.fecha_inicio);
  const fechaFin =
    reserva.fechaFin && reserva.fechaFin !== reserva.fechaInicio
      ? ` – ${formatFechaCalendario(reserva.fechaFin)}`
      : "";
  const horaTexto = reserva.horaSalida ? ` · ${hora12(reserva.horaSalida)}` : "";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-3 pt-2 text-center">
        <IconTile icon={CheckCircleIcon} tone="success" size="xl" />
        <p aria-hidden className="font-heading text-[26px] leading-tight font-semibold tracking-tight md:text-[32px]">
          {checkout.repetido ? "Este pago ya estaba reportado" : "¡Pago enviado!"}
        </p>
        <StatusBadge status="PAGO_EN_VERIFICACION" dominio="reserva_paquete" audiencia="pasajero" />
        <p className="max-w-md text-[15px] text-muted-foreground">
          {info.agencia.nombre} revisará tu comprobante. Apenas lo confirme, tu voucher con código QR aparecerá en{" "}
          <strong className="text-foreground">Mis paquetes</strong>.
        </p>
      </div>

      <div className="rounded-xl bg-card p-5 shadow-card">
        <LineaTiempo hitos={HITOS} />
      </div>

      {/* Tarjeta resumen de la reserva */}
      <section aria-label="Resumen de tu reserva" className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <span className="text-[13px] font-medium text-muted-foreground">Código de reserva</span>
          <strong className="font-mono text-[18px] font-bold tracking-wider text-foreground">{codigo}</strong>
        </div>

        <div className="flex flex-col gap-2">
          <p className="text-[13px] text-muted-foreground">{info.agencia.nombre}</p>
          <h2 className="text-[17px] font-semibold text-foreground">{info.paquete.titulo}</h2>
          <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
            <CalendarBlankIcon aria-hidden className="size-4 shrink-0 text-foreground" />
            <span>
              {fechaInicio}
              {fechaFin}
              {horaTexto}
            </span>
          </p>
          <p className="flex items-center gap-2 text-[14px] text-muted-foreground">
            <UsersIcon aria-hidden className="size-4 shrink-0 text-foreground" />
            <span>
              {reserva.cantidadPersonas} {reserva.cantidadPersonas === 1 ? "persona" : "personas"}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-3">
          <span className="text-[14px] text-muted-foreground">Total reportado</span>
          <div className="text-right tabular-nums">
            <p className="text-[18px] font-bold text-foreground">
              {checkout.moneda === "USD" ? formatUsd(checkout.totalUsd) : formatBs(checkout.totalBs)}
            </p>
            <p className="text-[13px] text-muted-foreground">
              {checkout.moneda === "USD" ? `≈ ${formatBs(checkout.totalBs)}` : `≈ ${formatUsd(checkout.totalUsd)}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link href={urlReservaPaquete(reservaId)} className="s-boton s-boton--sol s-boton--lg">
            Ver mi reserva
          </Link>
          <Link href={RUTAS_PASAJERO.paquetes} className="s-boton s-boton--claro s-boton--lg">
            Explorar más paquetes
          </Link>
        </div>
      </section>
    </div>
  );
}
