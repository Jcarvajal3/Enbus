"use client";

// ─── Botones y diálogos del detalle de una reserva de paquete ────────────────

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  DownloadSimple,
  FilePdf,
  Headset,
  Printer,
  ShareNetwork,
  XCircle,
} from "@phosphor-icons/react";
import { AvisoError } from "@/components/aviso-error";
import { PagoPasajero } from "@/components/pasajero/pago";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  cancelarReservaPaquetePasajero,
  reportarPagoReservaPaquete,
} from "@/app/(sitio)/cuenta/paquetes/acciones";
import { avisarError, avisarExito, avisarInfo } from "@/lib/avisos";
import { formatBs, formatUsd, usdABs } from "@/lib/dinero";
import type { MetodoPagoPasajero } from "@/lib/pasajero/pagos-comun";
import { soporteContextualHref } from "@/lib/sitio/urls";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import {
  compartirPaseWhatsApp,
  descargarPasePdf,
  descargarPasePng,
  type DatosPaseOffline,
} from "./exportar-pase";
import { useReportePago, type TasaPago } from "./usar-pago";
import estilos from "./detalle.module.css";

const MOTIVOS = ["Cambio de planes", "Problema de salud", "Error en la fecha", "Otro"] as const;
const FACTOR_REEMBOLSO = LIMITES_PAQUETE.PORCENTAJE_REEMBOLSO_PASAJERO / 100;

export interface PropsAccionesPaquete {
  reservaId: string;
  codigo: string;
  tituloPaquete: string;
  cantidadPersonas: number;
  pagada: boolean;
  puedePagar: boolean;
  puedeCancelar: boolean;
  notaCancelar: string | null;
  totalUsd: number;
  tasa: TasaPago | null;
  pago: { metodos: MetodoPagoPasajero[]; totalUsd: number } | null;
  paseOffline?: DatosPaseOffline | null;
  className?: string;
}

export function AccionesPaquete(props: PropsAccionesPaquete) {
  const { reservaId, codigo, pagada, puedePagar, puedeCancelar, notaCancelar, paseOffline, className } = props;
  const [pagando, setPagando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [exportando, setExportando] = useState<"png" | "pdf" | null>(null);

  const soporte = soporteContextualHref({
    contexto: "paquete",
    codigo,
    mensaje: `Hola, necesito ayuda con mi reserva de paquete ${codigo}.`,
  });

  const guardarPng = async () => {
    if (!paseOffline || exportando) return;
    setExportando("png");
    try {
      await descargarPasePng(paseOffline);
      avisarExito("Guardamos tu voucher con QR como imagen PNG.");
    } catch (err) {
      avisarError(err instanceof Error ? err.message : "No pudimos generar la imagen del voucher.");
    } finally {
      setExportando(null);
    }
  };

  const guardarPdf = async () => {
    if (!paseOffline || exportando) return;
    setExportando("pdf");
    try {
      await descargarPasePdf(paseOffline);
      avisarExito("Descargamos tu voucher en formato PDF.");
    } catch (err) {
      avisarError(err instanceof Error ? err.message : "No pudimos generar el PDF del voucher.");
    } finally {
      setExportando(null);
    }
  };

  const compartir = async () => {
    if (!paseOffline) return;
    try {
      await compartirPaseWhatsApp(paseOffline);
    } catch {
      avisarError("No pudimos abrir las opciones para compartir.");
    }
  };

  const claseAyuda =
    "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-[var(--s-muted)] no-underline transition-colors hover:bg-[var(--s-canvas-2)] hover:text-[var(--s-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--s-cielo-deep)]";

  return (
    <>
      <div className={className ?? estilos.acciones} data-no-imprimir>
        {puedePagar && props.pago && (
          <Button size="default" onClick={() => setPagando(true)}>
            <CreditCard aria-hidden weight="fill" />
            Reportar pago
          </Button>
        )}
        {pagada && paseOffline && (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={guardarPng}
              disabled={exportando !== null}
              aria-busy={exportando === "png" || undefined}
            >
              {exportando === "png" ? <Spinner size="sm" aria-hidden /> : <DownloadSimple aria-hidden />}
              Guardar voucher (PNG)
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={guardarPdf}
              disabled={exportando !== null}
              aria-busy={exportando === "pdf" || undefined}
            >
              {exportando === "pdf" ? <Spinner size="sm" aria-hidden /> : <FilePdf aria-hidden />}
              Descargar PDF
            </Button>
            <Button size="sm" variant="outline" onClick={compartir}>
              <ShareNetwork aria-hidden />
              Compartir
            </Button>
          </>
        )}
        {pagada && (
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer aria-hidden />
            Imprimir voucher
          </Button>
        )}
        {puedeCancelar && (
          <Button size="sm" variant="outline" onClick={() => setCancelando(true)}>
            <XCircle aria-hidden />
            Cancelar reserva
          </Button>
        )}
        {soporte.externo ? (
          <a href={soporte.href} target="_blank" rel="noopener noreferrer" className={claseAyuda}>
            <Headset aria-hidden className="size-4" />
            ¿Necesitas ayuda?
          </a>
        ) : (
          <Link href={soporte.href} className={claseAyuda}>
            <Headset aria-hidden className="size-4" />
            ¿Necesitas ayuda?
          </Link>
        )}
      </div>

      {notaCancelar && (
        <p data-no-imprimir style={{ fontSize: "var(--t-small)", color: "var(--s-muted)" }}>
          {notaCancelar}
        </p>
      )}

      {pagando && props.pago && (
        <DialogoPagoPaquete
          reservaId={reservaId}
          tituloPaquete={props.tituloPaquete}
          cantidadPersonas={props.cantidadPersonas}
          metodos={props.pago.metodos}
          totalUsd={props.pago.totalUsd}
          tasa={props.tasa}
          onCerrar={() => setPagando(false)}
        />
      )}

      {cancelando && (
        <DialogoCancelarPaquete
          reservaId={reservaId}
          pagada={pagada}
          totalUsd={props.totalUsd}
          tasa={props.tasa}
          onCerrar={() => setCancelando(false)}
        />
      )}
    </>
  );
}

// ─── Diálogo de reporte de pago ──────────────────────────────────────────────

function DialogoPagoPaquete({
  reservaId,
  tituloPaquete,
  cantidadPersonas,
  metodos,
  totalUsd,
  tasa: tasaInicial,
  onCerrar,
}: {
  reservaId: string;
  tituloPaquete: string;
  cantidadPersonas: number;
  metodos: MetodoPagoPasajero[];
  totalUsd: number;
  tasa: TasaPago | null;
  onCerrar(): void;
}) {
  const router = useRouter();
  const pago = useReportePago({
    tasaInicial,
    enviar: (entrada) => reportarPagoReservaPaquete({ ...entrada, reservaId }),
    onListo: (repetido) => {
      avisarExito(
        repetido
          ? "Ya habíamos registrado este pago. La agencia lo está verificando."
          : "Registramos tu pago. La agencia lo verificará y te avisaremos."
      );
      onCerrar();
      router.refresh();
    },
    onDesactualizado: (mensaje) => {
      avisarError(mensaje);
      onCerrar();
      router.refresh();
    },
  });

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !pago.enviando && onCerrar()}>
      <DialogContent tamano="flujo" movil="pantalla">
        <DialogHeader>
          <DialogTitle>Reportar pago de tu reserva</DialogTitle>
          <DialogDescription>
            {tituloPaquete} · {cantidadPersonas} {cantidadPersonas === 1 ? "persona" : "personas"}. Paga en una de las
            cuentas digitales de la agencia y reporta el comprobante aquí.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 overflow-y-auto">
          <PagoPasajero
            metodos={metodos}
            totalUsd={totalUsd}
            tasa={pago.tasa}
            totalBs={pago.totalBs}
            permitirTaquilla={false}
            enviando={pago.enviando}
            error={pago.error}
            onEnviar={pago.enviarDatos}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Diálogo de cancelación ──────────────────────────────────────────────────

function DialogoCancelarPaquete({
  reservaId,
  pagada,
  totalUsd,
  tasa,
  onCerrar,
}: {
  reservaId: string;
  pagada: boolean;
  totalUsd: number;
  tasa: TasaPago | null;
  onCerrar(): void;
}) {
  const router = useRouter();
  const [motivo, setMotivo] = useState<string | null>(null);
  const [otro, setOtro] = useState("");
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, empezar] = useTransition();

  const reembolsoUsd = Math.round(totalUsd * FACTOR_REEMBOLSO * 100) / 100;
  const textoReembolso = tasa
    ? `Si cancelas antes del día de salida, el reembolso es del ${LIMITES_PAQUETE.PORCENTAJE_REEMBOLSO_PASAJERO} % en bolívares a tasa BCV del día: aproximadamente ${formatBs(usdABs(reembolsoUsd, tasa.tasa))} (≈ ${formatUsd(reembolsoUsd)}).`
    : `Si cancelas antes del día de salida, el reembolso es del ${LIMITES_PAQUETE.PORCENTAJE_REEMBOLSO_PASAJERO} % (${formatUsd(reembolsoUsd)}) en bolívares a tasa BCV del día.`;

  const confirmar = () => {
    if (enviando) return;
    let texto: string | null = null;
    if (pagada) {
      if (!motivo) return setErrorMotivo("Elige el motivo de la cancelación.");
      texto = motivo === "Otro" ? otro.trim() : motivo;
      if (motivo === "Otro" && texto.length < 3) {
        return setErrorMotivo("Cuéntanos brevemente el motivo.");
      }
    }
    setErrorMotivo(null);
    setError(null);
    empezar(async () => {
      try {
        const r = await cancelarReservaPaquetePasajero({ reservaId, motivo: texto });
        if (!r.success) {
          if (
            r.codigo === "EB_PAGO_EN_VERIFICACION" ||
            r.codigo === "EB_RESERVA_NO_CANCELABLE" ||
            r.codigo === "EB_ESTADO_CAMBIO"
          ) {
            avisarError(r.error);
            onCerrar();
            router.refresh();
            return;
          }
          setError(`No pudimos cancelar. ${r.error}`);
          return;
        }
        if (r.data.montoReembolsoUsd != null && r.data.montoReembolsoUsd > 0) {
          const usd = r.data.montoReembolsoUsd;
          const bs = tasa ? usdABs(usd, tasa.tasa) : null;
          avisarExito(
            `Reserva cancelada. Reembolso estimado: ${bs != null ? `${formatBs(bs)} (≈ ${formatUsd(usd)})` : formatUsd(usd)}. La agencia lo gestionará por el mismo medio con que pagaste.`
          );
        } else {
          avisarInfo("Reserva cancelada. Los cupos quedaron libres.");
        }
        onCerrar();
        router.refresh();
      } catch {
        setError("No pudimos cancelar. Revisa tu conexión e intenta de nuevo.");
      }
    });
  };

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && !enviando && onCerrar()}>
      <DialogContent tamano="confirmar">
        <DialogHeader>
          <DialogTitle>¿Cancelar esta reserva?</DialogTitle>
          <DialogDescription>
            {pagada
              ? "Los cupos quedarán libres y el voucher con código QR dejará de ser válido."
              : "Los cupos quedarán libres. Como no has pagado, no tiene ningún costo."}
          </DialogDescription>
        </DialogHeader>

        {pagada && (
          <div className="flex flex-col gap-3">
            <p className="rounded-xl bg-surface p-4 text-[15px] text-foreground">
              {textoReembolso} La agencia lo devuelve en 1 a 2 días hábiles por el mismo medio con que pagaste.
            </p>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[15px] font-semibold text-foreground">Motivo</legend>
              {MOTIVOS.map((m) => (
                <label
                  key={m}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-surface px-4 text-[15px] text-foreground has-checked:bg-accent-light"
                >
                  <input
                    type="radio"
                    name="motivo-cancelacion-paquete"
                    value={m}
                    checked={motivo === m}
                    onChange={() => {
                      setMotivo(m);
                      setErrorMotivo(null);
                    }}
                    className="size-4 accent-accent-strong"
                  />
                  {m}
                </label>
              ))}
            </fieldset>
            {motivo === "Otro" && (
              <div className="flex flex-col gap-1">
                <label htmlFor="motivo-otro-paquete" className="text-[15px] font-semibold text-foreground">
                  Cuéntanos el motivo
                </label>
                <Textarea
                  id="motivo-otro-paquete"
                  value={otro}
                  maxLength={300}
                  onChange={(e) => setOtro(e.target.value)}
                  aria-invalid={errorMotivo ? true : undefined}
                  aria-describedby={errorMotivo ? "motivo-paquete-error" : undefined}
                />
              </div>
            )}
            {errorMotivo && (
              <p id="motivo-paquete-error" role="alert" className="text-[14px] text-destructive-text">
                {errorMotivo}
              </p>
            )}
          </div>
        )}

        {error && <AvisoError>{error}</AvisoError>}

        <DialogFooter>
          <Button size="lg" variant="outline" onClick={onCerrar} disabled={enviando}>
            No cancelar
          </Button>
          <Button
            size="lg"
            variant="destructive"
            onClick={confirmar}
            disabled={enviando}
            aria-busy={enviando || undefined}
          >
            {enviando && <Spinner size="sm" aria-hidden />}
            Cancelar reserva
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
