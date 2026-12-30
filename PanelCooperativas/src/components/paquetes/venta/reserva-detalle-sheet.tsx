"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  CheckCircle,
  Copy,
  Receipt,
  SpinnerIcon,
  WhatsappLogo,
  XCircle,
} from "@phosphor-icons/react";
import { AvisoError } from "@/components/aviso-error";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Monto } from "@/components/monto";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  formatDestinoPaquete,
  formatHoraSalida,
  formatRangoFechasSalida,
} from "@/components/paquetes/helpers";
import { useIsMobile } from "@/hooks/use-mobile";
import { avisarError, avisarExito } from "@/lib/avisos";
import { formatUsd } from "@/lib/dinero";
import { estadoInfo, etiquetaMetodoPago } from "@/lib/estados";
import { formatFechaHoraVE } from "@/lib/fechas";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import { formatCedula } from "@/lib/ve";
import {
  cancelarReservaPaquetePanel,
  marcarReservaCompletada,
} from "@/app/cooperativas/(panel)/reservas-paquetes/actions";
import {
  ETIQUETA_CANAL_RESERVA,
  MOTIVOS_CANCELACION_RESERVA,
  PORCENTAJES_REEMBOLSO_RAPIDOS,
  enlaceWhatsApp,
  estadoUiDeReserva,
  mensajeExcepcionPaquete,
  resumenDesdeReserva,
  telefonoLegible,
  textoPersonas,
  type ReservaPaquetePanel,
} from "./tipos";

function DatoFila({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[13px] font-medium text-muted-foreground">{etiqueta}</dt>
      <dd className="text-[15px] text-foreground">{children}</dd>
    </div>
  );
}

export function ReservaDetalleSheet({
  reserva,
  open,
  onOpenChange,
  onActualizado,
}: {
  reserva: ReservaPaquetePanel | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onActualizado: () => void;
}) {
  const movil = useIsMobile();
  const [confirmarCompletar, setConfirmarCompletar] = useState(false);
  const [abrirCancelar, setAbrirCancelar] = useState(false);

  if (!reserva) {
    return (
      <Sheet open={false} onOpenChange={onOpenChange}>
        <SheetContent side={movil ? "bottom" : "right"}>
          <SheetHeader>
            <SheetTitle>Detalle de reserva</SheetTitle>
          </SheetHeader>
        </SheetContent>
      </Sheet>
    );
  }

  const estadoUi = estadoUiDeReserva(reserva);
  const estadoEtiqueta = estadoInfo("reserva_paquete", estadoUi).operador;
  const resumenTexto = resumenDesdeReserva(reserva, estadoEtiqueta);
  const hrefWhatsApp = enlaceWhatsApp(reserva.titular_telefono, resumenTexto);

  const destino = reserva.paquete
    ? formatDestinoPaquete(reserva.paquete.ciudad_destino, reserva.paquete.estado_destino)
    : null;
  const fechasSalida = reserva.salida
    ? formatRangoFechasSalida(reserva.salida.fecha_inicio, reserva.salida.fecha_fin)
    : "Sin fecha";
  const horaSalida = formatHoraSalida(reserva.salida?.hora_salida);
  const puedeCompletar = reserva.estado === "PAGADA";
  const puedeCancelar = reserva.estado === "PAGADA" || reserva.estado === "RESERVADA";
  const pagoPorVerificarId =
    reserva.estado === "RESERVADA" &&
    reserva.pago?.estado_verificacion?.toUpperCase() === "PENDIENTE" &&
    reserva.pago.id
      ? reserva.pago.id
      : null;

  const copiarCodigo = async () => {
    try {
      await navigator.clipboard.writeText(reserva.codigo_reserva);
      avisarExito(`Código ${reserva.codigo_reserva} copiado.`);
    } catch {
      avisarError("No pudimos copiar el código.");
    }
  };

  const copiarResumen = async () => {
    try {
      await navigator.clipboard.writeText(resumenTexto);
      avisarExito("Resumen copiado al portapapeles.");
    } catch {
      avisarError("No pudimos copiar el resumen. Intenta seleccionarlo manualmente.");
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side={movil ? "bottom" : "right"} className="gap-0">
          <SheetHeader className="border-b border-border pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="font-mono">{reserva.codigo_reserva}</SheetTitle>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Copiar código ${reserva.codigo_reserva}`}
                onClick={() => void copiarCodigo()}
              >
                <Copy aria-hidden />
              </Button>
              <StatusBadge status={estadoUi} dominio="reserva_paquete" />
            </div>
            <SheetDescription>
              {reserva.paquete?.titulo ?? "Paquete turístico"} · {textoPersonas(reserva.cantidad_personas)}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
            {/* Paquete y salida */}
            <section className="flex flex-col gap-3 rounded-md bg-surface p-4">
              <h3 className="text-[15px] font-semibold text-foreground">Paquete y salida</h3>
              <dl className="grid gap-3 md:grid-cols-2">
                <DatoFila etiqueta="Paquete">{reserva.paquete?.titulo ?? "—"}</DatoFila>
                {destino && <DatoFila etiqueta="Destino">{destino}</DatoFila>}
                <DatoFila etiqueta="Fecha">
                  <span className="tabular-nums">{fechasSalida}</span>
                </DatoFila>
                {horaSalida && (
                  <DatoFila etiqueta="Hora de salida">
                    <span className="tabular-nums">{horaSalida}</span>
                  </DatoFila>
                )}
                <DatoFila etiqueta="Personas">{textoPersonas(reserva.cantidad_personas)}</DatoFila>
                <DatoFila etiqueta="Canal">{ETIQUETA_CANAL_RESERVA[reserva.canal]}</DatoFila>
                {reserva.paquete?.punto_encuentro && (
                  <div className="md:col-span-2">
                    <DatoFila etiqueta="Punto de encuentro">{reserva.paquete.punto_encuentro}</DatoFila>
                  </div>
                )}
              </dl>
            </section>

            {/* Titular y acompañantes */}
            <section className="flex flex-col gap-3 rounded-md bg-surface p-4">
              <h3 className="text-[15px] font-semibold text-foreground">Titular</h3>
              <dl className="grid gap-3 md:grid-cols-2">
                <DatoFila etiqueta="Nombre">{reserva.titular_nombre}</DatoFila>
                <DatoFila etiqueta="Cédula">
                  <span className="tabular-nums">{formatCedula(reserva.titular_cedula)}</span>
                </DatoFila>
                <DatoFila etiqueta="Teléfono">
                  {reserva.titular_telefono ? (
                    <a
                      href={hrefWhatsApp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-medium text-info-text tabular-nums underline-offset-4 hover:underline"
                    >
                      <WhatsappLogo className="size-4" aria-hidden />
                      {telefonoLegible(reserva.titular_telefono)}
                    </a>
                  ) : (
                    "—"
                  )}
                </DatoFila>
                <DatoFila etiqueta="Registrada">
                  <span className="tabular-nums">{formatFechaHoraVE(reserva.created_at)}</span>
                </DatoFila>
              </dl>

              {reserva.acompanantes.length > 0 && (
                <div className="flex flex-col gap-2 border-t border-border pt-3">
                  <p className="text-[13px] font-medium text-muted-foreground">Acompañantes</p>
                  <ul className="flex flex-col gap-1.5 text-[15px]">
                    {reserva.acompanantes.map((ac, idx) => (
                      <li key={`${ac.nombre}-${idx}`} className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-foreground">{ac.nombre}</span>
                        {ac.cedula && (
                          <span className="text-[13px] text-muted-foreground tabular-nums">
                            {formatCedula(ac.cedula)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reserva.notas && (
                <div className="flex flex-col gap-1 border-t border-border pt-3">
                  <p className="text-[13px] font-medium text-muted-foreground">Notas</p>
                  <p className="whitespace-pre-line text-[15px] text-foreground">{reserva.notas}</p>
                </div>
              )}
            </section>

            {/* Resumen de pago */}
            <section className="flex flex-col gap-3 rounded-md bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-[15px] font-semibold text-foreground">Resumen de pago</h3>
                {reserva.pago?.estado_verificacion && (
                  <StatusBadge status={reserva.pago.estado_verificacion} dominio="pago" />
                )}
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <span className="text-[13px] text-muted-foreground">
                  {textoPersonas(reserva.cantidad_personas)} × {formatUsd(reserva.precio_unitario_usd)}
                </span>
                <Monto usd={reserva.total_usd} size="lg" align="right" />
              </div>
              {reserva.pago ? (
                <dl className="grid gap-3 border-t border-border pt-3 md:grid-cols-2">
                  <DatoFila etiqueta="Método">
                    {etiquetaMetodoPago(reserva.pago.metodo_tipo ?? reserva.pago.tipo_pago)}
                  </DatoFila>
                  {reserva.pago.numero_referencia && (
                    <DatoFila etiqueta="Referencia">
                      <span className="font-mono tabular-nums">{reserva.pago.numero_referencia}</span>
                    </DatoFila>
                  )}
                </dl>
              ) : (
                <p className="border-t border-border pt-3 text-[13px] text-muted-foreground">
                  Sin pago registrado para esta reserva.
                </p>
              )}
            </section>

            {/* Cancelación / reembolso */}
            {reserva.estado === "CANCELADA" && (
              <section className="flex flex-col gap-2 rounded-md bg-surface p-4">
                <h3 className="text-[15px] font-semibold text-foreground">Cancelación</h3>
                {reserva.motivo_cancelacion && (
                  <p className="text-[15px] text-foreground">{reserva.motivo_cancelacion}</p>
                )}
                {reserva.monto_reembolso !== null && reserva.monto_reembolso > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
                    <span className="text-[13px] text-muted-foreground">
                      Reembolso: {formatUsd(reserva.monto_reembolso)}
                    </span>
                    <StatusBadge
                      status={reserva.reembolso_procesado ? "PROCESADO" : "PENDIENTE"}
                      dominio="reembolso"
                    />
                  </div>
                )}
              </section>
            )}

            {/* Compartir */}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" variant="outline" size="lg" onClick={() => void copiarResumen()}>
                <Copy aria-hidden />
                Copiar resumen
              </Button>
              <a
                href={hrefWhatsApp}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
              >
                <WhatsappLogo aria-hidden />
                Enviar por WhatsApp
              </a>
            </div>
          </div>

          {(puedeCompletar || puedeCancelar || pagoPorVerificarId) && (
            <SheetFooter className="border-t border-border pt-4">
              {puedeCancelar && (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  className="text-destructive-text hover:text-destructive-text"
                  onClick={() => setAbrirCancelar(true)}
                >
                  <XCircle aria-hidden />
                  Cancelar reserva
                </Button>
              )}
              {pagoPorVerificarId && (
                <Link
                  href={`/cooperativas/pagos?id=${encodeURIComponent(pagoPorVerificarId)}`}
                  className={buttonVariants({ size: "lg" })}
                  onClick={() => onOpenChange(false)}
                >
                  <Receipt aria-hidden />
                  Verificar pago
                </Link>
              )}
              {puedeCompletar && (
                <Button type="button" size="lg" onClick={() => setConfirmarCompletar(true)}>
                  <CheckCircle aria-hidden />
                  Marcar completada
                </Button>
              )}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmarCompletar}
        onOpenChange={setConfirmarCompletar}
        titulo="¿Marcar reserva como completada?"
        descripcion={`Se confirmará que ${reserva.titular_nombre} (${reserva.codigo_reserva}) completó el paquete.`}
        verbo="Marcar completada"
        verboCargando="Guardando…"
        onConfirm={async () => {
          const res = await marcarReservaCompletada(reserva.id);
          if (!res.success) return { ok: false, error: res.error };
          avisarExito(`Reserva ${reserva.codigo_reserva} marcada como completada.`);
          onOpenChange(false);
          onActualizado();
          return { ok: true };
        }}
      />

      <DialogoCancelarReserva
        reserva={reserva}
        open={abrirCancelar}
        onOpenChange={setAbrirCancelar}
        onCancelada={() => {
          setAbrirCancelar(false);
          onOpenChange(false);
          onActualizado();
        }}
      />
    </>
  );
}

function DialogoCancelarReserva({
  reserva,
  open,
  onOpenChange,
  onCancelada,
}: {
  reserva: ReservaPaquetePanel;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancelada: () => void;
}) {
  const enCursoRef = useRef(false);
  const [enCurso, setEnCurso] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(siguiente) => {
        if (!siguiente && enCursoRef.current) return;
        onOpenChange(siguiente);
      }}
    >
      {open && (
        <ContenidoCancelarReserva
          reserva={reserva}
          onCerrar={() => onOpenChange(false)}
          onCancelada={onCancelada}
          enCurso={enCurso}
          setEnCurso={(v) => {
            enCursoRef.current = v;
            setEnCurso(v);
          }}
        />
      )}
    </Dialog>
  );
}

function ContenidoCancelarReserva({
  reserva,
  onCerrar,
  onCancelada,
  enCurso,
  setEnCurso,
}: {
  reserva: ReservaPaquetePanel;
  onCerrar: () => void;
  onCancelada: () => void;
  enCurso: boolean;
  setEnCurso: (v: boolean) => void;
}) {
  const uid = useId();
  const esPagada = reserva.estado === "PAGADA";
  const [motivo, setMotivo] = useState("");
  const [porcentajeTexto, setPorcentajeTexto] = useState("100");
  const [errorMotivo, setErrorMotivo] = useState<string | null>(null);
  const [errorPorcentaje, setErrorPorcentaje] = useState<string | null>(null);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const porcentajeNum = esPagada ? Number(porcentajeTexto.replace(",", ".")) : 0;
  const porcentajeValido =
    !esPagada || (porcentajeTexto.trim() !== "" && Number.isFinite(porcentajeNum) && porcentajeNum >= 0 && porcentajeNum <= 100);
  const montoReembolso =
    esPagada && porcentajeValido
      ? Math.round(reserva.total_usd * porcentajeNum) / 100
      : 0;

  const elegirChip = (chip: string) => {
    setErrorMotivo(null);
    if (chip === "Otro") {
      setMotivo("");
      document.getElementById(`${uid}-motivo`)?.focus();
      return;
    }
    setMotivo(chip);
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enCurso) return;

    const motivoLimpio = motivo.trim();
    const errMot =
      motivoLimpio.length < LIMITES_PAQUETE.MIN_MOTIVO
        ? `Escribe el motivo (mínimo ${LIMITES_PAQUETE.MIN_MOTIVO} caracteres).`
        : null;
    const errPorc =
      esPagada && !porcentajeValido
        ? "Ingresa un porcentaje entre 0 y 100."
        : null;

    setErrorMotivo(errMot);
    setErrorPorcentaje(errPorc);
    setErrorGeneral(null);

    if (errMot) {
      document.getElementById(`${uid}-motivo`)?.focus();
      return;
    }
    if (errPorc) {
      document.getElementById(`${uid}-porcentaje`)?.focus();
      return;
    }

    setEnCurso(true);
    try {
      const res = await cancelarReservaPaquetePanel({
        reservaId: reserva.id,
        motivo: motivoLimpio,
        porcentajeReembolso: esPagada ? porcentajeNum : 0,
      });
      if (!res.success) {
        if (res.detalle?.campo === "motivo") setErrorMotivo(res.error);
        else if (res.detalle?.campo === "porcentaje_reembolso") setErrorPorcentaje(res.error);
        else setErrorGeneral(res.error);
        return;
      }
      avisarExito(
        res.data.cupos_devueltos > 0
          ? `Reserva cancelada. Se liberaron ${res.data.cupos_devueltos} ${res.data.cupos_devueltos === 1 ? "cupo" : "cupos"}.`
          : "Reserva cancelada."
      );
      onCancelada();
    } catch (err) {
      setErrorGeneral(mensajeExcepcionPaquete(err, "cancelar la reserva"));
    } finally {
      setEnCurso(false);
    }
  };

  return (
    <DialogContent tamano="confirmar">
      <form onSubmit={enviar} noValidate className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Cancelar reserva {reserva.codigo_reserva}</DialogTitle>
          <DialogDescription>
            Se devolverán {textoPersonas(reserva.cantidad_personas)} a la salida de{" "}
            {reserva.paquete?.titulo ?? "este paquete"}.
          </DialogDescription>
        </DialogHeader>

        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor={`${uid}-motivo`}>Motivo de la cancelación</FieldLabel>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Motivos frecuentes">
              {MOTIVOS_CANCELACION_RESERVA.map((chip) => {
                const activo = motivo === chip;
                return (
                  <Button
                    key={chip}
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-pressed={activo}
                    disabled={enCurso}
                    className={cn(
                      "max-md:h-11",
                      activo &&
                        "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                    )}
                    onClick={() => elegirChip(chip)}
                  >
                    {chip}
                  </Button>
                );
              })}
            </div>
            <Textarea
              id={`${uid}-motivo`}
              value={motivo}
              onChange={(e) => {
                setMotivo(e.target.value);
                if (errorMotivo) setErrorMotivo(null);
              }}
              placeholder="Ej. El cliente pidió cancelar por cambio de planes"
              rows={3}
              maxLength={LIMITES_PAQUETE.MAX_MOTIVO}
              disabled={enCurso}
              aria-invalid={errorMotivo ? true : undefined}
              enterKeyHint={esPagada ? "next" : "done"}
            />
            {errorMotivo ? (
              <FieldError>{errorMotivo}</FieldError>
            ) : (
              <FieldDescription>Obligatorio · mínimo {LIMITES_PAQUETE.MIN_MOTIVO} caracteres.</FieldDescription>
            )}
          </Field>

          {esPagada && (
            <Field>
              <FieldLabel htmlFor={`${uid}-porcentaje`}>Porcentaje de reembolso (%)</FieldLabel>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Porcentajes frecuentes">
                {PORCENTAJES_REEMBOLSO_RAPIDOS.map((p) => {
                  const activo = porcentajeValido && porcentajeNum === p;
                  return (
                    <Button
                      key={p}
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-pressed={activo}
                      disabled={enCurso}
                      className={cn(
                        "max-md:h-11",
                        activo &&
                          "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                      )}
                      onClick={() => {
                        setPorcentajeTexto(String(p));
                        if (errorPorcentaje) setErrorPorcentaje(null);
                      }}
                    >
                      {p}%
                    </Button>
                  );
                })}
              </div>
              <Input
                id={`${uid}-porcentaje`}
                type="text"
                inputMode="decimal"
                value={porcentajeTexto}
                onChange={(e) => {
                  const limpio = e.target.value.replace(/[^0-9.,]/g, "");
                  setPorcentajeTexto(limpio);
                  if (errorPorcentaje) setErrorPorcentaje(null);
                }}
                placeholder="Ej. 100"
                disabled={enCurso}
                aria-invalid={errorPorcentaje ? true : undefined}
                enterKeyHint="done"
                className="tabular-nums"
              />
              {errorPorcentaje ? (
                <FieldError>{errorPorcentaje}</FieldError>
              ) : (
                <FieldDescription>
                  {porcentajeValido
                    ? montoReembolso > 0
                      ? `Reembolso a devolver: ${formatUsd(montoReembolso)} (quedará pendiente en Reembolsos).`
                      : "Sin reembolso: no se creará movimiento en Reembolsos."
                    : "Entre 0 y 100."}
                </FieldDescription>
              )}
            </Field>
          )}
        </FieldGroup>

        {errorGeneral && <AvisoError>{errorGeneral}</AvisoError>}

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" disabled={enCurso} onClick={onCerrar}>
            Volver
          </Button>
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            disabled={enCurso}
            aria-busy={enCurso || undefined}
          >
            {enCurso && <SpinnerIcon className="motion-safe:animate-spin" aria-hidden />}
            {enCurso ? "Cancelando…" : "Cancelar reserva"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
