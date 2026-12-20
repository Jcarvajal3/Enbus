"use client";

import { useEffect } from "react";
import { CheckCircle, WhatsappLogo } from "@phosphor-icons/react";
import { BarraFlujo, FlujoPagina } from "@/components/flujo";
import { IconTile } from "@/components/icon-tile";
import {
  formatHoraSalida,
  formatRangoFechasSalida,
} from "@/components/paquetes/helpers";
import { Button } from "@/components/ui/button";
import { fechaTasaCorta, formatBs, formatUsd } from "@/lib/dinero";
import { cn } from "@/lib/utils";
import { formatCedula } from "@/lib/ve";
import {
  construirResumenReserva,
  enlaceWhatsApp,
  telefonoLegible,
  textoPersonas,
  type VentaPaqueteResultado,
} from "./tipos";

export function ReservaConfirmada({
  venta,
  destino,
  puntoEncuentro,
  notas,
  onVerReservas,
  onVenderOtro,
}: {
  venta: VentaPaqueteResultado;
  destino?: string | null;
  puntoEncuentro?: string | null;
  notas?: string | null;
  onVerReservas: () => void;
  onVenderOtro: () => void;
}) {
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, []);

  const { cobro } = venta;
  const enUsd = cobro.moneda === "USD";
  const fmt = (n: number) => (enUsd ? formatUsd(n) : formatBs(n));

  const rangoFechas = formatRangoFechasSalida(venta.fecha_inicio, venta.fecha_fin);
  const horaSalida = formatHoraSalida(venta.hora_salida);
  const resumen = construirResumenReserva({
    codigo: venta.codigo_reserva,
    paqueteTitulo: venta.paquete_titulo,
    destino,
    fechaInicio: venta.fecha_inicio,
    fechaFin: venta.fecha_fin,
    horaSalida: venta.hora_salida,
    puntoEncuentro,
    cantidadPersonas: venta.cantidad_personas,
    titularNombre: venta.titular_nombre,
    titularCedula: venta.titular_cedula,
    totalUsd: venta.total_usd,
    totalBs: venta.total_bs,
    estadoEtiqueta: "Pagada",
  });
  const hrefWhatsApp = enlaceWhatsApp(venta.titular_telefono, resumen);

  return (
    <FlujoPagina
      titulo="Reserva confirmada"
      descripcion={`${venta.paquete_titulo} · ${rangoFechas}`}
      barra={
        <BarraFlujo
          principal={{
            etiqueta: "Ver reservas",
            onClick: onVerReservas,
          }}
          secundaria={{
            etiqueta: (
              <>
                <WhatsappLogo aria-hidden />
                Enviar por WhatsApp
              </>
            ),
            onClick: () => {
              window.open(hrefWhatsApp, "_blank", "noopener,noreferrer");
            },
          }}
        />
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-2 text-center">
          <IconTile icon={CheckCircle} tone="success" size="lg" />
          <p className="font-mono text-[28px] leading-tight font-semibold tracking-tight text-foreground">
            {venta.codigo_reserva}
          </p>
          <p className="text-[15px] text-muted-foreground" role="status">
            Pago registrado y cupos descontados.
          </p>
        </div>

        {/* Resumen de cobro */}
        <div className="grid gap-3 rounded-md bg-surface p-5 md:grid-cols-3" aria-live="polite">
          <div>
            <p className="text-[13px] text-muted-foreground">Cobrado</p>
            <p className="font-semibold text-foreground tabular-nums">{fmt(cobro.esperado)}</p>
            {!enUsd && (
              <p className="text-[13px] text-muted-foreground tabular-nums">
                ≈ {formatUsd(cobro.total_usd)}
                {cobro.tasa_fecha ? ` · BCV ${fechaTasaCorta(cobro.tasa_fecha)}` : ""}
              </p>
            )}
          </div>
          <div>
            <p className="text-[13px] text-muted-foreground">Recibido</p>
            <p className="font-semibold text-foreground tabular-nums">{fmt(cobro.recibido)}</p>
          </div>
          <div>
            <p className="text-[13px] text-muted-foreground">Vuelto</p>
            <p
              className={cn(
                "font-semibold text-foreground tabular-nums",
                cobro.vuelto > 0 && "text-[28px] leading-tight tracking-tight"
              )}
            >
              {fmt(cobro.vuelto)}
            </p>
          </div>
        </div>

        {venta.repetido && (
          <p className="text-[13px] text-muted-foreground" role="status">
            Esta venta ya estaba registrada: no se cobró dos veces.
          </p>
        )}

        {/* Detalle de la reserva */}
        <section className="flex flex-col gap-3 rounded-md bg-surface p-5">
          <h2 className="text-[15px] font-semibold text-foreground">Detalle de la reserva</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[15px]">
            <dt className="text-muted-foreground">Paquete</dt>
            <dd className="font-medium text-foreground">{venta.paquete_titulo}</dd>
            {destino && (
              <>
                <dt className="text-muted-foreground">Destino</dt>
                <dd className="text-foreground">{destino}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Salida</dt>
            <dd className="text-foreground tabular-nums">
              {rangoFechas}
              {horaSalida ? ` · ${horaSalida}` : ""}
            </dd>
            {puntoEncuentro && (
              <>
                <dt className="text-muted-foreground">Punto de encuentro</dt>
                <dd className="text-foreground">{puntoEncuentro}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Cupos</dt>
            <dd className="text-foreground tabular-nums">
              {textoPersonas(venta.cantidad_personas)}
            </dd>
            <dt className="text-muted-foreground">Titular</dt>
            <dd className="font-medium text-foreground">{venta.titular_nombre}</dd>
            <dt className="text-muted-foreground">Cédula</dt>
            <dd className="text-foreground tabular-nums">
              {formatCedula(venta.titular_cedula)}
            </dd>
            {venta.titular_telefono && (
              <>
                <dt className="text-muted-foreground">Teléfono</dt>
                <dd className="text-foreground tabular-nums">
                  {telefonoLegible(venta.titular_telefono)}
                </dd>
              </>
            )}
            <dt className="text-muted-foreground">Total</dt>
            <dd className="font-semibold text-foreground tabular-nums">
              {formatUsd(venta.total_usd)}
              {venta.total_bs !== null ? ` (${formatBs(venta.total_bs)})` : ""}
            </dd>
            {notas?.trim() && (
              <>
                <dt className="text-muted-foreground">Notas</dt>
                <dd className="whitespace-pre-line text-foreground">{notas.trim()}</dd>
              </>
            )}
          </dl>
        </section>

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="self-start max-md:w-full"
          onClick={onVenderOtro}
        >
          Vender otro paquete
        </Button>
      </div>
    </FlujoPagina>
  );
}
