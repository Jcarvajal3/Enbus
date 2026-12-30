"use client";

import { useId, useMemo, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { CalendarBlank, CalendarCheck, PencilSimple, Plus, Prohibit, Tag } from "@phosphor-icons/react";
import {
  cancelarSalidaPaquete,
  guardarSalidaPaquete,
} from "@/app/cooperativas/(panel)/paquetes/actions";
import { AvisoError } from "@/components/aviso-error";
import { BarraAccionFija } from "@/components/barra-accion-fija";
import { FechaField, HoraField, MontoField } from "@/components/campos";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { EntityCard } from "@/components/entity-card";
import { IconTile } from "@/components/icon-tile";
import { ListaResponsive } from "@/components/lista-responsive";
import { Monto } from "@/components/monto";
import { SegmentedControl, type OpcionSegmentada } from "@/components/segmented-control";
import { StatusBadge, TonoBadge } from "@/components/status-badge";
import { useTasaBCV } from "@/components/tasa-bcv-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { avisarError, avisarExito } from "@/lib/avisos";
import { formatBs, formatNumeroVE, leerMonto, usdABs } from "@/lib/dinero";
import { hoyVE, sumarDiasVE } from "@/lib/fechas";
import {
  calcularFechaFin,
  validarMotivoCancelacion,
  validarSalidaInput,
} from "@/lib/paquetes/validacion";
import {
  LIMITES_PAQUETE,
  precioEfectivoSalida,
  type GuardarSalidaInput,
  type Paquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import {
  MSG_SIN_CONEXION,
  estaSinConexion,
  formatHoraSalida,
  formatRangoFechasSalida,
  rutaVenderSalida,
} from "./helpers";

type FiltroSalidas = "proximas" | "historial" | "todas";

const CHIPS_CUPOS = [10, 15, 20, 30, 40] as const;

function proximoSabadoVE(baseIso: string, saltarActual = false): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Dom..6=Sab
  let diff = (6 - dow + 7) % 7;
  if (diff === 0 && saltarActual) diff = 7;
  if (diff === 0) diff = 0;
  return sumarDiasVE(baseIso, diff + (saltarActual && diff > 0 ? 7 : 0));
}

const CHIPS_CANCELACION = [
  "Clima adverso",
  "Falla mecánica",
  "Cupo mínimo no alcanzado",
  "Otro",
];

function normalizarHoraInput(hora: string | null): string {
  const limpia = (hora ?? "").trim();
  const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(limpia);
  return match ? `${match[1]}:${match[2]}` : "";
}

function ordenarSalidas(lista: PaqueteSalida[]): PaqueteSalida[] {
  return [...lista].sort((a, b) => {
    const porFecha = a.fecha_inicio.localeCompare(b.fecha_inicio);
    if (porFecha !== 0) return porFecha;
    return (a.hora_salida ?? "").localeCompare(b.hora_salida ?? "");
  });
}

function SalidaFormDialog({
  open,
  onOpenChange,
  paquete,
  salidaEditando,
  onGuardada,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  paquete: Paquete;
  salidaEditando: PaqueteSalida | null;
  onGuardada(salida: PaqueteSalida): void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && (
        <SalidaFormContenido
          paquete={paquete}
          salidaEditando={salidaEditando}
          onClose={() => onOpenChange(false)}
          onGuardada={onGuardada}
        />
      )}
    </Dialog>
  );
}

function SalidaFormContenido({
  paquete,
  salidaEditando,
  onClose,
  onGuardada,
}: {
  paquete: Paquete;
  salidaEditando: PaqueteSalida | null;
  onClose(): void;
  onGuardada(salida: PaqueteSalida): void;
}) {
  const uid = useId();
  const id = (nombre: string) => `${uid}-${nombre}`;
  const tasa = useTasaBCV();
  const [guardando, startTransition] = useTransition();

  const hoy = hoyVE();
  const esNueva = salidaEditando === null;
  const manana = sumarDiasVE(hoy, 1);
  const esteSabado = proximoSabadoVE(hoy, false);
  const proximoSabado = sumarDiasVE(esteSabado, 7);

  const [fechaInicio, setFechaInicio] = useState(salidaEditando?.fecha_inicio ?? esteSabado);
  const [fechaFin, setFechaFin] = useState(() =>
    salidaEditando
      ? salidaEditando.fecha_fin
      : calcularFechaFin(esteSabado, paquete.duracion_dias)
  );
  const [horaSalida, setHoraSalida] = useState(() =>
    normalizarHoraInput(salidaEditando?.hora_salida ?? null)
  );
  const [cuposTotales, setCuposTotales] = useState(
    salidaEditando ? String(salidaEditando.cupos_totales) : "20"
  );
  const [precioOverrideTexto, setPrecioOverrideTexto] = useState(
    salidaEditando?.precio_override_usd
      ? formatNumeroVE(salidaEditando.precio_override_usd, 2)
      : ""
  );
  const [notas, setNotas] = useState(salidaEditando?.notas ?? "");
  const [errores, setErrores] = useState<Partial<Record<string, string>>>({});
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const cuposOcupados = salidaEditando
    ? Math.max(0, salidaEditando.cupos_totales - salidaEditando.cupos_disponibles)
    : 0;

  const overrideNumerico = precioOverrideTexto.trim()
    ? leerMonto(precioOverrideTexto)
    : null;
  const overrideBs =
    overrideNumerico !== null && tasa ? usdABs(overrideNumerico, tasa.tasa) : null;

  const limpiarError = (campo: string) => {
    if (errores[campo]) {
      setErrores((prev) => {
        const next = { ...prev };
        delete next[campo];
        return next;
      });
    }
  };

  const cambiarFechaInicio = (nuevaInicio: string) => {
    setFechaInicio(nuevaInicio);
    limpiarError("fecha_inicio");
    if (nuevaInicio) {
      setFechaFin(calcularFechaFin(nuevaInicio, paquete.duracion_dias));
      limpiarError("fecha_fin");
    }
  };

  const enviar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (guardando) return;
    setErrorServidor(null);

    const cuposNum = /^\d+$/.test(cuposTotales.trim())
      ? Number.parseInt(cuposTotales.trim(), 10)
      : Number.NaN;

    const payload: GuardarSalidaInput = {
      id: salidaEditando?.id ?? null,
      paquete_id: paquete.id,
      fecha_inicio: fechaInicio.trim(),
      fecha_fin: fechaFin.trim(),
      hora_salida: horaSalida.trim() || null,
      cupos_totales: cuposNum,
      precio_override_usd:
        precioOverrideTexto.trim() === "" ? null : overrideNumerico ?? Number.NaN,
      notas: notas.trim() || null,
    };

    const validacion = validarSalidaInput(payload, esNueva);
    const erroresLocales: Partial<Record<string, string>> = { ...validacion.errores };

    if (!esNueva && Number.isInteger(cuposNum) && cuposNum < cuposOcupados) {
      erroresLocales.cupos_totales = `No puedes bajar los cupos por debajo de ${cuposOcupados} ya ocupados.`;
    }

    if (Object.keys(erroresLocales).length > 0) {
      setErrores(erroresLocales);
      return;
    }

    if (estaSinConexion()) {
      setErrorServidor(MSG_SIN_CONEXION);
      return;
    }

    setErrores({});
    startTransition(async () => {
      const res = await guardarSalidaPaquete(payload);
      if (!res.success) {
        setErrorServidor(res.error);
        if (typeof res.detalle?.campo === "string") {
          setErrores({ [res.detalle.campo]: res.error });
        }
        return;
      }
      avisarExito(esNueva ? "Salida programada." : "Salida actualizada.");
      onGuardada(res.data);
      onClose();
    });
  };

  return (
    <DialogContent tamano="formulario">
      <form onSubmit={enviar} noValidate className="grid gap-5">
        <DialogHeader>
          <DialogTitle>{esNueva ? "Nueva salida" : "Editar salida"}</DialogTitle>
          <DialogDescription>
            {esNueva
              ? "La fecha de cierre se calcula automáticamente según la duración del paquete."
              : "Ajusta los cupos, el horario o el precio especial de esta fecha."}
          </DialogDescription>
        </DialogHeader>

        {errorServidor && <AvisoError>{errorServidor}</AvisoError>}

        <FieldGroup className="gap-4">
          {esNueva && (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Fechas rápidas">
              {[
                { label: "Mañana", valor: manana },
                { label: "Este sábado", valor: esteSabado },
                { label: "Próximo sábado", valor: proximoSabado },
              ].map((op) => {
                const activo = fechaInicio === op.valor;
                return (
                  <Button
                    key={op.label}
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-pressed={activo}
                    disabled={guardando}
                    className={cn(
                      "h-8 rounded-full px-3 text-[13px]",
                      activo &&
                        "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                    )}
                    onClick={() => cambiarFechaInicio(op.valor)}
                  >
                    {op.label}
                  </Button>
                );
              })}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <FechaField
              id={id("fecha-inicio")}
              label="Fecha de inicio *"
              value={fechaInicio}
              min={esNueva ? hoy : undefined}
              disabled={guardando}
              error={errores.fecha_inicio}
              onChange={cambiarFechaInicio}
            />

            <FechaField
              id={id("fecha-fin")}
              label="Fecha de cierre *"
              value={fechaFin}
              min={fechaInicio || (esNueva ? hoy : undefined)}
              disabled={guardando}
              error={errores.fecha_fin}
              ayuda={`Duración: ${paquete.duracion_dias} ${paquete.duracion_dias === 1 ? "día" : "días"}.`}
              onChange={(valor) => {
                setFechaFin(valor);
                limpiarError("fecha_fin");
              }}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <HoraField
              id={id("hora-salida")}
              label="Hora de salida"
              opcional
              value={horaSalida}
              disabled={guardando}
              error={errores.hora_salida}
              onChange={(valor) => {
                setHoraSalida(valor);
                limpiarError("hora_salida");
              }}
            />

            <Field>
              <FieldLabel htmlFor={id("cupos")}>
                Cupos totales <span className="text-destructive-text" aria-hidden>*</span>
              </FieldLabel>
              <Input
                id={id("cupos")}
                type="text"
                inputMode="numeric"
                value={cuposTotales}
                disabled={guardando}
                required
                placeholder="Ej. 20"
                className="tabular-nums"
                aria-invalid={errores.cupos_totales ? true : undefined}
                onChange={(e) => {
                  setCuposTotales(e.target.value.replace(/\D/g, "").slice(0, 3));
                  limpiarError("cupos_totales");
                }}
              />
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cupos frecuentes">
                {CHIPS_CUPOS.map((c) => {
                  const activo = cuposTotales === String(c);
                  return (
                    <Button
                      key={c}
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-pressed={activo}
                      disabled={guardando || c < cuposOcupados}
                      className={cn(
                        "h-7 rounded-full px-2.5 text-xs tabular-nums",
                        activo &&
                          "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                      )}
                      onClick={() => {
                        setCuposTotales(String(c));
                        limpiarError("cupos_totales");
                      }}
                    >
                      {c}
                    </Button>
                  );
                })}
              </div>
              {cuposOcupados > 0 && (
                <p className="text-[13px] text-muted-foreground tabular-nums">
                  Ya hay {cuposOcupados} {cuposOcupados === 1 ? "cupo ocupado" : "cupos ocupados"}.
                </p>
              )}
              {errores.cupos_totales && <FieldError>{errores.cupos_totales}</FieldError>}
            </Field>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <MontoField
              id={id("precio-override")}
              label="Precio especial"
              moneda="USD"
              opcional
              value={precioOverrideTexto}
              disabled={guardando}
              error={errores.precio_override_usd}
              ayuda={
                overrideBs !== null
                  ? `≈ ${formatBs(overrideBs)} · Base: USD ${formatNumeroVE(paquete.precio_usd, 2)}`
                  : `Vacío = precio base (USD ${formatNumeroVE(paquete.precio_usd, 2)}).`
              }
              onChange={(texto) => {
                setPrecioOverrideTexto(texto);
                limpiarError("precio_override_usd");
              }}
            />

            <Field>
              <FieldLabel htmlFor={id("notas")}>
                Notas internas <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Textarea
                id={id("notas")}
                rows={2}
                value={notas}
                disabled={guardando}
                maxLength={LIMITES_PAQUETE.MAX_NOTAS_SALIDA}
                placeholder="Ej. Salida especial por fin de semana largo."
                enterKeyHint="done"
                onChange={(e) => {
                  setNotas(e.target.value);
                  limpiarError("notas");
                }}
              />
              {errores.notas && <FieldError>{errores.notas}</FieldError>}
            </Field>
          </div>
        </FieldGroup>

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" disabled={guardando} onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" size="lg" disabled={guardando} aria-busy={guardando || undefined}>
            {guardando && <Spinner size="sm" aria-hidden />}
            {guardando ? "Guardando…" : esNueva ? "Crear salida" : "Guardar salida"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export function TabSalidas({
  paquete,
  salidas,
  esAdmin,
  onSalidasCambiadas,
}: {
  paquete: Paquete;
  salidas: PaqueteSalida[];
  esAdmin: boolean;
  onSalidasCambiadas(salidas: PaqueteSalida[]): void;
}) {
  const hoy = hoyVE();
  const [filtro, setFiltro] = useState<FiltroSalidas>("proximas");
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  const [salidaEditando, setSalidaEditando] = useState<PaqueteSalida | null>(null);
  const [salidaACancelar, setSalidaACancelar] = useState<PaqueteSalida | null>(null);

  const salidasClasificadas = useMemo(() => {
    const ordenadas = ordenarSalidas(salidas);
    const proximas = ordenadas.filter(
      (s) => s.fecha_inicio >= hoy && s.estado !== "CANCELADA" && s.estado !== "COMPLETADA"
    );
    const historial = ordenadas.filter(
      (s) => s.fecha_inicio < hoy || s.estado === "CANCELADA" || s.estado === "COMPLETADA"
    );
    return { todas: ordenadas, proximas, historial };
  }, [salidas, hoy]);

  const visibles = salidasClasificadas[filtro];
  const puedeCrear = esAdmin && paquete.estado !== "ARCHIVADO";

  const abrirNueva = () => {
    setSalidaEditando(null);
    setDialogoAbierto(true);
  };

  const abrirEditar = (salida: PaqueteSalida) => {
    setSalidaEditando(salida);
    setDialogoAbierto(true);
  };

  const integrarSalida = (guardada: PaqueteSalida) => {
    const existe = salidas.some((s) => s.id === guardada.id);
    const siguiente = existe
      ? salidas.map((s) => (s.id === guardada.id ? guardada : s))
      : [...salidas, guardada];
    onSalidasCambiadas(ordenarSalidas(siguiente));
  };

  const confirmarCancelar = async (motivo?: string) => {
    if (!salidaACancelar) return;
    const textoMotivo = motivo ?? "";
    const val = validarMotivoCancelacion(textoMotivo);
    if (!val.valido) {
      return { ok: false, error: val.errores.motivo ?? "Escribe el motivo de la cancelación." };
    }
    if (estaSinConexion()) {
      return { ok: false, error: MSG_SIN_CONEXION };
    }

    const res = await cancelarSalidaPaquete(salidaACancelar.id, textoMotivo);
    if (!res.success) {
      avisarError(res.error);
      return { ok: false, error: res.error };
    }

    onSalidasCambiadas(
      salidas.map((s) =>
        s.id === salidaACancelar.id
          ? { ...s, estado: "CANCELADA", motivo_cancelacion: textoMotivo.trim() }
          : s
      )
    );
    avisarExito("Salida cancelada.");
    return { ok: true };
  };

  const opcionesFiltro: OpcionSegmentada<FiltroSalidas>[] = [
    { valor: "proximas", etiqueta: "Próximas", conteo: salidasClasificadas.proximas.length },
    { valor: "historial", etiqueta: "Historial", conteo: salidasClasificadas.historial.length },
    { valor: "todas", etiqueta: "Todas", conteo: salidasClasificadas.todas.length },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <SegmentedControl<FiltroSalidas>
          value={filtro}
          onChange={(valor) => setFiltro(valor)}
          opciones={opcionesFiltro}
          etiqueta="Filtrar salidas por fecha y estado"
        />

        {puedeCrear && (
          <BarraAccionFija className="md:w-auto">
            <Button type="button" size="xl" className="md:h-12 md:px-6 md:text-[15px]" onClick={abrirNueva}>
              <Plus aria-hidden />
              Nueva salida
            </Button>
          </BarraAccionFija>
        )}
      </div>

      <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
        <ListaResponsive
          items={visibles}
          clave={(s) => s.id}
          etiqueta="Salidas programadas"
          vacio={
            <Card className="md:rounded-none md:shadow-none">
              <EmptyState
                compacto
                icon={CalendarBlank}
                tono="sky"
                title={
                  filtro === "proximas"
                    ? "No hay salidas próximas programadas"
                    : "No hay salidas en esta vista"
                }
                description={
                  filtro === "proximas" && puedeCrear
                    ? "Agrega una fecha de salida con sus cupos para habilitar las ventas."
                    : "Cambia el filtro para revisar otras fechas."
                }
                action={
                  filtro === "proximas" && puedeCrear ? (
                    <Button type="button" variant="outline" size="lg" onClick={abrirNueva}>
                      <Plus aria-hidden />
                      Programar primera salida
                    </Button>
                  ) : filtro !== "todas" ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => setFiltro("todas")}
                    >
                      Ver todas las salidas
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          }
          tabla={(items) => (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha y hora</TableHead>
                  <TableHead>Cupos</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((s) => {
                  const rango = formatRangoFechasSalida(s.fecha_inicio, s.fecha_fin);
                  const hora = formatHoraSalida(s.hora_salida);
                  const precioEfectivo = precioEfectivoSalida(s, paquete);
                  const tieneOverride =
                    typeof s.precio_override_usd === "number" && s.precio_override_usd > 0;
                  const puedeVender = s.estado === "DISPONIBLE" && s.cupos_disponibles > 0;
                  const puedeEditar =
                    esAdmin && (s.estado === "DISPONIBLE" || s.estado === "LLENA");

                  return (
                    <TableRow key={s.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[15px] font-medium text-foreground tabular-nums">
                            {rango}
                          </span>
                          <span className="text-[13px] text-muted-foreground">
                            {hora ?? "Hora por confirmar"}
                            {s.motivo_cancelacion ? ` · Motivo: ${s.motivo_cancelacion}` : ""}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {(() => {
                          const ocupados = Math.max(0, s.cupos_totales - s.cupos_disponibles);
                          const pct = s.cupos_totales > 0 ? Math.min(100, Math.round((ocupados / s.cupos_totales) * 100)) : 0;
                          return (
                            <div className="flex min-w-28 flex-col gap-1.5">
                              <div className="flex items-baseline justify-between gap-2 text-[14px] tabular-nums">
                                <span className="font-medium text-foreground">
                                  {s.cupos_disponibles} / {s.cupos_totales}
                                </span>
                                <span className="text-xs text-muted-foreground">
                                  {ocupados > 0 ? `${pct}% lleno` : "libres"}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-dark" aria-hidden>
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all",
                                    pct >= 90 ? "bg-warning" : "bg-accent-strong"
                                  )}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })()}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-col items-end gap-1">
                          <Monto usd={precioEfectivo} size="sm" align="right" compacto />
                          {tieneOverride && <TonoBadge tono="info">Especial</TonoBadge>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={s.estado} dominio="salida_paquete" />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {s.cupos_totales - s.cupos_disponibles > 0 && (
                            <Link
                              href={`/cooperativas/reservas-paquetes?paquete=${encodeURIComponent(paquete.id)}`}
                              className={buttonVariants({ variant: "ghost", size: "sm" })}
                            >
                              <CalendarCheck aria-hidden />
                              Reservas
                            </Link>
                          )}
                          {puedeVender && (
                            <Link
                              href={rutaVenderSalida(paquete.id, s.id)}
                              className={buttonVariants({ variant: "outline", size: "sm" })}
                            >
                              <Tag aria-hidden />
                              Vender
                            </Link>
                          )}
                          {puedeEditar && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Editar salida del ${rango}`}
                                onClick={() => abrirEditar(s)}
                              >
                                <PencilSimple aria-hidden />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Cancelar salida del ${rango}`}
                                onClick={() => setSalidaACancelar(s)}
                                className="text-muted-foreground hover:text-destructive-text"
                              >
                                <Prohibit aria-hidden />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
          tarjeta={(s) => {
            const rango = formatRangoFechasSalida(s.fecha_inicio, s.fecha_fin);
            const hora = formatHoraSalida(s.hora_salida);
            const precioEfectivo = precioEfectivoSalida(s, paquete);
            const tieneOverride =
              typeof s.precio_override_usd === "number" && s.precio_override_usd > 0;
            const puedeVender = s.estado === "DISPONIBLE" && s.cupos_disponibles > 0;
            const puedeEditar =
              esAdmin && (s.estado === "DISPONIBLE" || s.estado === "LLENA");

            const subtituloPartes = [
              hora ?? "Hora por confirmar",
              `${s.cupos_disponibles} de ${s.cupos_totales} libres`,
            ];
            if (s.motivo_cancelacion) {
              subtituloPartes.push(`Motivo: ${s.motivo_cancelacion}`);
            }

            const hayAcciones = puedeVender || puedeEditar;

            return (
              <EntityCard
                leading={
                  <IconTile
                    icon={CalendarBlank}
                    tone={s.estado === "DISPONIBLE" ? "sky" : "neutral"}
                  />
                }
                title={rango}
                subtitle={subtituloPartes.join(" · ")}
                lineasSubtitulo={2}
                adorno={<Monto usd={precioEfectivo} tasa={null} size="sm" align="right" />}
                badge={<StatusBadge status={s.estado} dominio="salida_paquete" />}
                meta={tieneOverride ? "Precio especial" : s.notas ?? undefined}
                acciones={
                  hayAcciones ? (
                    <div className="flex flex-col gap-2">
                      {puedeVender && (
                        <Link
                          href={rutaVenderSalida(paquete.id, s.id)}
                          className={cn(buttonVariants({ variant: "outline", size: "lg" }), "w-full")}
                        >
                          <Tag aria-hidden />
                          Vender
                        </Link>
                      )}
                      {puedeEditar && (
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="lg"
                            onClick={() => abrirEditar(s)}
                          >
                            <PencilSimple aria-hidden />
                            Editar
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="lg"
                            onClick={() => setSalidaACancelar(s)}
                          >
                            <Prohibit aria-hidden />
                            Cancelar
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : undefined
                }
              />
            );
          }}
        />
      </Card>

      <SalidaFormDialog
        open={dialogoAbierto}
        onOpenChange={setDialogoAbierto}
        paquete={paquete}
        salidaEditando={salidaEditando}
        onGuardada={integrarSalida}
      />

      <ConfirmDialog
        open={Boolean(salidaACancelar)}
        onOpenChange={(abierto) => {
          if (!abierto) setSalidaACancelar(null);
        }}
        titulo="Cancelar salida"
        descripcion={
          salidaACancelar
            ? `Se cancelará la salida del ${formatRangoFechasSalida(salidaACancelar.fecha_inicio, salidaACancelar.fecha_fin)}.`
            : undefined
        }
        impacto={[
          "La salida dejará de aceptar nuevas reservas o ventas.",
          "Las personas con reserva activa verán el motivo registrado.",
        ]}
        verbo="Cancelar salida"
        verboCargando="Cancelando…"
        tono="destructive"
        motivo={{
          etiqueta: "Motivo de la cancelación",
          placeholder: "Ej. Condiciones climáticas adversas en la zona",
          minimo: LIMITES_PAQUETE.MIN_MOTIVO,
          chips: CHIPS_CANCELACION,
        }}
        onConfirm={confirmarCancelar}
      />
    </div>
  );
}
