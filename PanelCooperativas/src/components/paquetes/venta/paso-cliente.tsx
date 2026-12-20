"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { CaretDown, CaretUp, Users } from "@phosphor-icons/react";
import { CedulaField, TelefonoField } from "@/components/campos";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { LIMITES_PAQUETE, type AcompanantePaquete } from "@/lib/types/paquetes";
import { LETRAS_PASAJERO } from "@/lib/ve";
import {
  erroresNotasPaquete,
  erroresTitularPaquete,
  type DatosTitularPaquete,
} from "./tipos";

export const ID_FORM_CLIENTE_PAQUETE = "venta-paquete-cliente";

export function PasoClientePaquete({
  cantidadPersonas,
  titular,
  acompanantes,
  notas,
  intento,
  focoToken,
  bloqueado,
  onEditarTitular,
  onEditarAcompanante,
  onEditarNotas,
  onEnviar,
}: {
  cantidadPersonas: number;
  titular: DatosTitularPaquete;
  acompanantes: AcompanantePaquete[];
  notas: string;
  intento: boolean;
  focoToken: number;
  bloqueado: boolean;
  onEditarTitular: (campo: keyof DatosTitularPaquete, valor: string) => void;
  onEditarAcompanante: (indice: number, campo: "nombre" | "cedula", valor: string) => void;
  onEditarNotas: (valor: string) => void;
  onEnviar: () => void;
}) {
  const uid = useId();
  const maxAcompanantes = Math.max(0, cantidadPersonas - 1);
  const tieneDatosAcompanantes = acompanantes.some(
    (a) => a.nombre.trim().length > 0 || (a.cedula ?? "").trim().length > 0
  );
  const [mostrarAcompanantes, setMostrarAcompanantes] = useState(tieneDatosAcompanantes);

  const errTitular = erroresTitularPaquete(titular);
  const errNotas = erroresNotasPaquete(notas);

  const mostrarErrNombre = intento ? errTitular.nombre : null;
  const mostrarErrCedula = intento ? errTitular.cedula : null;
  const mostrarErrTelefono = intento ? errTitular.telefono : null;
  const mostrarErrNotas = intento ? errNotas : null;

  useEffect(() => {
    if (focoToken === 0) return;
    const primero = errTitular.nombre
      ? `${uid}-nombre`
      : errTitular.cedula
        ? `${uid}-cedula`
        : errTitular.telefono
          ? `${uid}-telefono`
          : errNotas
            ? `${uid}-notas`
            : null;
    if (primero) document.getElementById(primero)?.focus();
    // Solo enfoca cuando se incrementa focoToken tras intentar continuar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoToken]);

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    if (!bloqueado) onEnviar();
  };

  return (
    <form
      id={ID_FORM_CLIENTE_PAQUETE}
      onSubmit={alEnviar}
      noValidate
      className="flex flex-col gap-5"
    >
      {/* Titular */}
      <Card>
        <CardHeader>
          <CardTitle>Datos del titular</CardTitle>
          <CardDescription>
            Persona responsable de la reserva y contacto principal.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor={`${uid}-nombre`}>Nombre y apellido</FieldLabel>
              <Input
                id={`${uid}-nombre`}
                type="text"
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="next"
                placeholder="Ej. María Pérez"
                value={titular.nombre}
                onChange={(e) => onEditarTitular("nombre", e.target.value)}
                maxLength={120}
                disabled={bloqueado}
                required
                aria-invalid={mostrarErrNombre ? true : undefined}
              />
              {mostrarErrNombre && <FieldError>{mostrarErrNombre}</FieldError>}
            </Field>

            <CedulaField
              id={`${uid}-cedula`}
              label="Cédula"
              value={titular.cedula}
              onChange={(v) => onEditarTitular("cedula", v)}
              error={mostrarErrCedula}
              letras={LETRAS_PASAJERO}
              enterKeyHint="next"
              disabled={bloqueado}
              required
            />

            <TelefonoField
              id={`${uid}-telefono`}
              label="Teléfono"
              value={titular.telefono}
              onChange={(v) => onEditarTitular("telefono", v)}
              error={mostrarErrTelefono}
              ayuda="Para enviar el resumen de la reserva por WhatsApp."
              autoComplete="tel"
              enterKeyHint={maxAcompanantes > 0 ? "next" : "done"}
              disabled={bloqueado}
              required
            />
          </FieldGroup>
        </CardContent>
      </Card>

      {/* Acompañantes opcionales */}
      {maxAcompanantes > 0 && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2">
                <Users className="size-5 text-muted-foreground" aria-hidden />
                Acompañantes (opcional)
              </CardTitle>
              <CardDescription>
                Puedes anotar hasta {maxAcompanantes}{" "}
                {maxAcompanantes === 1 ? "acompañante" : "acompañantes"} ahora o después.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="default"
              aria-expanded={mostrarAcompanantes}
              onClick={() => setMostrarAcompanantes((v) => !v)}
              disabled={bloqueado}
            >
              {mostrarAcompanantes ? "Ocultar" : "Agregar"}
              {mostrarAcompanantes ? (
                <CaretUp aria-hidden />
              ) : (
                <CaretDown aria-hidden />
              )}
            </Button>
          </CardHeader>

          {mostrarAcompanantes && (
            <CardContent className="flex flex-col gap-4">
              {Array.from({ length: maxAcompanantes }, (_, idx) => {
                const actual = acompanantes[idx] ?? { nombre: "", cedula: "" };
                return (
                  <div
                    key={idx}
                    className="flex flex-col gap-4 rounded-md bg-surface p-4"
                  >
                    <p className="text-[13px] font-semibold text-muted-foreground">
                      Acompañante {idx + 1}
                    </p>
                    <FieldGroup className="gap-4">
                      <Field>
                        <FieldLabel htmlFor={`${uid}-ac-nombre-${idx}`}>
                          Nombre y apellido
                        </FieldLabel>
                        <Input
                          id={`${uid}-ac-nombre-${idx}`}
                          type="text"
                          autoCapitalize="words"
                          enterKeyHint="next"
                          placeholder="Ej. Carlos Gómez"
                          value={actual.nombre}
                          onChange={(e) =>
                            onEditarAcompanante(idx, "nombre", e.target.value)
                          }
                          maxLength={120}
                          disabled={bloqueado}
                        />
                      </Field>
                      <CedulaField
                        id={`${uid}-ac-cedula-${idx}`}
                        label="Cédula"
                        opcional
                        value={actual.cedula ?? ""}
                        onChange={(v) => onEditarAcompanante(idx, "cedula", v)}
                        letras={LETRAS_PASAJERO}
                        enterKeyHint="next"
                        disabled={bloqueado}
                      />
                    </FieldGroup>
                  </div>
                );
              })}
            </CardContent>
          )}
        </Card>
      )}

      {/* Notas opcionales */}
      <Card>
        <CardHeader>
          <CardTitle>Notas (opcional)</CardTitle>
          <CardDescription>
            Preferencias, alergias, punto de recogida u observaciones internas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${uid}-notas`}>Observaciones</FieldLabel>
              <Textarea
                id={`${uid}-notas`}
                value={notas}
                onChange={(e) => onEditarNotas(e.target.value)}
                placeholder="Ej. Prefiere asiento cerca de la ventana"
                rows={3}
                maxLength={LIMITES_PAQUETE.MAX_NOTAS_RESERVA}
                disabled={bloqueado}
                aria-invalid={mostrarErrNotas ? true : undefined}
                enterKeyHint="done"
              />
              {mostrarErrNotas ? (
                <FieldError>{mostrarErrNotas}</FieldError>
              ) : (
                <FieldDescription>
                  {notas.length}/{LIMITES_PAQUETE.MAX_NOTAS_RESERVA} caracteres.
                </FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>
    </form>
  );
}
