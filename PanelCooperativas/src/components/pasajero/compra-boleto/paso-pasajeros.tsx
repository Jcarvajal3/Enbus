"use client";

// ─── Paso 2: ¿quién viaja? ───────────────────────────────────────────────────
// Una tarjeta "Asiento N" por asiento, igual que en la taquilla (`boletos/venta/paso-pasajeros`): nombre y
// apellido y cédula (V, E o P). En la web no se pide el teléfono de cada pasajero (es opcional y quien
// compra ya dejó el suyo). "Soy yo" rellena con el perfil y las sugerencias traen a quienes ya viajaron
// contigo. El botón de la barra envía el <form>; con errores el foco va al primer campo con error.

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { ClockCounterClockwiseIcon, StarIcon, UserCircleIcon } from "@phosphor-icons/react";
import { AvisoError } from "@/components/aviso-error";
import { Campo, CedulaField } from "@/components/campos";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { PASAJERO_VACIO, erroresPasajero, type DatosPasajero } from "@/components/boletos/venta/tipos";
import {
  guardarPasajeroFrecuenteAction,
  listarPasajerosFrecuentesAction,
} from "@/app/(sitio)/cuenta/configuracion/acciones-frecuentes";
import { avisarError, avisarExito } from "@/lib/avisos";
import type { PasajeroFrecuente } from "@/lib/pasajero/frecuentes";
import { cn } from "@/lib/utils";
import { formatCedula, LETRAS_PASAJERO, normalizarCedula } from "@/lib/ve";
import type { SugerenciaPasajero } from "./tipos";
import s from "./compra.module.css";

export const ID_FORM_PASAJEROS = "compra-pasajeros";

const idCampo = (asiento: string, campo: keyof DatosPasajero) => `pasajero-${asiento}-${campo}`;

export function PasoPasajeros({
  asientos,
  pasajeros,
  yo,
  sugerencias,
  intento,
  focoToken,
  marcados,
  error,
  onEditar,
  onRellenar,
  onEnviar,
  bloqueado,
}: {
  asientos: string[];
  pasajeros: Record<string, DatosPasajero>;
  /** Datos del perfil de quien compra, o null si faltan (no hay atajo "Soy yo"). */
  yo: DatosPasajero | null;
  sugerencias: SugerenciaPasajero[];
  /** Ya se intentó continuar: se muestran los errores. */
  intento: boolean;
  /** Cambia cuando hay que llevar el foco al primer campo con error. */
  focoToken: number;
  /** Asientos que el servidor señaló con datos incompletos. */
  marcados: string[];
  error: string | null;
  onEditar: (asiento: string, campo: keyof DatosPasajero, valor: string) => void;
  onRellenar: (asiento: string, datos: DatosPasajero) => void;
  onEnviar: () => void;
  bloqueado: boolean;
}) {
  const [frecuentes, setFrecuentes] = useState<PasajeroFrecuente[]>([]);
  const [autenticadoFrecuentes, setAutenticadoFrecuentes] = useState(Boolean(yo));
  const [guardandoAsiento, setGuardandoAsiento] = useState<string | null>(null);

  // Carga los pasajeros frecuentes guardados una sola vez al montar (devuelve [] sin sesión).
  useEffect(() => {
    let cancelado = false;
    void listarPasajerosFrecuentesAction()
      .then((res) => {
        if (cancelado || !res.ok) return;
        setFrecuentes(res.items);
        setAutenticadoFrecuentes(res.autenticado);
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, []);

  const cedulasFrecuentes = useMemo(() => {
    const set = new Set<string>();
    for (const f of frecuentes) {
      const n = normalizarCedula(f.cedula);
      if (n) set.add(n);
    }
    return set;
  }, [frecuentes]);

  // Fusiona frecuentes primero y luego sugerencias históricas, sin duplicar por cédula normalizada.
  const chipsSugeridos = useMemo(() => {
    const vistos = new Set<string>();
    const lista: Array<{
      key: string;
      nombre: string;
      cedula: string;
      telefono: string | null;
      etiqueta: string | null;
      esFrecuente: boolean;
      cedulaNorm: string;
    }> = [];

    for (const f of frecuentes) {
      const norm = normalizarCedula(f.cedula);
      if (!norm || vistos.has(norm)) continue;
      vistos.add(norm);
      lista.push({
        key: `frec-${f.id}`,
        nombre: f.nombre,
        cedula: f.cedula,
        telefono: f.telefono,
        etiqueta: f.etiqueta,
        esFrecuente: true,
        cedulaNorm: norm,
      });
    }

    for (const g of sugerencias) {
      const norm = normalizarCedula(g.cedula);
      if (!norm || vistos.has(norm)) continue;
      vistos.add(norm);
      lista.push({
        key: `hist-${norm}`,
        nombre: g.nombre,
        cedula: g.cedula,
        telefono: g.telefono,
        etiqueta: null,
        esFrecuente: false,
        cedulaNorm: norm,
      });
    }

    return lista;
  }, [frecuentes, sugerencias]);

  const guardarComoFrecuente = async (asiento: string, datos: DatosPasajero) => {
    if (guardandoAsiento || bloqueado) return;
    setGuardandoAsiento(asiento);
    try {
      const res = await guardarPasajeroFrecuenteAction({
        nombre: datos.nombre,
        cedula: datos.cedula,
        telefono: datos.telefono.trim() || null,
      });
      if (!res.ok) {
        avisarError(res.error);
        return;
      }
      const guardado = res.item;
      const norm = normalizarCedula(guardado.cedula);
      setFrecuentes((prev) => [
        guardado,
        ...prev.filter((x) => x.id !== guardado.id && (!norm || normalizarCedula(x.cedula) !== norm)),
      ]);
      avisarExito("Guardado en tus pasajeros frecuentes.");
    } catch {
      avisarError("No pudimos guardar el pasajero frecuente. Intenta de nuevo.");
    } finally {
      setGuardandoAsiento(null);
    }
  };

  const alEnviar = (e: FormEvent) => {
    e.preventDefault();
    if (!bloqueado) onEnviar();
  };

  // Foco al primer campo con error (tras un intento fallido, local o del servidor).
  useEffect(() => {
    if (focoToken === 0) return;
    for (const asiento of asientos) {
      const e = erroresPasajero(pasajeros[asiento]);
      const campo = e.nombre ? "nombre" : e.cedula ? "cedula" : null;
      if (campo) {
        document.getElementById(idCampo(asiento, campo))?.focus();
        return;
      }
    }
    // Solo cuando llega un nuevo intento: no debe robar el foco mientras se escribe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoToken]);

  const yoNorm = yo ? normalizarCedula(yo.cedula) : null;

  return (
    <form id={ID_FORM_PASAJEROS} onSubmit={alEnviar} noValidate className="flex flex-col gap-4">
      {error && <AvisoError>{error}</AvisoError>}

      {asientos.map((asiento, i) => {
        const p = pasajeros[asiento] ?? PASAJERO_VACIO;
        const errores = erroresPasajero(p);
        const mostrar = intento ? errores : { nombre: null, cedula: null, telefono: null };
        const conError = Boolean(mostrar.nombre || mostrar.cedula || mostrar.telefono) || marcados.includes(asiento);
        const pCedulaNorm = normalizarCedula(p.cedula);
        const esYo = Boolean(yoNorm && pCedulaNorm && pCedulaNorm === yoNorm);
        // Cédulas ya puestas en otros asientos.
        const usadasPorOtro = new Set(
          asientos
            .filter((a) => a !== asiento)
            .map((a) => normalizarCedula(pasajeros[a]?.cedula))
            .filter((c): c is string => Boolean(c))
        );
        const disponibles = chipsSugeridos.filter((g) => !usadasPorOtro.has(g.cedulaNorm));
        const yoUsado = Boolean(yoNorm && usadasPorOtro.has(yoNorm));
        const puedeGuardar =
          autenticadoFrecuentes &&
          !esYo &&
          p.nombre.trim().length >= 3 &&
          pCedulaNorm !== null &&
          !cedulasFrecuentes.has(pCedulaNorm);
        const guardandoEste = guardandoAsiento === asiento;
        const ultimo = i === asientos.length - 1;
        return (
          <TarjetaPasajero key={asiento} asiento={asiento} nombre={p.nombre} conError={conError} bloqueado={bloqueado}>
            {(yo || disponibles.length > 0) && (
              <div className={s.sugerencias} role="group" aria-label={`Rellenar los datos del asiento ${asiento}`}>
                {yo && (
                  <button
                    type="button"
                    className={s.chip}
                    aria-pressed={esYo}
                    disabled={yoUsado}
                    onClick={() => onRellenar(asiento, esYo ? PASAJERO_VACIO : yo)}
                  >
                    <UserCircleIcon aria-hidden weight="bold" />
                    Soy yo
                  </button>
                )}
                {disponibles.map((g) => {
                  const elegido = pCedulaNorm !== null && pCedulaNorm === g.cedulaNorm;
                  const etiquetaChip = g.etiqueta ? `${g.etiqueta} · ${g.nombre}` : g.nombre;
                  return (
                    <button
                      key={g.key}
                      type="button"
                      className={s.chip}
                      aria-pressed={elegido}
                      onClick={() =>
                        onRellenar(
                          asiento,
                          elegido ? PASAJERO_VACIO : { nombre: g.nombre, cedula: g.cedula, telefono: g.telefono ?? "" }
                        )
                      }
                    >
                      {g.esFrecuente ? (
                        <StarIcon aria-hidden weight="fill" />
                      ) : (
                        <ClockCounterClockwiseIcon aria-hidden weight="bold" />
                      )}
                      <span>
                        {etiquetaChip}
                        {!g.esFrecuente && (
                          <>
                            <span className="sr-only">, cédula </span>
                            <span aria-hidden> · </span>
                            {formatCedula(g.cedula)}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <Campo
              id={idCampo(asiento, "nombre")}
              label="Nombre y apellido"
              placeholder="Ej. María Pérez"
              value={p.nombre}
              onChange={(v) => onEditar(asiento, "nombre", v)}
              error={mostrar.nombre}
              maxLength={120}
              autoComplete="off"
              autoCapitalize="words"
              enterKeyHint="next"
              disabled={bloqueado}
            />
            <CedulaField
              id={idCampo(asiento, "cedula")}
              label="Cédula"
              value={p.cedula}
              onChange={(v) => onEditar(asiento, "cedula", v)}
              error={mostrar.cedula}
              letras={LETRAS_PASAJERO}
              enterKeyHint={ultimo ? "done" : "next"}
              disabled={bloqueado}
            />

            {puedeGuardar && (
              <div className="flex justify-start">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={bloqueado || guardandoAsiento !== null}
                  aria-busy={guardandoEste || undefined}
                  onClick={() => void guardarComoFrecuente(asiento, p)}
                >
                  {guardandoEste ? <Spinner size="sm" aria-hidden /> : <StarIcon aria-hidden weight="bold" />}
                  {guardandoEste ? "Guardando…" : "Guardar como frecuente"}
                </Button>
              </div>
            )}
          </TarjetaPasajero>
        );
      })}
    </form>
  );
}

function TarjetaPasajero({
  asiento,
  nombre,
  conError,
  bloqueado,
  children,
}: {
  asiento: string;
  /** Lo escrito en el nombre: titula la tarjeta en cuanto hay algo. */
  nombre: string;
  conError: boolean;
  bloqueado: boolean;
  children: ReactNode;
}) {
  return (
    <Card
      className={cn(
        "gap-5 border-2 border-transparent p-5 py-5 motion-safe:transition-colors",
        conError && "border-destructive-text"
      )}
    >
      <fieldset className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0" disabled={bloqueado}>
        <legend className="mb-4 flex items-center gap-3 p-0">
          <span
            aria-hidden
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm bg-accent-strong text-[17px] font-bold text-accent-strong-foreground tabular-nums"
          >
            {asiento}
          </span>
          <span className="sr-only">Asiento {asiento}</span>
          <span aria-hidden className={cn("min-w-0 truncate text-[17px] font-semibold", !nombre.trim() && "text-muted-foreground")}>
            {nombre.trim() || "Pasajero"}
          </span>
        </legend>
        {children}
      </fieldset>
    </Card>
  );
}
