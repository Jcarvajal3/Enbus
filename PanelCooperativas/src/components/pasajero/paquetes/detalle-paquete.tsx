"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowLeft,
  CalendarBlank,
  CheckCircle,
  Clock,
  Compass,
  Flag,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  Star,
  XCircle,
} from "@phosphor-icons/react";
import Link from "next/link";

import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { formatCiudad } from "@/lib/ciudades";
import { formatBs, formatNumeroVE, formatUsd, usdABs, type TasaRef } from "@/lib/dinero.generated";
import { formatFechaCalendario } from "@/lib/fechas";
import type { PaquetePublicoDetalle } from "@/lib/pasajero/paquetes";
import { RUTAS_PASAJERO, urlComprarPaquete } from "@/lib/pasajero/rutas";
import {
  LIMITES_PAQUETE,
  precioEfectivoSalida,
  textoDuracionPaquete,
  urlFotoPaquete,
} from "@/lib/types/paquetes";
import s from "./paquetes-sitio.module.css";

function formatHoraCorta(hora: string | null): string | null {
  if (!hora) return null;
  const m = hora.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : null;
}

function esSalidaDisponible(s: PaquetePublicoDetalle["salidas"][number]): boolean {
  return s.estado === "DISPONIBLE" && s.cupos_disponibles > 0;
}

function formatRangoSalida(fechaInicio: string, fechaFin: string): string {
  const ini = formatFechaCalendario(fechaInicio);
  if (!fechaFin || fechaFin === fechaInicio) return ini;
  return `${ini} al ${formatFechaCalendario(fechaFin)}`;
}

export function DetallePaquete({
  paquete,
  tasa,
}: {
  paquete: PaquetePublicoDetalle;
  tasa: TasaRef | null;
}) {
  const router = useRouter();
  const [navegando, startTransition] = useTransition();

  const fotos = useMemo(
    () =>
      paquete.fotos
        .map((ruta) => urlFotoPaquete(ruta))
        .filter((u): u is string => Boolean(u)),
    [paquete.fotos]
  );
  const [fotoActivaIdx, setFotoActivaIdx] = useState(0);

  const primeraDisponible = useMemo(
    () => paquete.salidas.find(esSalidaDisponible) ?? null,
    [paquete.salidas]
  );
  const [salidaId, setSalidaId] = useState<string>(primeraDisponible?.id ?? "");
  const [personas, setPersonas] = useState<number>(1);

  const salidaActiva = useMemo(
    () => paquete.salidas.find((sal) => sal.id === salidaId) ?? primeraDisponible,
    [paquete.salidas, salidaId, primeraDisponible]
  );

  const precioUnitarioUsd = salidaActiva
    ? precioEfectivoSalida(salidaActiva, paquete)
    : paquete.precio_usd;

  const maxPersonas = salidaActiva && esSalidaDisponible(salidaActiva)
    ? Math.max(1, Math.min(salidaActiva.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA))
    : 1;

  const personasValidas = Math.min(Math.max(1, personas), maxPersonas);
  const totalUsd = Math.round((precioUnitarioUsd * personasValidas + Number.EPSILON) * 100) / 100;
  const totalBs = tasa && tasa.tasa > 0 ? usdABs(totalUsd, tasa.tasa) : null;
  const unitarioBs = tasa && tasa.tasa > 0 ? usdABs(precioUnitarioUsd, tasa.tasa) : null;

  const haySalidasDisponibles = Boolean(primeraDisponible);
  const destinoTexto = formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino);

  const seleccionarSalida = (id: string) => {
    const sal = paquete.salidas.find((x) => x.id === id);
    if (!sal || !esSalidaDisponible(sal)) return;
    setSalidaId(sal.id);
    const tope = Math.max(1, Math.min(sal.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA));
    if (personas > tope) setPersonas(tope);
  };

  const reservar = () => {
    if (!salidaActiva || !esSalidaDisponible(salidaActiva)) return;
    startTransition(() => {
      router.push(urlComprarPaquete(salidaActiva.id, personasValidas));
    });
  };

  const inicialAgencia = paquete.agencia.nombre.trim().charAt(0).toUpperCase() || "A";
  const fotoPrincipal = fotos[fotoActivaIdx] ?? fotos[0] ?? null;

  return (
    <>
      <section className={s.banda} aria-labelledby="detalle-paquete-titulo">
        <div className={`s-marco ${s.bandaInterior}`}>
          <Link href={RUTAS_PASAJERO.paquetes} className={s.miga}>
            <ArrowLeft weight="bold" aria-hidden />
            Volver a paquetes
          </Link>
          <div className={s.bandaTop}>
            <div className={s.bandaTexto}>
              <h1 id="detalle-paquete-titulo" className={s.titulo}>
                {paquete.titulo}
              </h1>
              {paquete.descripcion_corta && (
                <p className={s.bajada}>{paquete.descripcion_corta}</p>
              )}
            </div>
            {tasa && (
              <span className={`${s.tasaPill} s-num`}>
                Tasa BCV: <strong>Bs {formatNumeroVE(tasa.tasa, 2)}</strong>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className={`s-marco ${s.detalleCuerpo}`}>
        <div className={s.detalleLayout}>
          {/* Columna izquierda: galería + información */}
          <div className={s.columnaInfo}>
            <section className={s.galeria} aria-label="Galería de fotos del paquete">
              <div className={s.fotoPrincipal}>
                {fotoPrincipal ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={fotoPrincipal}
                    alt={`${paquete.titulo} — foto ${fotoActivaIdx + 1}`}
                    className={s.fotoPrincipalImg}
                  />
                ) : (
                  <span className={s.fotoFallback} aria-hidden>
                    <Compass weight="regular" />
                  </span>
                )}
              </div>

              {fotos.length > 1 && (
                <div className={s.miniaturas} role="group" aria-label="Seleccionar foto">
                  {fotos.map((url, idx) => (
                    <button
                      key={`${url}-${idx}`}
                      type="button"
                      className={s.miniatura}
                      aria-pressed={fotoActivaIdx === idx}
                      aria-label={`Ver foto ${idx + 1} de ${fotos.length}`}
                      onClick={() => setFotoActivaIdx(idx)}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Resumen, chips y agencia */}
            <section className={s.panelInfo}>
              <div className={s.cabeceraInfo}>
                <div className={s.metaChips}>
                  <span className="s-chip s-chip--noche">
                    <Clock weight="bold" aria-hidden />
                    {textoDuracionPaquete(paquete)}
                  </span>
                  <span className="s-chip s-chip--cielo">
                    <MapPin weight="bold" aria-hidden />
                    {destinoTexto}
                  </span>
                  {paquete.destacado && (
                    <span className="s-chip s-chip--sol">
                      <Star weight="fill" aria-hidden />
                      Destacado
                    </span>
                  )}
                </div>

                <div className={s.agenciaCard}>
                  <span className={s.agenciaAvatar} aria-hidden>
                    {paquete.agencia.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={paquete.agencia.logo_url} alt="" />
                    ) : (
                      inicialAgencia
                    )}
                  </span>
                  <div className={s.agenciaMeta}>
                    <span className={s.agenciaLineaNombre}>
                      <span>{paquete.agencia.nombre}</span>
                      <ShieldCheck weight="fill" aria-label="Agencia verificada" />
                    </span>
                    <span className={s.agenciaLineaSub}>
                      <span>Agencia aliada verificada</span>
                      {paquete.agencia.calificacion_promedio > 0 && (
                        <>
                          <span aria-hidden>·</span>
                          <span className={`${s.agenciaRating} s-num`}>
                            <Star weight="fill" aria-hidden />
                            {formatNumeroVE(paquete.agencia.calificacion_promedio, 1)}
                            {paquete.agencia.total_calificaciones > 0
                              ? ` (${paquete.agencia.total_calificaciones})`
                              : ""}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {(paquete.ciudad_salida || paquete.punto_encuentro) && (
                <div className={s.datosLogistica}>
                  {paquete.ciudad_salida && (
                    <div className={s.datoLogItem}>
                      <Flag weight="bold" aria-hidden />
                      <div>
                        <small>Ciudad de salida</small>
                        <strong>{formatCiudad(paquete.ciudad_salida)}</strong>
                      </div>
                    </div>
                  )}
                  {paquete.punto_encuentro && (
                    <div className={s.datoLogItem}>
                      <MapPin weight="bold" aria-hidden />
                      <div>
                        <small>Punto de encuentro</small>
                        <strong>{paquete.punto_encuentro}</strong>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {paquete.descripcion && (
                <>
                  <h2 className={s.seccionTitulo}>Sobre este paquete</h2>
                  <p className={s.descripcion}>{paquete.descripcion}</p>
                </>
              )}
            </section>

            {/* Qué incluye / No incluye */}
            {(paquete.incluye.length > 0 || paquete.no_incluye.length > 0) && (
              <section className={s.panelInfo}>
                <div className={s.dosColumnas}>
                  {paquete.incluye.length > 0 && (
                    <div style={{ display: "grid", gap: "12px", alignContent: "start" }}>
                      <h2 className={s.seccionTitulo}>Qué incluye</h2>
                      <ul className={s.listaDetalle}>
                        {paquete.incluye.map((item, idx) => (
                          <li key={`inc-${idx}`}>
                            <CheckCircle weight="fill" className={s.iconoOk} aria-hidden />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {paquete.no_incluye.length > 0 && (
                    <div style={{ display: "grid", gap: "12px", alignContent: "start" }}>
                      <h2 className={s.seccionTitulo}>No incluye</h2>
                      <ul className={s.listaDetalle}>
                        {paquete.no_incluye.map((item, idx) => (
                          <li key={`noinc-${idx}`}>
                            <XCircle weight="regular" className={s.iconoNo} aria-hidden />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Itinerario */}
            {paquete.itinerario.length > 0 && (
              <section className={s.panelInfo}>
                <h2 className={s.seccionTitulo}>Itinerario</h2>
                <ol className={s.itinerario}>
                  {paquete.itinerario.map((paso, idx) => (
                    <li key={`dia-${paso.dia}-${idx}`} className={s.itinerarioItem}>
                      <span className={s.diaBadge}>Día {paso.dia}</span>
                      <div className={s.itinerarioTexto}>
                        {paso.titulo && <strong>{paso.titulo}</strong>}
                        {paso.detalle && <p>{paso.detalle}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {/* Recomendaciones y política */}
            {(paquete.recomendaciones || paquete.politica_cancelacion) && (
              <section className={s.panelInfo}>
                {paquete.recomendaciones && (
                  <div style={{ display: "grid", gap: "8px" }}>
                    <h2 className={s.seccionTitulo}>Recomendaciones</h2>
                    <p className={s.textoBloque}>{paquete.recomendaciones}</p>
                  </div>
                )}
                {paquete.politica_cancelacion && (
                  <div style={{ display: "grid", gap: "8px" }}>
                    <h2 className={s.seccionTitulo}>Política de cancelación</h2>
                    <p className={s.textoBloque}>{paquete.politica_cancelacion}</p>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Columna derecha: caja de reserva interactiva */}
          <aside className={s.cajaReserva} aria-label="Reservar este paquete">
            <div className={s.reservaCabecera}>
              <span className={s.reservaLabel}>
                {salidaActiva ? "Precio por persona" : "Precio referencial por persona"}
              </span>
              <strong className={`${s.reservaPrecio} s-num`}>
                {formatUsd(precioUnitarioUsd)} <small>/ persona</small>
              </strong>
              <span className={`${s.reservaBs} s-num`}>
                {unitarioBs !== null
                  ? `≈ ${formatBs(unitarioBs)} a tasa BCV`
                  : "Se paga en Bs a tasa BCV del día"}
              </span>
            </div>

            {paquete.salidas.length > 0 ? (
              <>
                <div style={{ display: "grid", gap: "8px" }}>
                  <span className={s.filtroEtiqueta}>
                    <CalendarBlank weight="bold" aria-hidden style={{ display: "inline", verticalAlign: "-2px", marginRight: "5px" }} />
                    Elige la fecha de salida
                  </span>
                  <div className={s.salidasLista} role="group" aria-label="Fechas de salida">
                    {paquete.salidas.map((sal) => {
                      const disponible = esSalidaDisponible(sal);
                      const seleccionada = salidaActiva?.id === sal.id && disponible;
                      const hora = formatHoraCorta(sal.hora_salida);
                      const precio = precioEfectivoSalida(sal, paquete);

                      return (
                        <button
                          key={sal.id}
                          type="button"
                          className={s.salidaOpcion}
                          aria-pressed={seleccionada}
                          disabled={!disponible}
                          onClick={() => seleccionarSalida(sal.id)}
                        >
                          <span className={s.salidaInfo}>
                            <span className={`${s.salidaFecha} s-num`}>
                              {formatRangoSalida(sal.fecha_inicio, sal.fecha_fin)}
                            </span>
                            <span className={`${s.salidaSub} ${disponible ? "" : s.salidaSubAgotada}`}>
                              {hora ? `${hora} · ` : ""}
                              {disponible
                                ? `${sal.cupos_disponibles} ${sal.cupos_disponibles === 1 ? "cupo disponible" : "cupos disponibles"}`
                                : "Agotada"}
                            </span>
                          </span>
                          <span className={`${s.salidaPrecio} s-num`}>
                            ${formatNumeroVE(precio, Math.abs(precio - Math.round(precio)) < 0.005 ? 0 : 2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {haySalidasDisponibles && salidaActiva ? (
                  <>
                    <div className={s.stepperFila}>
                      <div className={s.stepperTexto}>
                        <strong>Personas</strong>
                        <small className="s-num">Máximo {maxPersonas} para esta salida</small>
                      </div>
                      <div className={s.stepper}>
                        <button
                          type="button"
                          className={s.stepperBtn}
                          aria-label="Quitar una persona"
                          disabled={personasValidas <= 1}
                          onClick={() => setPersonas((n) => Math.max(1, n - 1))}
                        >
                          <Minus weight="bold" aria-hidden />
                        </button>
                        <span className={`${s.stepperValor} s-num`} aria-live="polite">
                          {personasValidas}
                        </span>
                        <button
                          type="button"
                          className={s.stepperBtn}
                          aria-label="Sumar una persona"
                          disabled={personasValidas >= maxPersonas}
                          onClick={() => setPersonas((n) => Math.min(maxPersonas, n + 1))}
                        >
                          <Plus weight="bold" aria-hidden />
                        </button>
                      </div>
                    </div>

                    <div className={s.desglose}>
                      <div className={s.desgloseFila}>
                        <span className="s-num">
                          {formatUsd(precioUnitarioUsd)} × {personasValidas}{" "}
                          {personasValidas === 1 ? "persona" : "personas"}
                        </span>
                        <span className="s-num">{formatUsd(totalUsd)}</span>
                      </div>
                      <div className={`${s.desgloseFila} ${s.desgloseTotal}`}>
                        <span>Total estimado</span>
                        <span className="s-num">{formatUsd(totalUsd)}</span>
                      </div>
                      {totalBs !== null && (
                        <p className={`${s.desgloseBs} s-num`}>
                          ≈ {formatBs(totalBs)} · BCV
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      className="s-boton s-boton--sol s-boton--lg"
                      style={{ width: "100%" }}
                      disabled={navegando}
                      aria-busy={navegando || undefined}
                      onClick={reservar}
                    >
                      {navegando ? "Preparando reserva…" : "Reservar ahora"}
                    </button>

                    <p className={s.notaPago}>
                      Reporta tu pago con Pago Móvil, transferencia bancaria o Zelle en el siguiente paso.
                    </p>
                  </>
                ) : (
                  <div className={s.avisoSinSalidas}>
                    <strong>Todas las salidas próximas están agotadas</strong>
                    <p>Revisa otros paquetes disponibles o vuelve más tarde para nuevas fechas.</p>
                  </div>
                )}
              </>
            ) : (
              <div className={s.avisoSinSalidas}>
                <strong>Sin salidas próximas disponibles</strong>
                <p>
                  Esta agencia aún no ha programado nuevas fechas para este paquete.
                </p>
                <Link href={RUTAS_PASAJERO.paquetes} className="s-boton s-boton--claro s-boton--sm" style={{ marginTop: "4px" }}>
                  Ver otros paquetes
                </Link>
              </div>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
