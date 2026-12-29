"use client";

// ─── Paso 1: Viajeros (titular, cantidad de personas, acompañantes y notas) ──

import { useId, useMemo, useState } from "react";
import {
  CalendarBlankIcon,
  MapPinIcon,
  MinusIcon,
  PlusIcon,
  StarIcon,
  StorefrontIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { AvisoError } from "@/components/aviso-error";
import { Campo, CedulaField, TelefonoField, hora12 } from "@/components/campos";
import { PerfilCompleto } from "@/components/pasajero/perfil-completo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { guardarPasajeroFrecuenteAction } from "@/app/(sitio)/cuenta/configuracion/acciones-frecuentes";
import { avisarError, avisarExito } from "@/lib/avisos";
import { formatUsd } from "@/lib/dinero";
import { formatFechaCalendario } from "@/lib/fechas";
import type { PasajeroFrecuente } from "@/lib/pasajero/frecuentes";
import type { SalidaPublicaParaCompra } from "@/lib/pasajero/paquetes";
import { LIMITES_PAQUETE, textoDuracionPaquete } from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import { LETRAS_PASAJERO, cedulaValida, normalizarCedula, telefonoValido } from "@/lib/ve";
import type { AcompananteEntrada } from "./tipos";

export const ID_FORM_VIAJEROS_PAQUETE = "form-viajeros-paquete";

export interface DatosTitular {
  nombre: string;
  cedula: string;
  telefono: string;
}

export function validarTitular(titular: DatosTitular): Partial<Record<keyof DatosTitular, string>> {
  const errores: Partial<Record<keyof DatosTitular, string>> = {};
  const nombre = titular.nombre.trim().replace(/\s+/g, " ");
  if (nombre.length < 3 || nombre.length > 120) {
    errores.nombre = "Escribe el nombre completo del titular (mínimo 3 letras).";
  }
  if (!cedulaValida(titular.cedula.trim())) {
    errores.cedula = "Escribe una cédula válida (ej. V-12345678).";
  }
  if (!telefonoValido(titular.telefono.trim())) {
    errores.telefono = "Escribe un teléfono válido de Venezuela (ej. 0414-1234567).";
  }
  return errores;
}

export function validarAcompanantes(acompanantes: AcompananteEntrada[]): Record<number, { nombre?: string; cedula?: string }> {
  const errores: Record<number, { nombre?: string; cedula?: string }> = {};
  acompanantes.forEach((a, i) => {
    const nombre = a.nombre.trim();
    const cedula = a.cedula.trim();
    if (!nombre && !cedula) return; // completamente opcional
    const err: { nombre?: string; cedula?: string } = {};
    if (nombre.length < 2) err.nombre = "Escribe el nombre del acompañante.";
    if (cedula && !cedulaValida(cedula)) err.cedula = "Cédula inválida (ej. V-12345678).";
    if (err.nombre || err.cedula) errores[i] = err;
  });
  return errores;
}

function rangoFechasSalida(fechaInicio: string, fechaFin: string): string {
  const ini = formatFechaCalendario(fechaInicio);
  if (!fechaFin || fechaFin === fechaInicio) return ini;
  return `${ini} – ${formatFechaCalendario(fechaFin)}`;
}

export function PasoViajeros({
  info,
  personas,
  maxPersonas,
  onCambiarPersonas,
  titular,
  onCambiarTitular,
  acompanantes,
  onCambiarAcompanante,
  notas,
  onCambiarNotas,
  intentado,
  errorGeneral,
  bloqueado,
  pidiendoPerfil,
  cedulaInicial,
  telefonoInicial,
  onPerfilListo,
  onSubmit,
  frecuentes,
  onFrecuenteGuardado,
  deshabilitarGuardarFrecuente = false,
}: {
  info: SalidaPublicaParaCompra;
  personas: number;
  maxPersonas: number;
  onCambiarPersonas: (n: number) => void;
  titular: DatosTitular;
  onCambiarTitular: (campo: keyof DatosTitular, valor: string) => void;
  acompanantes: AcompananteEntrada[];
  onCambiarAcompanante: (indice: number, campo: keyof AcompananteEntrada, valor: string) => void;
  notas: string;
  onCambiarNotas: (valor: string) => void;
  intentado: boolean;
  errorGeneral: string | null;
  bloqueado: boolean;
  pidiendoPerfil: boolean;
  cedulaInicial: string | null;
  telefonoInicial: string | null;
  onPerfilListo: () => void;
  onSubmit: () => void;
  frecuentes?: PasajeroFrecuente[];
  onFrecuenteGuardado?: (item: PasajeroFrecuente) => void;
  deshabilitarGuardarFrecuente?: boolean;
}) {
  const id = useId();
  const [localesGuardados, setLocalesGuardados] = useState<PasajeroFrecuente[]>([]);
  const [guardandoIndice, setGuardandoIndice] = useState<number | null>(null);

  const listaFrecuentes = useMemo(() => {
    const vistos = new Set<string>();
    const resultado: PasajeroFrecuente[] = [];
    for (const item of [...localesGuardados, ...(frecuentes ?? [])]) {
      const norm = normalizarCedula(item.cedula);
      if (!norm || vistos.has(norm)) continue;
      vistos.add(norm);
      resultado.push(item);
    }
    return resultado;
  }, [frecuentes, localesGuardados]);

  const cedulasFrecuentes = useMemo(() => {
    const set = new Set<string>();
    for (const f of listaFrecuentes) {
      const n = normalizarCedula(f.cedula);
      if (n) set.add(n);
    }
    return set;
  }, [listaFrecuentes]);

  const titularCedulaNorm = normalizarCedula(titular.cedula);

  const aplicarTitularFrecuente = (f: PasajeroFrecuente) => {
    onCambiarTitular("nombre", f.nombre);
    onCambiarTitular("cedula", f.cedula);
    if (f.telefono) {
      onCambiarTitular("telefono", f.telefono);
    }
  };

  const guardarAcompananteComoFrecuente = async (indice: number, acomp: AcompananteEntrada) => {
    if (guardandoIndice !== null || bloqueado || deshabilitarGuardarFrecuente) return;
    setGuardandoIndice(indice);
    try {
      const res = await guardarPasajeroFrecuenteAction({
        nombre: acomp.nombre,
        cedula: acomp.cedula,
      });
      if (!res.ok) {
        avisarError(res.error);
        return;
      }
      const guardado = res.item;
      const norm = normalizarCedula(guardado.cedula);
      setLocalesGuardados((prev) => [
        guardado,
        ...prev.filter((x) => x.id !== guardado.id && (!norm || normalizarCedula(x.cedula) !== norm)),
      ]);
      onFrecuenteGuardado?.(guardado);
      avisarExito("Guardado en tus pasajeros frecuentes.");
    } catch {
      avisarError("No pudimos guardar el pasajero frecuente. Intenta de nuevo.");
    } finally {
      setGuardandoIndice(null);
    }
  };

  const erroresTitular = intentado ? validarTitular(titular) : {};
  const erroresAcomp = intentado ? validarAcompanantes(acompanantes) : {};

  const fechaTexto = rangoFechasSalida(info.salida.fecha_inicio, info.salida.fecha_fin);
  const horaTexto = info.salida.hora_salida ? hora12(info.salida.hora_salida) : null;
  const duracion = textoDuracionPaquete(info.paquete);

  return (
    <div className="flex flex-col gap-5">
      {/* Resumen compacto del paquete y la salida */}
      <section aria-label="Resumen de la salida" className="rounded-xl bg-card p-5 shadow-card">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
                <StorefrontIcon aria-hidden className="size-4 shrink-0" />
                {info.agencia.nombre} · {duracion}
              </p>
              <h2 className="mt-0.5 text-[18px] leading-snug font-semibold text-foreground">{info.paquete.titulo}</h2>
            </div>
            <p className="shrink-0 text-right">
              <span className="text-[18px] font-bold text-foreground tabular-nums">
                {formatUsd(info.precio_efectivo_usd)}
              </span>
              <span className="block text-[12px] text-muted-foreground">por persona</span>
            </p>
          </div>

          <dl className="m-0 flex flex-col gap-1.5 border-t border-border pt-3 text-[14px] text-muted-foreground">
            <div className="flex items-center gap-2">
              <dt className="sr-only">Fecha</dt>
              <CalendarBlankIcon aria-hidden className="size-4 shrink-0 text-foreground" />
              <dd className="m-0 font-medium text-foreground">
                {fechaTexto}
                {horaTexto ? ` · ${horaTexto}` : ""}
              </dd>
            </div>
            {info.paquete.punto_encuentro && (
              <div className="flex items-start gap-2">
                <dt className="sr-only">Punto de encuentro</dt>
                <MapPinIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-foreground" />
                <dd className="m-0">{info.paquete.punto_encuentro}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      {errorGeneral && (
        <div aria-live="polite">
          <AvisoError>{errorGeneral}</AvisoError>
        </div>
      )}

      {pidiendoPerfil && (
        <Card className="p-5 py-5" role="region" aria-label="Completa tus datos para reservar">
          <PerfilCompleto cedulaInicial={cedulaInicial} telefonoInicial={telefonoInicial} onListo={onPerfilListo} />
        </Card>
      )}

      <form
        id={ID_FORM_VIAJEROS_PAQUETE}
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <fieldset disabled={bloqueado || pidiendoPerfil} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
          {/* Selector de cantidad de personas */}
          <section aria-labelledby={`${id}-personas-titulo`} className="rounded-xl bg-card p-5 shadow-card">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 id={`${id}-personas-titulo`} className="flex items-center gap-2 text-[16px] font-semibold text-foreground">
                  <UsersIcon aria-hidden className="size-5 text-accent-strong" />
                  ¿Cuántas personas viajan?
                </h3>
                <p className="mt-0.5 text-[13px] text-muted-foreground tabular-nums">
                  {info.salida.cupos_disponibles}{" "}
                  {info.salida.cupos_disponibles === 1 ? "cupo disponible" : "cupos disponibles"}
                </p>
              </div>
              <div className="flex items-center gap-2" role="group" aria-label="Cantidad de personas">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={bloqueado || pidiendoPerfil || personas <= 1}
                  onClick={() => onCambiarPersonas(Math.max(1, personas - 1))}
                  aria-label="Restar una persona"
                >
                  <MinusIcon aria-hidden weight="bold" />
                </Button>
                <span
                  aria-live="polite"
                  className="min-w-8 text-center text-[18px] font-bold text-foreground tabular-nums"
                >
                  {personas}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={bloqueado || pidiendoPerfil || personas >= maxPersonas}
                  onClick={() => onCambiarPersonas(Math.min(maxPersonas, personas + 1))}
                  aria-label="Sumar una persona"
                >
                  <PlusIcon aria-hidden weight="bold" />
                </Button>
              </div>
            </div>
          </section>

          {/* Datos del titular */}
          <section aria-labelledby={`${id}-titular-titulo`} className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card">
            <div>
              <h3 id={`${id}-titular-titulo`} className="text-[16px] font-semibold text-foreground">
                Titular de la reserva
              </h3>
              <p className="mt-0.5 text-[13px] text-muted-foreground">
                Usaremos estos datos para tu voucher y para que la agencia te contacte.
              </p>
            </div>

            {listaFrecuentes.length > 0 && (
              <div
                role="group"
                aria-label="Rellenar titular con un pasajero frecuente"
                className="flex flex-wrap gap-2"
              >
                {listaFrecuentes.map((f) => {
                  const norm = normalizarCedula(f.cedula);
                  const elegido = norm !== null && titularCedulaNorm === norm;
                  const etiquetaChip = f.etiqueta ? `${f.etiqueta} · ${f.nombre}` : f.nombre;
                  return (
                    <button
                      key={`titular-${f.id}`}
                      type="button"
                      aria-pressed={elegido}
                      disabled={bloqueado || pidiendoPerfil}
                      onClick={() => aplicarTitularFrecuente(f)}
                      className={cn(
                        "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong/30 disabled:cursor-not-allowed disabled:opacity-50",
                        elegido
                          ? "border-accent-strong bg-accent-light text-accent-strong"
                          : "border-border bg-card text-foreground hover:border-foreground"
                      )}
                    >
                      <StarIcon aria-hidden weight="fill" className="size-4 shrink-0 text-accent-strong" />
                      <span>{etiquetaChip}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <Campo
              id={`${id}-titular-nombre`}
              label="Nombre completo"
              value={titular.nombre}
              onChange={(v) => onCambiarTitular("nombre", v)}
              autoComplete="name"
              placeholder="Ej. María González"
              maxLength={120}
              error={erroresTitular.nombre ?? null}
              enterKeyHint="next"
              required
            />

            <CedulaField
              id={`${id}-titular-cedula`}
              label="Cédula"
              value={titular.cedula}
              onChange={(v) => onCambiarTitular("cedula", v)}
              letras={LETRAS_PASAJERO}
              error={erroresTitular.cedula ?? null}
              required
            />

            <TelefonoField
              id={`${id}-titular-telefono`}
              label="Teléfono de contacto"
              value={titular.telefono}
              onChange={(v) => onCambiarTitular("telefono", v)}
              error={erroresTitular.telefono ?? null}
              required
            />
          </section>

          {/* Acompañantes opcionales (solo cuando personas > 1) */}
          {personas > 1 && (
            <section aria-labelledby={`${id}-acomp-titulo`} className="flex flex-col gap-4 rounded-xl bg-card p-5 shadow-card">
              <div>
                <h3 id={`${id}-acomp-titulo`} className="text-[16px] font-semibold text-foreground">
                  Acompañantes <span className="font-normal text-muted-foreground">(opcional)</span>
                </h3>
                <p className="mt-0.5 text-[13px] text-muted-foreground">
                  Si ya sabes quiénes viajan contigo, puedes indicarlo aquí para agilizar la lista.
                </p>
              </div>

              <div className="flex flex-col gap-4">
                {acompanantes.map((acomp, i) => {
                  const err = erroresAcomp[i];
                  const acompCedulaNorm = normalizarCedula(acomp.cedula);
                  const usadasPorOtros = new Set<string>();
                  if (titularCedulaNorm) usadasPorOtros.add(titularCedulaNorm);
                  acompanantes.forEach((otro, j) => {
                    if (j === i) return;
                    const n = normalizarCedula(otro.cedula);
                    if (n) usadasPorOtros.add(n);
                  });
                  const disponibles = listaFrecuentes.filter((f) => {
                    const n = normalizarCedula(f.cedula);
                    return n !== null && !usadasPorOtros.has(n);
                  });
                  const puedeGuardar =
                    !deshabilitarGuardarFrecuente &&
                    !bloqueado &&
                    !pidiendoPerfil &&
                    acomp.nombre.trim().length >= 2 &&
                    acompCedulaNorm !== null &&
                    !cedulasFrecuentes.has(acompCedulaNorm);
                  const guardandoEste = guardandoIndice === i;

                  return (
                    <div
                      key={i}
                      className="flex flex-col gap-3 rounded-lg bg-surface p-4"
                    >
                      <p className="text-[13px] font-semibold text-foreground">Acompañante {i + 1}</p>

                      {disponibles.length > 0 && (
                        <div
                          role="group"
                          aria-label={`Rellenar acompañante ${i + 1} con un pasajero frecuente`}
                          className="flex flex-wrap gap-2"
                        >
                          {disponibles.map((f) => {
                            const norm = normalizarCedula(f.cedula);
                            const elegido = norm !== null && acompCedulaNorm === norm;
                            const etiquetaChip = f.etiqueta ? `${f.etiqueta} · ${f.nombre}` : f.nombre;
                            return (
                              <button
                                key={`acomp-${i}-${f.id}`}
                                type="button"
                                aria-pressed={elegido}
                                disabled={bloqueado || pidiendoPerfil}
                                onClick={() => {
                                  if (elegido) {
                                    onCambiarAcompanante(i, "nombre", "");
                                    onCambiarAcompanante(i, "cedula", "");
                                  } else {
                                    onCambiarAcompanante(i, "nombre", f.nombre);
                                    onCambiarAcompanante(i, "cedula", f.cedula);
                                  }
                                }}
                                className={cn(
                                  "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-strong/30 disabled:cursor-not-allowed disabled:opacity-50",
                                  elegido
                                    ? "border-accent-strong bg-accent-light text-accent-strong"
                                    : "border-border bg-card text-foreground hover:border-foreground"
                                )}
                              >
                                <StarIcon aria-hidden weight="fill" className="size-4 shrink-0 text-accent-strong" />
                                <span>{etiquetaChip}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <Campo
                        id={`${id}-acomp-nombre-${i}`}
                        label="Nombre completo"
                        value={acomp.nombre}
                        onChange={(v) => onCambiarAcompanante(i, "nombre", v)}
                        placeholder="Nombre y apellido"
                        maxLength={120}
                        error={err?.nombre ?? null}
                        enterKeyHint="next"
                      />
                      <CedulaField
                        id={`${id}-acomp-cedula-${i}`}
                        label="Cédula (opcional)"
                        value={acomp.cedula}
                        onChange={(v) => onCambiarAcompanante(i, "cedula", v)}
                        letras={LETRAS_PASAJERO}
                        error={err?.cedula ?? null}
                      />

                      {puedeGuardar && (
                        <div className="flex justify-start pt-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={guardandoIndice !== null}
                            aria-busy={guardandoEste || undefined}
                            onClick={() => void guardarAcompananteComoFrecuente(i, acomp)}
                          >
                            {guardandoEste ? (
                              <Spinner size="sm" aria-hidden />
                            ) : (
                              <StarIcon aria-hidden weight="bold" />
                            )}
                            {guardandoEste ? "Guardando…" : "Guardar como frecuente"}
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Notas opcionales */}
          <section aria-labelledby={`${id}-notas-titulo`} className="flex flex-col gap-2 rounded-xl bg-card p-5 shadow-card">
            <label htmlFor={`${id}-notas`} id={`${id}-notas-titulo`} className="text-[15px] font-semibold text-foreground">
              Notas para la agencia <span className="font-normal text-muted-foreground">(opcional)</span>
            </label>
            <Textarea
              id={`${id}-notas`}
              value={notas}
              onChange={(e) => onCambiarNotas(e.target.value)}
              maxLength={LIMITES_PAQUETE.MAX_NOTAS_RESERVA}
              rows={3}
              placeholder="Ej. Alguna alergia alimentaria, solicitud especial o punto de recogida."
              className="resize-none text-base"
            />
            {notas.length > LIMITES_PAQUETE.MAX_NOTAS_RESERVA - 100 && (
              <p className="text-right text-xs text-muted-foreground tabular-nums">
                {notas.length}/{LIMITES_PAQUETE.MAX_NOTAS_RESERVA}
              </p>
            )}
          </section>
        </fieldset>
      </form>
    </div>
  );
}
