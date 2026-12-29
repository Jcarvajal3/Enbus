"use client";

// ─── Pantalla final: confirmación ────────────────────────────────────────────
// Visual y corta: icono de estado y título, una línea de tiempo de tres pasos (qué pasó, qué falta)
// y un boleto por asiento (código, asiento, pasajero). Dos finales: pago reportado (la cooperativa
// lo verifica) o asientos apartados para pagar en taquilla (con cuenta regresiva). Sin QR: aparece en
// "Mis boletos" cuando la cooperativa confirma. Las acciones van en la `BarraFlujo` de la página.

import Link from "next/link";
import { CheckCircleIcon, ClockIcon, MapPinIcon } from "@phosphor-icons/react";
import { IconTile } from "@/components/icon-tile";
import type { DatosPasajero } from "@/components/boletos/venta/tipos";
import { EstadoPagoVivo } from "@/components/pasajero/pago/estado-pago-vivo";
import { formatCiudad } from "@/lib/ciudades";
import { formatDiaHoraVE } from "@/lib/fechas";
import { RUTAS_PASAJERO, urlBoleto } from "@/lib/pasajero/rutas";
import type { ViajePublico } from "@/lib/pasajero/viajes";
import { CuentaRegresiva } from "./cuenta-regresiva";
import type { ResultadoCompra } from "./tipos";

export function PasoListo({
  viaje,
  resultado,
  offsetMs,
  pasajeros,
  compraIdFallback,
  onSalir,
}: {
  viaje: ViajePublico;
  resultado: ResultadoCompra;
  offsetMs: number;
  /** Datos de quien viaja por asiento (solo si siguen en memoria: tras recargar no están). */
  pasajeros: Record<string, DatosPasajero>;
  /** Respaldo del `compra_id` cuando el resumen no trae detalle (pago repetido). */
  compraIdFallback?: string | null;
  /** Se salió de la pantalla final hacia otra página: limpia lo guardado. */
  onSalir: () => void;
}) {
  const { resumen, modo } = resultado;
  const taquilla = modo === "taquilla";
  const boletos = resumen ? [...resumen.boletos].sort((a, b) => Number(a.asiento) - Number(b.asiento)) : [];
  const origen = formatCiudad(viaje.origen);
  const destino = formatCiudad(viaje.destino);
  const lugar = viaje.terminalOrigen ?? origen;
  const cantidad = boletos.length;
  const referenciaId = resumen?.compraId || compraIdFallback || "";
  const hrefDetalle = boletos[0] ? urlBoleto(boletos[0].id) : RUTAS_PASAJERO.misBoletos;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-3 pt-2 text-center">
        <IconTile icon={taquilla ? ClockIcon : CheckCircleIcon} tone={taquilla ? "warning" : "success"} size="xl" />
        <p aria-hidden className="font-heading text-[26px] leading-tight font-semibold tracking-tight md:text-[32px]">
          {taquilla
            ? cantidad === 1
              ? "Asiento apartado"
              : "Asientos apartados"
            : resumen
              ? "¡Pago enviado!"
              : "Este pago ya estaba reportado"}
        </p>
        <p className="text-[15px] text-muted-foreground">
          <span className="font-semibold text-foreground">
            {origen} → {destino}
          </span>
          <span className="tabular-nums"> · {formatDiaHoraVE(viaje.salida)}</span>
        </p>
      </div>

      {taquilla && resumen?.reservaExpiraAt && (
        <div className="flex flex-col items-center gap-2">
          <CuentaRegresiva expiraAt={resumen.reservaExpiraAt} offsetMs={offsetMs} etiqueta="Vence en" />
          <p className="flex items-center gap-1.5 text-[14px] text-muted-foreground">
            <MapPinIcon aria-hidden weight="fill" className="size-4 shrink-0" />
            {viaje.cooperativa.nombre} · {lugar}
          </p>
        </div>
      )}

      <EstadoPagoVivo
        tipo="boleto"
        referenciaId={referenciaId}
        codigoReferencia={boletos[0]?.codigoBoleto}
        hrefDetalle={hrefDetalle}
        modo={taquilla ? "taquilla" : "pago"}
        onSalir={onSalir}
      />

      {boletos.length > 0 && (
        <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2" aria-label="Tus boletos">
          {boletos.map((b) => {
            const p = pasajeros[b.asiento];
            return (
              <li key={b.id}>
                <Link
                  href={urlBoleto(b.id)}
                  onClick={onSalir}
                  className="group flex items-stretch overflow-hidden rounded-xl bg-card shadow-card outline-none transition-shadow hover:shadow-raised focus-visible:ring-[3px] focus-visible:ring-accent-strong/40"
                >
                  <span className="flex w-20 shrink-0 flex-col items-center justify-center gap-0.5 border-r-2 border-dashed border-border bg-accent-light text-accent-strong">
                    <span className="text-[12px] font-semibold">Asiento</span>
                    <span className="text-[28px] leading-none font-bold tabular-nums">{b.asiento}</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 p-4">
                    <span className="truncate text-[16px] font-semibold text-foreground">
                      {origen} → {destino}
                    </span>
                    <span className="text-[13px] text-muted-foreground tabular-nums">{formatDiaHoraVE(viaje.salida)}</span>
                    {p?.nombre && <span className="truncate text-[13px] text-muted-foreground">{p.nombre}</span>}
                    <span className="mt-1 font-mono text-[15px] font-semibold tracking-wider text-foreground">
                      {b.codigoBoleto}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
