"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { ArrowDown, ArrowUp, ListChecks, Plus, Trash } from "@phosphor-icons/react";
import { guardarPaquete } from "@/app/cooperativas/(panel)/paquetes/actions";
import { AvisoError } from "@/components/aviso-error";
import { BarraAccionFija } from "@/components/barra-accion-fija";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { avisarError, avisarExito } from "@/lib/avisos";
import { validarPaqueteInput } from "@/lib/paquetes/validacion";
import {
  LIMITES_PAQUETE,
  type GuardarPaqueteInput,
  type ItemItinerario,
  type Paquete,
} from "@/lib/types/paquetes";
import { MSG_SIN_CONEXION, estaSinConexion } from "./helpers";

interface BloqueEditable {
  clave: string;
  dia: string;
  titulo: string;
  detalle: string;
}

function crearBloque(dia: number, titulo = "", detalle = ""): BloqueEditable {
  return {
    clave: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
    dia: String(Math.max(1, dia)),
    titulo,
    detalle,
  };
}

function aBloques(items: ItemItinerario[]): BloqueEditable[] {
  return items.map((item, idx) => ({
    clave: `inicial-${idx}-${item.dia}`,
    dia: String(item.dia),
    titulo: item.titulo,
    detalle: item.detalle,
  }));
}

export function TabItinerario({
  paquete,
  esAdmin,
  onActualizado,
}: {
  paquete: Paquete;
  esAdmin: boolean;
  onActualizado(paquete: Paquete): void;
}) {
  const uid = useId();
  const [guardando, startTransition] = useTransition();
  const [bloques, setBloques] = useState<BloqueEditable[]>(() => aBloques(paquete.itinerario));
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [erroresPorClave, setErroresPorClave] = useState<Record<string, { dia?: string; titulo?: string }>>({});

  const puedeAgregar = esAdmin && bloques.length < LIMITES_PAQUETE.MAX_ITINERARIO && !guardando;

  const agregar = () => {
    if (!puedeAgregar) return;
    const ultimo = bloques[bloques.length - 1];
    const diaBase = ultimo ? Math.min(LIMITES_PAQUETE.MAX_DIAS, Math.max(1, Number.parseInt(ultimo.dia, 10) || 1)) : 1;
    const siguienteDia =
      paquete.tipo_duracion === "FULL_DAY"
        ? 1
        : Math.min(paquete.duracion_dias || LIMITES_PAQUETE.MAX_DIAS, diaBase);
    setBloques((prev) => [...prev, crearBloque(siguienteDia)]);
    setErrorGeneral(null);
  };

  const actualizar = (clave: string, campo: "dia" | "titulo" | "detalle", valor: string) => {
    setBloques((prev) =>
      prev.map((b) =>
        b.clave === clave
          ? {
              ...b,
              [campo]: campo === "dia" ? valor.replace(/\D/g, "").slice(0, 2) : valor,
            }
          : b
      )
    );
    if (erroresPorClave[clave]?.[campo as "dia" | "titulo"]) {
      setErroresPorClave((prev) => ({
        ...prev,
        [clave]: { ...prev[clave], [campo]: undefined },
      }));
    }
  };

  const mover = (indice: number, delta: -1 | 1) => {
    const destino = indice + delta;
    if (destino < 0 || destino >= bloques.length) return;
    setBloques((prev) => {
      const copia = [...prev];
      const [item] = copia.splice(indice, 1);
      copia.splice(destino, 0, item);
      return copia;
    });
  };

  const quitar = (clave: string) => {
    setBloques((prev) => prev.filter((b) => b.clave !== clave));
    setErroresPorClave((prev) => {
      const next = { ...prev };
      delete next[clave];
      return next;
    });
  };

  const manejarEnvio = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!esAdmin || guardando) return;
    setErrorGeneral(null);

    const nuevosErrores: Record<string, { dia?: string; titulo?: string }> = {};
    const itinerarioNormalizado: ItemItinerario[] = [];

    for (const b of bloques) {
      const err: { dia?: string; titulo?: string } = {};
      const diaNum = Number.parseInt(b.dia, 10);
      if (!Number.isInteger(diaNum) || diaNum < 1 || diaNum > LIMITES_PAQUETE.MAX_DIAS) {
        err.dia = `Día entre 1 y ${LIMITES_PAQUETE.MAX_DIAS}.`;
      }
      if (!b.titulo.trim()) {
        err.titulo = "Escribe el título de esta actividad.";
      }
      if (err.dia || err.titulo) {
        nuevosErrores[b.clave] = err;
      } else {
        itinerarioNormalizado.push({
          dia: diaNum,
          titulo: b.titulo.trim(),
          detalle: b.detalle.trim(),
        });
      }
    }

    if (Object.keys(nuevosErrores).length > 0) {
      setErroresPorClave(nuevosErrores);
      avisarError("Revisa las actividades marcadas antes de guardar.");
      return;
    }

    const payload: GuardarPaqueteInput = {
      id: paquete.id,
      titulo: paquete.titulo,
      descripcion_corta: paquete.descripcion_corta,
      descripcion: paquete.descripcion,
      estado_destino: paquete.estado_destino,
      ciudad_destino: paquete.ciudad_destino,
      ciudad_salida: paquete.ciudad_salida,
      punto_encuentro: paquete.punto_encuentro,
      tipo_duracion: paquete.tipo_duracion,
      duracion_dias: paquete.duracion_dias,
      duracion_noches: paquete.duracion_noches,
      precio_usd: paquete.precio_usd,
      incluye: paquete.incluye,
      no_incluye: paquete.no_incluye,
      itinerario: itinerarioNormalizado,
      recomendaciones: paquete.recomendaciones,
      politica_cancelacion: paquete.politica_cancelacion,
      fotos: paquete.fotos,
    };

    const validacion = validarPaqueteInput(payload);
    if (!validacion.valido) {
      setErrorGeneral(validacion.errores.itinerario ?? "Revisa el itinerario antes de guardar.");
      return;
    }

    if (estaSinConexion()) {
      setErrorGeneral(MSG_SIN_CONEXION);
      return;
    }

    setErroresPorClave({});
    startTransition(async () => {
      const res = await guardarPaquete(payload);
      if (!res.success) {
        setErrorGeneral(res.error);
        return;
      }
      onActualizado(res.data);
      setBloques(aBloques(res.data.itinerario));
      avisarExito("Itinerario guardado.");
    });
  };

  if (!esAdmin) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Itinerario</CardTitle>
          <CardDescription>Plan de actividades programado para este paquete.</CardDescription>
        </CardHeader>
        <CardContent>
          {paquete.itinerario.length === 0 ? (
            <EmptyState
              compacto
              icon={ListChecks}
              tono="neutral"
              title="Sin itinerario cargado"
              description="La agencia aún no ha detallado las actividades día por día."
            />
          ) : (
            <ol className="flex flex-col gap-3">
              {paquete.itinerario.map((item, idx) => (
                <li
                  key={`${item.dia}-${idx}`}
                  className="flex flex-col gap-1 rounded-xl bg-surface p-4"
                >
                  <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                    Día {item.dia}
                  </span>
                  <span className="text-[15px] font-semibold text-foreground">{item.titulo}</span>
                  {item.detalle && (
                    <p className="text-[15px] text-muted-foreground">{item.detalle}</p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={manejarEnvio} noValidate className="flex flex-col gap-6">
      {errorGeneral && <AvisoError>{errorGeneral}</AvisoError>}

      <Card>
        <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <CardTitle>Itinerario</CardTitle>
            <CardDescription>
              Organiza las actividades en orden ({bloques.length} / {LIMITES_PAQUETE.MAX_ITINERARIO}
              ).
            </CardDescription>
          </div>
          {bloques.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={!puedeAgregar}
              onClick={agregar}
              className="max-md:w-full"
            >
              <Plus aria-hidden />
              Agregar actividad
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {bloques.length === 0 ? (
            <EmptyState
              compacto
              icon={ListChecks}
              tono="sky"
              title="Aún no tienes actividades"
              description="Añade los pasos principales del recorrido para que el cliente sepa qué vivirá cada día."
              action={
                <Button type="button" variant="outline" size="lg" onClick={agregar}>
                  <Plus aria-hidden />
                  Agregar primera actividad
                </Button>
              }
            />
          ) : (
            <ol className="flex flex-col gap-4" aria-label="Actividades del itinerario">
              {bloques.map((bloque, indice) => {
                const err = erroresPorClave[bloque.clave];
                return (
                  <li
                    key={bloque.clave}
                    className="flex flex-col gap-4 rounded-xl bg-surface p-4 md:p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-muted-foreground tabular-nums">
                        Actividad {indice + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={indice === 0 || guardando}
                          aria-label={`Subir actividad ${indice + 1}`}
                          onClick={() => mover(indice, -1)}
                        >
                          <ArrowUp aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={indice === bloques.length - 1 || guardando}
                          aria-label={`Bajar actividad ${indice + 1}`}
                          onClick={() => mover(indice, 1)}
                        >
                          <ArrowDown aria-hidden />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={guardando}
                          aria-label={`Eliminar actividad ${indice + 1}`}
                          onClick={() => quitar(bloque.clave)}
                          className="text-muted-foreground hover:text-destructive-text"
                        >
                          <Trash aria-hidden />
                        </Button>
                      </div>
                    </div>

                    <FieldGroup className="gap-4">
                      <div className="grid gap-4 md:grid-cols-4">
                        <Field className="md:col-span-1">
                          <FieldLabel htmlFor={`${uid}-${bloque.clave}-dia`}>Día</FieldLabel>
                          <Input
                            id={`${uid}-${bloque.clave}-dia`}
                            type="text"
                            inputMode="numeric"
                            value={bloque.dia}
                            disabled={guardando}
                            placeholder="Ej. 1"
                            className="tabular-nums"
                            aria-invalid={err?.dia ? true : undefined}
                            onChange={(e) => actualizar(bloque.clave, "dia", e.target.value)}
                          />
                          {err?.dia && <FieldError>{err.dia}</FieldError>}
                        </Field>

                        <Field className="md:col-span-3">
                          <FieldLabel htmlFor={`${uid}-${bloque.clave}-titulo`}>Título</FieldLabel>
                          <Input
                            id={`${uid}-${bloque.clave}-titulo`}
                            value={bloque.titulo}
                            disabled={guardando}
                            maxLength={120}
                            placeholder="Ej. Salida desde el punto de encuentro"
                            aria-invalid={err?.titulo ? true : undefined}
                            onChange={(e) => actualizar(bloque.clave, "titulo", e.target.value)}
                          />
                          {err?.titulo && <FieldError>{err.titulo}</FieldError>}
                        </Field>
                      </div>

                      <Field>
                        <FieldLabel htmlFor={`${uid}-${bloque.clave}-detalle`}>
                          Detalle <span className="font-normal text-muted-foreground">(opcional)</span>
                        </FieldLabel>
                        <Textarea
                          id={`${uid}-${bloque.clave}-detalle`}
                          rows={2}
                          value={bloque.detalle}
                          disabled={guardando}
                          maxLength={600}
                          placeholder="Ej. Registro de pasajeros, breve charla de seguridad y embarque."
                          onChange={(e) => actualizar(bloque.clave, "detalle", e.target.value)}
                        />
                      </Field>
                    </FieldGroup>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      <BarraAccionFija
        resumen={
          <span className="tabular-nums">
            {bloques.length} {bloques.length === 1 ? "actividad" : "actividades"}
          </span>
        }
      >
        <Button type="submit" size="xl" disabled={guardando} aria-busy={guardando || undefined}>
          {guardando && <Spinner size="sm" aria-hidden />}
          {guardando ? "Guardando…" : "Guardar itinerario"}
        </Button>
      </BarraAccionFija>
    </form>
  );
}
