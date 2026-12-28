"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UsersThreeIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Campo, CedulaField, TelefonoField } from "@/components/campos";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import {
  eliminarPasajeroFrecuenteAction,
  guardarPasajeroFrecuenteAction,
  type CamposErrorFrecuente,
} from "@/app/(sitio)/cuenta/configuracion/acciones-frecuentes";
import { avisarError, avisarExito } from "@/lib/avisos";
import type { PasajeroFrecuente } from "@/lib/pasajero/frecuentes";
import {
  CEDULA_ERROR,
  LETRAS_PASAJERO,
  TELEFONO_ERROR,
  cedulaValida,
  formatCedula,
  formatTelefono,
  normalizarCedula,
  telefonoValido,
} from "@/lib/ve";
import estilos from "./configuracion.module.css";

interface Props {
  inicial: PasajeroFrecuente[];
}

export function PasajerosFrecuentes({ inicial }: Props) {
  const router = useRouter();
  const [items, setItems] = useState<PasajeroFrecuente[]>(inicial);

  // Estado del diálogo de agregar / editar
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [cedula, setCedula] = useState("");
  const [telefono, setTelefono] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const [errores, setErrores] = useState<CamposErrorFrecuente>({});
  const [errorForm, setErrorForm] = useState<string | null>(null);
  const [guardando, empezarGuardar] = useTransition();

  // Estado del diálogo de confirmación de eliminación
  const [porEliminar, setPorEliminar] = useState<PasajeroFrecuente | null>(null);
  const [eliminando, empezarEliminar] = useTransition();

  const abrirNuevo = () => {
    setEditandoId(null);
    setNombre("");
    setCedula("");
    setTelefono("");
    setEtiqueta("");
    setErrores({});
    setErrorForm(null);
    setDialogoAbierto(true);
  };

  const abrirEditar = (item: PasajeroFrecuente) => {
    setEditandoId(item.id);
    setNombre(item.nombre);
    setCedula(item.cedula);
    setTelefono(item.telefono ?? "");
    setEtiqueta(item.etiqueta ?? "");
    setErrores({});
    setErrorForm(null);
    setDialogoAbierto(true);
  };

  const cerrarDialogo = () => {
    if (guardando) return;
    setDialogoAbierto(false);
    setErrorForm(null);
    setErrores({});
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (guardando) return;

    const nombreLimpio = nombre.trim().replace(/\s+/g, " ");
    const telefonoLimpio = telefono.trim();
    const etiquetaLimpia = etiqueta.trim().replace(/\s+/g, " ");

    const faltas: CamposErrorFrecuente = {};
    if (nombreLimpio.length < 2 || nombreLimpio.length > 100) {
      faltas.nombre = "Escribe el nombre y apellido (entre 2 y 100 caracteres).";
    }
    if (!cedulaValida(cedula)) {
      faltas.cedula = CEDULA_ERROR;
    }
    if (telefonoLimpio && !telefonoValido(telefonoLimpio)) {
      faltas.telefono = TELEFONO_ERROR;
    }
    if (etiquetaLimpia.length > 40) {
      faltas.etiqueta = "Usa una etiqueta corta (máximo 40 caracteres).";
    }

    setErrores(faltas);
    setErrorForm(null);
    if (Object.keys(faltas).length > 0) return;

    empezarGuardar(async () => {
      try {
        const res = await guardarPasajeroFrecuenteAction({
          id: editandoId,
          nombre: nombreLimpio,
          cedula,
          telefono: telefonoLimpio || null,
          etiqueta: etiquetaLimpia || null,
        });
        if (!res.ok) {
          setErrorForm(res.error);
          if (res.campos) setErrores(res.campos);
          return;
        }
        const guardado = res.item;
        const cedNorm = normalizarCedula(guardado.cedula);
        setItems((prev) => {
          const restantes = prev.filter(
            (x) => x.id !== guardado.id && (!cedNorm || normalizarCedula(x.cedula) !== cedNorm)
          );
          return [guardado, ...restantes];
        });
        setDialogoAbierto(false);
        avisarExito(editandoId ? "Pasajero actualizado." : "Pasajero guardado.");
        router.refresh();
      } catch {
        setErrorForm("No pudimos guardar el pasajero. Revisa tu conexión e intenta de nuevo.");
      }
    });
  };

  const confirmarEliminar = () => {
    if (!porEliminar || eliminando) return;
    const objetivo = porEliminar;
    empezarEliminar(async () => {
      try {
        const res = await eliminarPasajeroFrecuenteAction(objetivo.id);
        if (!res.ok) {
          avisarError(res.error);
          return;
        }
        setItems((prev) => prev.filter((x) => x.id !== objetivo.id));
        setPorEliminar(null);
        avisarExito("Pasajero eliminado.");
        router.refresh();
      } catch {
        avisarError("No pudimos eliminar el pasajero. Revisa tu conexión e intenta de nuevo.");
      }
    });
  };

  return (
    <section className={estilos.seccion} aria-labelledby="frecuentes-titulo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className={estilos.seccionCab}>
          <h2 id="frecuentes-titulo">Pasajeros frecuentes</h2>
          <p>
            Guarda a quienes viajan contigo para rellenar sus datos con un toque al comprar boletos o
            paquetes.
          </p>
        </div>
        {items.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={abrirNuevo} className="shrink-0">
            <PlusIcon aria-hidden weight="bold" />
            Agregar pasajero
          </Button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-accent-strong"
            >
              <UsersThreeIcon className="size-5" weight="regular" />
            </span>
            <div className="min-w-0">
              <p className="text-[15px] font-semibold text-foreground">
                Todavía no tienes pasajeros guardados
              </p>
              <p className="mt-0.5 text-[14px] text-muted-foreground">
                Agrega a familiares o acompañantes para completar tus compras en segundos.
              </p>
            </div>
          </div>
          <Button type="button" variant="outline" size="default" onClick={abrirNuevo} className="shrink-0">
            <PlusIcon aria-hidden weight="bold" />
            Agregar pasajero
          </Button>
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col divide-y divide-border p-0">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-[16px] font-semibold text-foreground">
                    {item.nombre}
                  </span>
                  {item.etiqueta && (
                    <span className="inline-flex items-center rounded-full bg-accent-light px-2.5 py-0.5 text-[12px] font-semibold text-accent-strong">
                      {item.etiqueta}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-[14px] text-muted-foreground tabular-nums">
                  {formatCedula(item.cedula)}
                  {item.telefono ? ` · ${formatTelefono(item.telefono)}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => abrirEditar(item)}
                  aria-label={`Editar a ${item.nombre}`}
                >
                  <PencilSimpleIcon aria-hidden weight="regular" />
                  Editar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPorEliminar(item)}
                  aria-label={`Eliminar a ${item.nombre}`}
                  className="text-muted-foreground hover:text-destructive-text"
                >
                  <TrashIcon aria-hidden weight="regular" />
                  <span className="sr-only sm:not-sr-only">Eliminar</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Diálogo para crear o editar un pasajero frecuente */}
      <Dialog open={dialogoAbierto} onOpenChange={(a) => (a ? setDialogoAbierto(true) : cerrarDialogo())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editandoId ? "Editar pasajero frecuente" : "Agregar pasajero frecuente"}</DialogTitle>
            <DialogDescription>
              Aparecerá como sugerencia de un toque cuando compres boletos o paquetes turísticos.
            </DialogDescription>
          </DialogHeader>

          <form id="form-pasajero-frecuente" onSubmit={enviar} noValidate className="flex flex-col gap-4">
            {errorForm && (
              <Alert variant="destructive" aria-live="polite">
                <WarningCircleIcon weight="fill" aria-hidden />
                <AlertTitle>No pudimos guardar</AlertTitle>
                <AlertDescription>{errorForm}</AlertDescription>
              </Alert>
            )}

            <Campo
              id="frec-nombre"
              label="Nombre y apellido"
              placeholder="Ej. María Pérez"
              value={nombre}
              onChange={(v) => {
                setNombre(v);
                setErrores((p) => ({ ...p, nombre: undefined }));
              }}
              error={errores.nombre}
              autoCapitalize="words"
              maxLength={100}
              enterKeyHint="next"
              disabled={guardando}
              required
            />

            <CedulaField
              id="frec-cedula"
              label="Cédula"
              value={cedula}
              onChange={(v) => {
                setCedula(v);
                setErrores((p) => ({ ...p, cedula: undefined }));
              }}
              letras={LETRAS_PASAJERO}
              error={errores.cedula}
              enterKeyHint="next"
              disabled={guardando}
              required
            />

            <TelefonoField
              id="frec-telefono"
              label="Teléfono"
              opcional
              value={telefono}
              onChange={(v) => {
                setTelefono(v);
                setErrores((p) => ({ ...p, telefono: undefined }));
              }}
              error={errores.telefono}
              enterKeyHint="next"
              disabled={guardando}
            />

            <Campo
              id="frec-etiqueta"
              label="Etiqueta"
              opcional
              placeholder="Ej. Mamá, Esposo, Trabajo"
              ayuda="Te ayuda a identificarlo rápido en el checkout."
              value={etiqueta}
              onChange={(v) => {
                setEtiqueta(v);
                setErrores((p) => ({ ...p, etiqueta: undefined }));
              }}
              error={errores.etiqueta}
              maxLength={40}
              enterKeyHint="done"
              disabled={guardando}
            />
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={cerrarDialogo} disabled={guardando}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="form-pasajero-frecuente"
              size="lg"
              disabled={guardando}
              aria-busy={guardando || undefined}
            >
              {guardando && <Spinner size="sm" aria-hidden />}
              {guardando ? "Guardando…" : editandoId ? "Guardar cambios" : "Guardar pasajero"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación de eliminación */}
      <Dialog open={porEliminar !== null} onOpenChange={(a) => (!a && !eliminando ? setPorEliminar(null) : undefined)}>
        <DialogContent tamano="confirmar">
          <DialogHeader>
            <DialogTitle>¿Eliminar a {porEliminar?.nombre}?</DialogTitle>
            <DialogDescription>
              Dejará de aparecer como sugerencia rápida al comprar. Tus boletos y reservas anteriores no
              se modifican.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => setPorEliminar(null)}
              disabled={eliminando}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="lg"
              onClick={confirmarEliminar}
              disabled={eliminando}
              aria-busy={eliminando || undefined}
            >
              {eliminando && <Spinner size="sm" aria-hidden />}
              {eliminando ? "Eliminando…" : "Eliminar"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
