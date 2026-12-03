"use client";

// ─── Sección "Pago" de la hoja del boleto ────────────────────────────────────
// Para un boleto con pago aprobado: cómo se pagó (método, referencia, fecha, montos,
// tasa) y el comprobante. Carga el pago al abrir, con reintento si falla.

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowSquareOut } from "@phosphor-icons/react";
import { Monto } from "@/components/monto";
import { ErrorState } from "@/components/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { cuentaDestino, nombreMetodo, ROL_PAGADOR } from "@/components/pagos/formato-pago";
import { humanizeError } from "@/lib/errores";
import { formatFechaCalendario, formatFechaHoraCortaVE } from "@/lib/fechas";
import { fechaDMA } from "@/lib/exportar/conciliacion-pagos";
import type { PagoPorVerificar } from "@/lib/types/pagos";
import { obtenerPago } from "@/app/cooperativas/(panel)/pagos/actions";

function Fila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] text-muted-foreground">{etiqueta}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

function fechaDelPago(p: PagoPorVerificar): string {
  const f = p.fecha_transaccion;
  if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) return fechaDMA(f);
  return formatFechaHoraCortaVE(p.creado_at);
}

export function PagoDelBoleto({ pagoId }: { pagoId: string }) {
  const [pago, setPago] = useState<PagoPorVerificar | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const peticionRef = useRef(0);

  const cargar = useCallback(async () => {
    const n = ++peticionRef.current;
    setCargando(true);
    setError(null);
    try {
      const res = await obtenerPago(pagoId);
      if (n !== peticionRef.current) return;
      if (res.success) setPago(res.data);
      else setError(res.error);
    } catch (err) {
      if (n !== peticionRef.current) return;
      setError(humanizeError(err, "cargar el pago"));
    } finally {
      if (n === peticionRef.current) setCargando(false);
    }
  }, [pagoId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
  }, [cargar]);

  const nBoletos = pago?.boleto_ids?.length ?? 0;
  const tasa = pago?.tasa_bcv && pago.tasa_bcv_fecha ? { tasa: Number(pago.tasa_bcv), fecha: pago.tasa_bcv_fecha } : null;

  return (
    <section className="flex flex-col gap-3" aria-label="Pago">
      <h3 className="font-heading text-[17px] font-semibold">Pago</h3>
      {cargando && !pago ? (
        <div className="flex flex-col gap-3 rounded-md bg-surface p-5" aria-busy="true">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-5 w-40" />
        </div>
      ) : error || !pago ? (
        <ErrorState compacto titulo="No pudimos cargar el pago" descripcion={error ?? undefined} onReintentar={cargar} />
      ) : (
        <div className="flex flex-col gap-3">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 rounded-md bg-surface p-5 text-[15px]">
            <div className="col-span-2 flex flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">Método de pago</dt>
              <dd className="font-medium">
                {nombreMetodo(pago.metodo_tipo)}
                {pago.metodo_tipo !== "ZELLE" && pago.banco_emisor ? ` · desde ${pago.banco_emisor}` : ""}
                <span className="block text-[13px] font-normal text-muted-foreground">{cuentaDestino(pago)}</span>
              </dd>
            </div>
            <Fila etiqueta="Referencia">
              <span className="font-mono text-[14px]">{pago.numero_referencia || "—"}</span>
            </Fila>
            <Fila etiqueta="Fecha del pago">
              <span className="tabular-nums">{fechaDelPago(pago)}</span>
            </Fila>
            <div className="col-span-2 flex flex-col gap-0.5">
              <dt className="text-[13px] text-muted-foreground">Monto</dt>
              <dd>
                <Monto usd={pago.monto_usd} bs={pago.monto_bs} tasa={tasa} moneda={pago.moneda} size="sm" />
              </dd>
            </div>
            {pago.tasa_bcv != null && (
              <Fila etiqueta="Tasa BCV">
                <span className="tabular-nums">
                  Bs {Number(pago.tasa_bcv).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                </span>
                {pago.tasa_bcv_fecha && (
                  <span className="block text-[13px] font-normal text-muted-foreground">
                    del {formatFechaCalendario(pago.tasa_bcv_fecha)}
                  </span>
                )}
              </Fila>
            )}
            {pago.cliente_nombre && (
              <Fila etiqueta="Pagado por">
                {pago.cliente_nombre}
                {ROL_PAGADOR[pago.pagador_rol] && (
                  <span className="block text-[13px] font-normal text-muted-foreground">{ROL_PAGADOR[pago.pagador_rol]}</span>
                )}
              </Fila>
            )}
          </dl>
          {nBoletos > 1 && (
            <p className="text-[13px] text-muted-foreground">
              Este pago cubre {nBoletos} boletos{pago.codigos_boletos ? `: ${pago.codigos_boletos}` : ""}.
            </p>
          )}
          {pago.comprobante_url && (
            <a
              href={pago.comprobante_url}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "lg" }) + " max-md:w-full"}
            >
              <ArrowSquareOut aria-hidden />
              Ver comprobante
            </a>
          )}
        </div>
      )}
    </section>
  );
}
