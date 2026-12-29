"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowCounterClockwise, Check, DotsThree, Info, PencilSimple, Plus, Prohibit, Trash } from "@phosphor-icons/react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AvisoError } from "@/components/aviso-error";
import { ErrorState } from "@/components/error-state";
import { StatusBadge } from "@/components/status-badge";
import { EntityCard } from "@/components/entity-card";
import { IconTile } from "@/components/icon-tile";
import { ListaResponsive } from "@/components/lista-responsive";
import { PaginacionTabla, usePaginacion } from "@/components/paginacion-tabla";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { CeldaEnlace } from "@/components/celda-enlace";
import { Campo, TelefonoField } from "@/components/campos";
import { requireOnline } from "@/components/connectivity-banner";
import { avisarError, avisarExito } from "@/lib/avisos";
import { humanizeError } from "@/lib/errores";
import { formatTelefono } from "@/lib/ve";
import {
  AMENIDADES_BUS,
  ETIQUETA_AMENIDAD_BUS,
  ETIQUETA_TIPO_UNIDAD,
  TIPOS_UNIDAD,
  type AmenidadBus,
  type TipoUnidad,
} from "@/lib/buses/amenidades";
import { ICONO_SECCION } from "@/lib/navigation";
import type { Bus } from "@/lib/types/operacion";
import { cn } from "@/lib/utils";
import { cambiarActivoBus, eliminarBus, guardarBus, revisarViajesBus, type CampoBus } from "./actions";

export type BusConDetalles = Bus & {
  tipo_unidad: TipoUnidad;
  amenidades: AmenidadBus[];
  politica_equipaje: string | null;
};

const ASIENTOS_MAX = 80;
const POLITICA_EQUIPAJE_MAX = 160;

/** Campos que muestran su propio error bajo el campo (el resto va en el aviso de arriba). */
const CAMPOS_CON_ERROR_PROPIO: readonly string[] = [
  "unidad",
  "placa",
  "asientos",
  "telefono",
  "politica_equipaje",
];

const ETIQUETA_AMENIDAD_CORTA: Record<AmenidadBus, string> = {
  aire_acondicionado: "A/C",
  wifi: "Wi-Fi",
  bano: "Baño",
  usb: "USB",
  reclinable: "Reclinable",
  tv: "TV",
  equipaje_incluido: "Equipaje",
};

/** Nombre del bus en títulos y avisos: su número de unidad. */
function nombreBus(bus: Pick<Bus, "numero_unidad">) {
  return bus.numero_unidad;
}

function plural(n: number, uno: string, varios: string) {
  return n === 1 ? uno : varios.replace("{n}", String(n));
}

function CeldaUnidad({ bus }: { bus: BusConDetalles }) {
  return (
    <span className="flex flex-col">
      <span>{bus.numero_unidad}</span>
      {bus.placa && <span className="text-[13px] font-normal text-muted-foreground">Placa {bus.placa}</span>}
    </span>
  );
}

function CeldaServicio({ bus }: { bus: BusConDetalles }) {
  const visibles = bus.amenidades.slice(0, 3);
  const restantes = bus.amenidades.length - visibles.length;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="secondary">{ETIQUETA_TIPO_UNIDAD[bus.tipo_unidad]}</Badge>
        {visibles.map((a) => (
          <Badge key={a} variant="outline" title={ETIQUETA_AMENIDAD_BUS[a]}>
            {ETIQUETA_AMENIDAD_CORTA[a]}
          </Badge>
        ))}
        {restantes > 0 && (
          <Badge
            variant="outline"
            title={bus.amenidades
              .slice(3)
              .map((a) => ETIQUETA_AMENIDAD_BUS[a])
              .join(", ")}
          >
            +{restantes}
          </Badge>
        )}
      </div>
      {bus.politica_equipaje && (
        <span className="max-w-[260px] truncate text-[12px] text-muted-foreground" title={bus.politica_equipaje}>
          {bus.politica_equipaje}
        </span>
      )}
    </div>
  );
}

export function BusesClient({ buses, errorCarga }: { buses: BusConDetalles[]; errorCarga: string | null }) {
  const router = useRouter();
  const uid = useId();
  const { visibles, pagina, paginas, ir } = usePaginacion(buses);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editando, setEditando] = useState<BusConDetalles | null>(null);
  const [isPending, startTransition] = useTransition();
  /** Fila con una revisión en curso (desactivar o eliminar). */
  const [revisandoId, setRevisandoId] = useState<string | null>(null);

  // Formulario
  const [unidad, setUnidad] = useState("");
  const [placa, setPlaca] = useState("");
  const [asientos, setAsientos] = useState("");
  const [chofer, setChofer] = useState("");
  const [telefono, setTelefono] = useState("");
  const [tipoUnidad, setTipoUnidad] = useState<TipoUnidad>("ESTANDAR");
  const [amenidades, setAmenidades] = useState<AmenidadBus[]>([]);
  const [politicaEquipaje, setPoliticaEquipaje] = useState("");
  const [activo, setActivo] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCampo, setErrorCampo] = useState<CampoBus | null>(null);

  // Desactivar un bus con viajes programados (con confirmación)
  const [desactivar, setDesactivar] = useState<{ bus: BusConDetalles; programados: number } | null>(null);
  // Eliminar (solo sin viajes)
  const [eliminar, setEliminar] = useState<BusConDetalles | null>(null);

  function abrirCrear() {
    setEditando(null);
    setUnidad("");
    setPlaca("");
    setAsientos("");
    setChofer("");
    setTelefono("");
    setTipoUnidad("ESTANDAR");
    setAmenidades([]);
    setPoliticaEquipaje("");
    setActivo(true);
    setFormError(null);
    setErrorCampo(null);
    setIsModalOpen(true);
  }

  function abrirEditar(bus: BusConDetalles) {
    setEditando(bus);
    setUnidad(bus.numero_unidad);
    setPlaca(bus.placa ?? "");
    setAsientos(String(bus.asientos));
    setChofer(bus.chofer_nombre ?? "");
    setTelefono(bus.chofer_telefono ?? "");
    setTipoUnidad(bus.tipo_unidad);
    setAmenidades(bus.amenidades);
    setPoliticaEquipaje(bus.politica_equipaje ?? "");
    setActivo(bus.activo);
    setFormError(null);
    setErrorCampo(null);
    setIsModalOpen(true);
  }

  function alternarAmenidad(valor: AmenidadBus) {
    setAmenidades((actual) =>
      actual.includes(valor) ? actual.filter((item) => item !== valor) : [...actual, valor]
    );
  }

  const limpiarError = (campo: CampoBus) => {
    if (errorCampo === campo) {
      setFormError(null);
      setErrorCampo(null);
    }
  };

  function guardar(formData: FormData) {
    setFormError(null);
    setErrorCampo(null);
    const n = Number(asientos);
    if (!Number.isInteger(n) || n < 1 || n > ASIENTOS_MAX) {
      setFormError(`El bus debe tener entre 1 y ${ASIENTOS_MAX} asientos.`);
      setErrorCampo("asientos");
      document.getElementById(`${uid}-asientos`)?.focus();
      return;
    }
    // Controles manejados por estado React se añaden explícitamente al FormData.
    formData.set("activo", activo ? "on" : "off");
    formData.set("tipo_unidad", tipoUnidad);
    formData.delete("amenidades");
    for (const a of amenidades) {
      formData.append("amenidades", a);
    }
    formData.set("politica_equipaje", politicaEquipaje);
    startTransition(async () => {
      try {
        const res = await requireOnline(() => guardarBus(formData, editando?.id))();
        if (res.error) {
          setFormError(res.error);
          setErrorCampo(res.campo ?? null);
          if (res.campo) document.getElementById(`${uid}-${res.campo}`)?.focus();
        } else {
          avisarExito(editando ? "Bus actualizado." : "Bus registrado.");
          setIsModalOpen(false);
        }
      } catch (err) {
        setFormError(humanizeError(err, "guardar el bus"));
      }
    });
  }

  function alternarActivo(bus: BusConDetalles) {
    if (!bus.activo) {
      startTransition(async () => {
        try {
          const res = await requireOnline(() => cambiarActivoBus(bus.id, true))();
          if (res.error) avisarError(res.error);
          else avisarExito(`Bus ${nombreBus(bus)} reactivado.`);
        } catch (err) {
          avisarError(humanizeError(err, "reactivar el bus"));
        }
      });
      return;
    }
    setRevisandoId(bus.id);
    startTransition(async () => {
      try {
        const check = await revisarViajesBus(bus.id);
        if (check.error !== undefined) {
          avisarError(check.error);
          return;
        }
        if (check.programados > 0) {
          setDesactivar({ bus, programados: check.programados });
          return;
        }
        const res = await requireOnline(() => cambiarActivoBus(bus.id, false))();
        if (res.error) avisarError(res.error);
        else avisarExito(`Bus ${nombreBus(bus)} desactivado.`);
      } catch (err) {
        avisarError(humanizeError(err, "desactivar el bus"));
      } finally {
        setRevisandoId(null);
      }
    });
  }

  async function confirmarDesactivar() {
    if (!desactivar) return { ok: false, error: "No encontramos el bus. Actualiza la página." };
    try {
      const res = await requireOnline(() => cambiarActivoBus(desactivar.bus.id, false))();
      if (res.error) return { ok: false, error: res.error };
    } catch (err) {
      return { ok: false, error: humanizeError(err, "desactivar el bus") };
    }
    avisarExito(`Bus ${nombreBus(desactivar.bus)} desactivado.`);
    return { ok: true };
  }

  function pedirEliminar(bus: BusConDetalles) {
    setRevisandoId(bus.id);
    startTransition(async () => {
      try {
        const check = await revisarViajesBus(bus.id);
        if (check.error !== undefined) {
          avisarError(check.error);
          return;
        }
        if (check.total > 0) {
          avisarError(
            plural(
              check.total,
              "Este bus tiene 1 viaje registrado: no se puede eliminar. Desactívalo en su lugar.",
              "Este bus tiene {n} viajes registrados: no se puede eliminar. Desactívalo en su lugar."
            )
          );
          return;
        }
        setEliminar(bus);
      } catch (err) {
        avisarError(humanizeError(err, "revisar los viajes del bus"));
      } finally {
        setRevisandoId(null);
      }
    });
  }

  async function confirmarEliminar() {
    if (!eliminar) return { ok: false, error: "No encontramos el bus. Actualiza la página." };
    try {
      const res = await requireOnline(() => eliminarBus(eliminar.id))();
      if (res.error) return { ok: false, error: res.error };
    } catch (err) {
      return { ok: false, error: humanizeError(err, "eliminar el bus") };
    }
    avisarExito(`Bus ${nombreBus(eliminar)} eliminado.`);
    return { ok: true };
  }

  const invalido = (campo: CampoBus) => (errorCampo === campo ? true : undefined);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Buses"
        description="Unidades, asientos y chofer para programar viajes."
        principal={
          buses.length > 0 ? (
            <Button size="lg" onClick={abrirCrear}>
              <Plus aria-hidden />
              Registrar bus
            </Button>
          ) : undefined
        }
      />

      {errorCarga ? (
        <Card className="p-0">
          <ErrorState titulo="No pudimos cargar los buses" descripcion={errorCarga} onReintentar={() => router.refresh()} />
        </Card>
      ) : buses.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={ICONO_SECCION.buses}
            title="Todavía no tienes buses"
            description="Registra cada unidad una vez con sus asientos y su chofer; luego la eliges al programar un viaje."
            action={
              <Button size="lg" onClick={abrirCrear}>
                <Plus aria-hidden />
                Registrar bus
              </Button>
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
          <ListaResponsive
            items={visibles}
            clave={(bus) => bus.id}
            etiqueta="Buses"
            tarjeta={(bus) => (
              <EntityCard
                onClick={() => abrirEditar(bus)}
                etiqueta={`Editar bus ${nombreBus(bus)}`}
                leading={<IconTile icon={ICONO_SECCION.buses} tone={bus.activo ? "sky" : "neutral"} />}
                title={bus.numero_unidad}
                subtitle={[bus.placa ? `Placa ${bus.placa}` : null, bus.chofer_nombre || "Sin chofer"].filter(Boolean).join(" · ")}
                badge={<StatusBadge status={bus.activo ? "ACTIVO" : "INACTIVO"} dominio="recurso" />}
                meta={[
                  `${bus.asientos} asientos`,
                  ETIQUETA_TIPO_UNIDAD[bus.tipo_unidad],
                  bus.amenidades.length > 0
                    ? plural(bus.amenidades.length, "1 amenidad", "{n} amenidades")
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            )}
            tabla={() => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Unidad</TableHead>
                <TableHead className="text-right">Asientos</TableHead>
                <TableHead>Servicio</TableHead>
                <TableHead>Chofer</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.map((bus) => (
                <TableRow key={bus.id} className={cn("relative", !bus.activo && "text-muted-foreground")}>
                  <CeldaEnlace
                    onAbrir={() => abrirEditar(bus)}
                    etiqueta={`Editar bus ${nombreBus(bus)}`}
                    className="whitespace-normal"
                  >
                    <CeldaUnidad bus={bus} />
                  </CeldaEnlace>
                  <TableCell className="text-right tabular-nums">{bus.asientos}</TableCell>
                  <TableCell className="whitespace-normal">
                    <CeldaServicio bus={bus} />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {bus.chofer_nombre ? (
                      <span className="flex flex-col">
                        <span>{bus.chofer_nombre}</span>
                        {bus.chofer_telefono && (
                          <span className="text-[13px] text-muted-foreground tabular-nums">
                            {formatTelefono(bus.chofer_telefono)}
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Sin asignar</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={bus.activo ? "ACTIVO" : "INACTIVO"} dominio="recurso" />
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        disabled={revisandoId === bus.id}
                        className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "relative z-10")}
                        aria-label={`Más acciones del bus ${nombreBus(bus)}`}
                      >
                        {revisandoId === bus.id ? <Spinner size="sm" /> : <DotsThree aria-hidden />}
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => abrirEditar(bus)}>
                          <PencilSimple aria-hidden />
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => alternarActivo(bus)}
                          className={bus.activo ? "text-destructive-text focus:text-destructive-text" : undefined}
                        >
                          {bus.activo ? <Prohibit aria-hidden /> : <ArrowCounterClockwise aria-hidden />}
                          {bus.activo ? "Desactivar bus" : "Reactivar bus"}
                        </DropdownMenuItem>
                        <DropdownMenuItem variant="destructive" onClick={() => pedirEliminar(bus)}>
                          <Trash aria-hidden />
                          Eliminar bus
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
            )}
          />
          <PaginacionTabla pagina={pagina} paginas={paginas} onCambio={ir} />
        </Card>
      )}

      <Dialog open={isModalOpen} onOpenChange={(abierto) => !isPending && setIsModalOpen(abierto)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editando ? "Editar bus" : "Registrar bus"}</DialogTitle>
            {editando && (
              <DialogDescription>
                Los viajes ya programados conservan la unidad, el chofer y los asientos con que se crearon.
              </DialogDescription>
            )}
          </DialogHeader>

          {/* onSubmit (no `action`): React no reinicia el formulario si hay error. */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              guardar(new FormData(e.currentTarget));
            }}
            noValidate
            className="flex flex-col gap-6"
          >
            <div className="grid gap-4">
              {/* El error de cada campo con componente propio se ve bajo su campo. */}
              {formError && !(errorCampo && CAMPOS_CON_ERROR_PROPIO.includes(errorCampo)) && <AvisoError>{formError}</AvisoError>}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Campo
                  id={`${uid}-unidad`}
                  name="numero_unidad"
                  label="Unidad"
                  maxLength={40}
                  placeholder="Ej. Unidad 12"
                  required
                  enterKeyHint="next"
                  value={unidad}
                  onChange={(v) => {
                    setUnidad(v);
                    limpiarError("unidad");
                  }}
                  error={errorCampo === "unidad" ? formError : null}
                />
                <Campo
                  id={`${uid}-placa`}
                  name="placa"
                  label="Placa"
                  opcional
                  mayusculas
                  maxLength={12}
                  placeholder="Ej. AB123CD"
                  enterKeyHint="next"
                  value={placa}
                  onChange={(v) => {
                    setPlaca(v);
                    limpiarError("placa");
                  }}
                  error={errorCampo === "placa" ? formError : null}
                />
              </div>

              <Campo
                id={`${uid}-asientos`}
                name="asientos"
                label="Asientos"
                inputMode="numeric"
                maxLength={String(ASIENTOS_MAX).length}
                placeholder="Ej. 42"
                required
                enterKeyHint="next"
                value={asientos}
                onChange={(v) => {
                  setAsientos(v.replace(/\D/g, ""));
                  limpiarError("asientos");
                }}
                error={errorCampo === "asientos" ? formError : null}
                ayuda={`Los que se venden en cada viaje de este bus (1 a ${ASIENTOS_MAX}).`}
              />

              <fieldset className="grid gap-2">
                <legend className="text-[13px] font-medium text-foreground">Tipo de unidad</legend>
                <div role="radiogroup" aria-label="Tipo de unidad" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {TIPOS_UNIDAD.map((tipo) => {
                    const seleccionado = tipoUnidad === tipo;
                    return (
                      <button
                        key={tipo}
                        type="button"
                        role="radio"
                        aria-checked={seleccionado}
                        onClick={() => {
                          setTipoUnidad(tipo);
                          limpiarError("tipo_unidad");
                        }}
                        className={cn(
                          "min-h-10 rounded-md border px-3 py-2 text-center text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          seleccionado
                            ? "border-primary bg-primary text-primary-foreground font-semibold"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {ETIQUETA_TIPO_UNIDAD[tipo]}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset className="grid gap-2">
                <legend className="text-[13px] font-medium text-foreground">Amenidades a bordo (opcional)</legend>
                <div className="flex flex-wrap gap-2">
                  {AMENIDADES_BUS.map((amenidad) => {
                    const activa = amenidades.includes(amenidad);
                    return (
                      <button
                        key={amenidad}
                        type="button"
                        aria-pressed={activa}
                        onClick={() => alternarAmenidad(amenidad)}
                        className={cn(
                          "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          activa
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        )}
                      >
                        {activa && <Check className="size-3.5 shrink-0" weight="bold" aria-hidden />}
                        {ETIQUETA_AMENIDAD_BUS[amenidad]}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[13px] text-muted-foreground">
                  Los pasajeros las ven al comparar salidas y pueden filtrar por ellas.
                </p>
              </fieldset>

              <Campo
                id={`${uid}-politica_equipaje`}
                name="politica_equipaje"
                label="Política de equipaje"
                opcional
                maxLength={POLITICA_EQUIPAJE_MAX}
                placeholder="Ej. 1 maleta de 20 kg + bolso de mano"
                enterKeyHint="next"
                value={politicaEquipaje}
                onChange={(v) => {
                  setPoliticaEquipaje(v);
                  limpiarError("politica_equipaje");
                }}
                error={errorCampo === "politica_equipaje" ? formError : null}
                ayuda="Se muestra de forma breve en los resultados de búsqueda (máx. 160 caracteres)."
              />

              <fieldset className="grid gap-4">
                <legend className="mb-2 text-[13px] font-medium text-foreground">Chofer asignado (opcional)</legend>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="grid content-start gap-2">
                    <Label htmlFor={`${uid}-chofer`}>Nombre</Label>
                    <Input
                      id={`${uid}-chofer`}
                      name="chofer_nombre"
                      autoComplete="off"
                      autoCapitalize="words"
                      maxLength={80}
                      value={chofer}
                      onChange={(e) => {
                        setChofer(e.target.value);
                        limpiarError("chofer");
                      }}
                      aria-invalid={invalido("chofer")}
                    />
                  </div>
                  <TelefonoField
                    id={`${uid}-telefono`}
                    name="chofer_telefono"
                    label="Teléfono"
                    value={telefono}
                    onChange={(v) => {
                      setTelefono(v);
                      limpiarError("telefono");
                    }}
                    error={errorCampo === "telefono" ? formError : null}
                  />
                </div>
                <p className="flex items-start gap-2 text-[13px] text-muted-foreground">
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
                  Al programar un viaje puedes poner otro chofer solo para esa salida.
                </p>
              </fieldset>

              <div className="flex items-center justify-between gap-4 rounded-md bg-surface p-4">
                <div className="flex flex-col gap-0.5">
                  <Label htmlFor={`${uid}-activo`}>Bus activo</Label>
                  <p className="text-[13px] text-muted-foreground">Solo los activos se pueden elegir al programar viajes.</p>
                </div>
                <Switch id={`${uid}-activo`} checked={activo} onCheckedChange={setActivo} />
              </div>
            </div>

            {/* Móvil: la tarjeta no lleva menú, las acciones del bus viven en la hoja. */}
            {editando && (
              <div className="flex flex-col gap-2 md:hidden">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => {
                    setIsModalOpen(false);
                    alternarActivo(editando);
                  }}
                >
                  {editando.activo ? <Prohibit aria-hidden /> : <ArrowCounterClockwise aria-hidden />}
                  {editando.activo ? "Desactivar bus" : "Reactivar bus"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive-text hover:text-destructive-text"
                  disabled={isPending}
                  onClick={() => {
                    setIsModalOpen(false);
                    pedirEliminar(editando);
                  }}
                >
                  <Trash aria-hidden />
                  Eliminar bus
                </Button>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={isPending}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending} aria-busy={isPending || undefined}>
                {isPending && <Spinner size="sm" aria-hidden />}
                {isPending ? "Guardando…" : editando ? "Guardar bus" : "Registrar bus"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={desactivar !== null}
        onOpenChange={(abierto) => !abierto && setDesactivar(null)}
        tono="destructive"
        titulo={desactivar ? `¿Desactivar el bus ${nombreBus(desactivar.bus)}?` : "¿Desactivar el bus?"}
        impacto={
          desactivar
            ? [
                plural(
                  desactivar.programados,
                  "Tiene 1 viaje programado: seguirá en pie con este bus. Edítalo en Viajes si cambia la unidad.",
                  "Tiene {n} viajes programados: seguirán en pie con este bus. Edítalos en Viajes si cambia la unidad."
                ),
                "No podrás elegirlo al programar viajes nuevos hasta reactivarlo.",
              ]
            : []
        }
        verbo="Desactivar bus"
        verboCargando="Desactivando…"
        onConfirm={confirmarDesactivar}
      />

      <ConfirmDialog
        open={eliminar !== null}
        onOpenChange={(abierto) => !abierto && setEliminar(null)}
        tono="destructive"
        titulo={eliminar ? `¿Eliminar el bus ${nombreBus(eliminar)}?` : "¿Eliminar el bus?"}
        impacto={["No tiene viajes registrados: se borra de la lista y no se puede deshacer."]}
        verbo="Eliminar bus"
        verboCargando="Eliminando…"
        onConfirm={confirmarEliminar}
      />
    </div>
  );
}
