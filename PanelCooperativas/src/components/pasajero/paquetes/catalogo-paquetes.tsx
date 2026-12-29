"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useTransition } from "react";
import {
  CalendarBlank,
  CaretDown,
  Compass,
  MapPin,
  ShieldCheck,
  Star,
  SuitcaseRolling,
  X,
} from "@phosphor-icons/react";

import {
  agruparDestinosPorEstado,
  etiquetaDestinoPaquete,
  formatDestinoPaquete,
} from "@/components/paquetes/helpers";
import { formatNumeroVE, usdABs, type TasaRef } from "@/lib/dinero.generated";
import { formatFechaCalendario, hoyVE } from "@/lib/fechas";
import type { DestinoPaquete, OrdenPaquetes, PaquetePublicoCard } from "@/lib/pasajero/paquetes";
import { urlPaquete, urlPaquetes } from "@/lib/pasajero/rutas";
import {
  ETIQUETA_TIPO_DURACION,
  textoDuracionPaquete,
  urlFotoPaquete,
  type TipoDuracionPaquete,
} from "@/lib/types/paquetes";
import { formatCiudad, normalizarCiudad } from "@/lib/ve.generated";
import s from "./paquetes-sitio.module.css";

interface CatalogoPaquetesProps {
  paquetes: PaquetePublicoCard[];
  destinos: DestinoPaquete[];
  tasa: TasaRef | null;
  filtros: {
    destino: string;
    tipo: TipoDuracionPaquete | "";
    fecha: string;
    orden: OrdenPaquetes;
  };
}

function formatPrecioUsdCorto(usd: number): string {
  const esEntero = Math.abs(usd - Math.round(usd)) < 0.005;
  return `$${formatNumeroVE(usd, esEntero ? 0 : 2)}`;
}

function formatBsAprox(usd: number, tasa: TasaRef | null): string | null {
  if (!tasa || !Number.isFinite(tasa.tasa) || tasa.tasa <= 0) return null;
  return `≈ Bs ${formatNumeroVE(usdABs(usd, tasa.tasa), 0)}`;
}

const OPCIONES_TIPO: readonly { id: "" | TipoDuracionPaquete; etiqueta: string }[] = [
  { id: "", etiqueta: "Todos" },
  { id: "FULL_DAY", etiqueta: ETIQUETA_TIPO_DURACION.FULL_DAY },
  { id: "MULTI_DIA", etiqueta: ETIQUETA_TIPO_DURACION.MULTI_DIA },
];

const OPCIONES_ORDEN: readonly { id: OrdenPaquetes; etiqueta: string }[] = [
  { id: "proxima", etiqueta: "Próxima salida" },
  { id: "precio", etiqueta: "Menor precio" },
];

export function CatalogoPaquetes({ paquetes, destinos, tasa, filtros }: CatalogoPaquetesProps) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const hoy = hoyVE();

  const hayFiltros = Boolean(filtros.destino || filtros.tipo || filtros.fecha);

  const aplicar = (parcial: Partial<CatalogoPaquetesProps["filtros"]>) => {
    const siguiente = { ...filtros, ...parcial };
    startTransition(() => {
      router.replace(
        urlPaquetes({
          destino: siguiente.destino || null,
          tipo: siguiente.tipo || null,
          fecha: siguiente.fecha || null,
          orden: siguiente.orden !== "proxima" ? siguiente.orden : null,
        }),
        { scroll: false }
      );
    });
  };

  const limpiar = () => {
    startTransition(() => {
      router.replace(urlPaquetes({}), { scroll: false });
    });
  };

  const gruposDestinos = useMemo(() => agruparDestinosPorEstado(destinos), [destinos]);
  const agruparPorEstado = gruposDestinos.length >= 2;
  const destinosOrdenados = useMemo(
    () => gruposDestinos.flatMap((g) => g.destinos),
    [gruposDestinos]
  );

  const destinoNorm = normalizarCiudad(filtros.destino);
  const destinoCoincidente = destinoNorm
    ? destinosOrdenados.find((d) => normalizarCiudad(d.ciudad) === destinoNorm)
    : undefined;
  const destinoEnLista = !filtros.destino || Boolean(destinoCoincidente);
  const valorSelectDestino = destinoCoincidente ? destinoCoincidente.ciudad : filtros.destino;

  const textoCantidad =
    paquetes.length === 1 ? "1 paquete encontrado" : `${paquetes.length} paquetes encontrados`;

  return (
    <div className={s.cuerpo}>
      {/* Barra de filtros sincronizada con la URL */}
      <section className={s.filtrosCard} aria-label="Filtrar paquetes turísticos">
        <div className={s.filtrosGrid}>
          <div className={s.filtroCampo}>
            <label htmlFor="paq-filtro-destino" className={s.filtroEtiqueta}>
              Destino
            </label>
            <div className={s.controlWrap}>
              <span className={s.controlIcono} aria-hidden>
                <MapPin />
              </span>
              <select
                id="paq-filtro-destino"
                className={`${s.controlInput} ${s.controlSelect}`}
                value={valorSelectDestino}
                onChange={(e) => aplicar({ destino: e.target.value })}
                disabled={pendiente}
              >
                <option value="">Todos los destinos</option>
                {!destinoEnLista && (
                  <option value={filtros.destino}>
                    {formatCiudad(filtros.destino) || filtros.destino}
                  </option>
                )}
                {agruparPorEstado
                  ? gruposDestinos.map((grupo) => (
                      <optgroup key={grupo.estadoNombre} label={grupo.estadoNombre}>
                        {grupo.destinos.map((d) => (
                          <option key={`${d.ciudad}|${d.estado}`} value={d.ciudad}>
                            {etiquetaDestinoPaquete(d)}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : destinosOrdenados.map((d) => (
                      <option key={`${d.ciudad}|${d.estado}`} value={d.ciudad}>
                        {etiquetaDestinoPaquete(d)}
                      </option>
                    ))}
              </select>
              <span className={s.controlCaret} aria-hidden>
                <CaretDown weight="bold" />
              </span>
            </div>
          </div>

          <div className={s.filtroCampo}>
            <span className={s.filtroEtiqueta} id="paq-filtro-tipo-label">
              Duración
            </span>
            <div
              className={s.segmentado}
              role="group"
              aria-labelledby="paq-filtro-tipo-label"
            >
              {OPCIONES_TIPO.map((op) => (
                <button
                  key={op.id || "todos"}
                  type="button"
                  className={s.segBtn}
                  aria-pressed={filtros.tipo === op.id}
                  onClick={() => aplicar({ tipo: op.id })}
                  disabled={pendiente}
                >
                  {op.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <div className={s.filtroCampo}>
            <label htmlFor="paq-filtro-fecha" className={s.filtroEtiqueta}>
              Salida desde
            </label>
            <div className={s.controlWrap}>
              <span className={s.controlIcono} aria-hidden>
                <CalendarBlank />
              </span>
              <input
                id="paq-filtro-fecha"
                type="date"
                min={hoy}
                className={s.controlInput}
                value={filtros.fecha}
                onChange={(e) => aplicar({ fecha: e.target.value })}
                disabled={pendiente}
              />
              {filtros.fecha && (
                <button
                  type="button"
                  className={s.controlLimpiar}
                  onClick={() => aplicar({ fecha: "" })}
                  aria-label="Quitar fecha"
                  disabled={pendiente}
                >
                  <X weight="bold" aria-hidden />
                </button>
              )}
            </div>
          </div>

          <div className={s.filtroCampo}>
            <span className={s.filtroEtiqueta} id="paq-filtro-orden-label">
              Ordenar por
            </span>
            <div
              className={s.segmentado}
              role="group"
              aria-labelledby="paq-filtro-orden-label"
            >
              {OPCIONES_ORDEN.map((op) => (
                <button
                  key={op.id}
                  type="button"
                  className={s.segBtn}
                  aria-pressed={filtros.orden === op.id}
                  onClick={() => aplicar({ orden: op.id })}
                  disabled={pendiente}
                >
                  {op.etiqueta}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <div className={s.resumenBarra} role="status" aria-live="polite">
        <span>
          <strong>{textoCantidad}</strong>
          {pendiente ? " · Actualizando…" : ""}
        </span>
        {hayFiltros && (
          <button type="button" className={s.limpiarBtn} onClick={limpiar} disabled={pendiente}>
            <X weight="bold" aria-hidden />
            Limpiar filtros
          </button>
        )}
      </div>

      {paquetes.length > 0 ? (
        <ul className={s.grid}>
          {paquetes.map((p) => {
            const fotoUrl = urlFotoPaquete(p.fotos[0]);
            const bs = formatBsAprox(p.precio_desde_usd, tasa);
            const salida = p.proxima_salida;
            const agotada = !salida || salida.estado === "LLENA" || salida.cupos_disponibles <= 0;
            const destinoTexto = formatDestinoPaquete(p.ciudad_destino, p.estado_destino);

            return (
              <li key={p.id}>
                <Link href={urlPaquete(p.slug)} className={s.card}>
                  <span className={s.fotoWrap}>
                    {fotoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={fotoUrl} alt={p.titulo} loading="lazy" className={s.fotoImg} />
                    ) : (
                      <span className={s.fotoFallback} aria-hidden>
                        <Compass weight="regular" />
                      </span>
                    )}
                    <span className={s.pillDuracion}>{textoDuracionPaquete(p)}</span>
                    <span className={`${s.pillPrecio} s-num`}>
                      Desde {formatPrecioUsdCorto(p.precio_desde_usd)}
                    </span>
                  </span>

                  <span className={s.cardCuerpo}>
                    <span className={s.cardTitulo}>{p.titulo}</span>
                    {p.descripcion_corta && <span className={s.cardDesc}>{p.descripcion_corta}</span>}

                    <span className={s.cardMeta}>
                      <span className={s.cardMetaFila}>
                        <MapPin weight="bold" aria-hidden />
                        <span>{destinoTexto}</span>
                      </span>
                      <span className={s.cardMetaFila}>
                        <CalendarBlank weight="bold" aria-hidden />
                        <span className="s-num">
                          {salida ? (
                            <>
                              Próx. {formatFechaCalendario(salida.fecha_inicio)} ·{" "}
                              <span className={agotada ? s.cupoAgotado : s.cupoOk}>
                                {agotada
                                  ? "Agotada"
                                  : `${salida.cupos_disponibles} ${salida.cupos_disponibles === 1 ? "cupo" : "cupos"}`}
                              </span>
                            </>
                          ) : (
                            "Fechas por confirmar"
                          )}
                        </span>
                      </span>
                    </span>

                    <span className={s.cardPie}>
                      <span className={s.agencia}>
                        <ShieldCheck weight="fill" aria-hidden />
                        <span className={s.agenciaNombre}>{p.agencia.nombre}</span>
                        {p.agencia.calificacion_promedio > 0 && (
                          <span className={`${s.agenciaRating} s-num`}>
                            <Star weight="fill" aria-hidden />
                            {formatNumeroVE(p.agencia.calificacion_promedio, 1)}
                          </span>
                        )}
                      </span>
                      {bs && <span className={`${s.bs} s-num`}>{bs}</span>}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={s.vacio}>
          <span className="s-icono s-icono--sol" aria-hidden>
            <SuitcaseRolling weight="regular" />
          </span>
          <h2>
            {hayFiltros
              ? "No encontramos paquetes con esos filtros"
              : "Aún no hay paquetes con salidas próximas"}
          </h2>
          <p>
            {hayFiltros
              ? "Prueba cambiando el destino, la fecha o la duración para ver otras opciones disponibles."
              : "Las agencias aliadas están cargando sus próximas escapadas y full days. Vuelve pronto."}
          </p>
          <div className={s.vacioAcciones}>
            {hayFiltros && (
              <button type="button" className="s-boton s-boton--tinta" onClick={limpiar}>
                Limpiar filtros
              </button>
            )}
            <Link href="/cooperativas/registro?tipo=agencia" className="s-boton s-boton--claro">
              ¿Tienes una agencia? Publica tus paquetes
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
