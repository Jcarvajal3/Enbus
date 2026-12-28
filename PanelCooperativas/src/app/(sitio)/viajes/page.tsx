import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarX,
  Lifebuoy,
  MagnifyingGlass,
  WhatsappLogo,
} from "@phosphor-icons/react/dist/ssr";

import { Buscador } from "@/components/pasajero/busqueda/buscador";
import { EditorBusqueda } from "@/components/pasajero/busqueda/editor-busqueda";
import { FiltrosViajes, type OpcionCooperativa } from "@/components/pasajero/busqueda/filtros-viajes";
import { TarjetaRuta } from "@/components/pasajero/busqueda/tarjeta-ruta";
import { TarjetaViaje } from "@/components/pasajero/busqueda/tarjeta-viaje";
import { TiraFechas } from "@/components/pasajero/busqueda/tira-fechas";
import {
  aplicarFiltros,
  franjaDe,
  leerParametros,
  ORDENES,
  ordenarViajes,
  textoSalidas,
  urlBusqueda,
  type Franja,
} from "@/components/pasajero/busqueda/utilidades";
import { FormularioDemanda } from "@/components/sitio/formulario-demanda";
import type { AmenidadBus } from "@/lib/buses/amenidades";
import { fechaTasaCorta, formatNumeroVE, type TasaRef } from "@/lib/dinero.generated";
import {
  buscarViajes,
  ciudadesConSalidas,
  diasConSalidas,
  tasaVigente,
  type DiaConSalidas,
} from "@/lib/pasajero/viajes";
import { rutasPopulares } from "@/lib/sitio/consultas";
import { registrarEventoServidor } from "@/lib/sitio/telemetria-servidor";
import { sitioUrl, soporteContextualHref } from "@/lib/sitio/urls";
import { formatCiudad, formatDiaVE, hoyVE, sumarDiasVE } from "@/lib/ve.generated";
import s from "./viajes.module.css";

type Params = Promise<Record<string, string | string[] | undefined>>;

/** Primer día para buscar fechas cercanas (tira de días): una semana antes, sin bajar de hoy. */
function desdeCercanas(fecha: string): string {
  const desde = sumarDiasVE(fecha, -7);
  return desde < hoyVE() ? hoyVE() : desde;
}

function hayRuta(p: { origen: string; destino: string }) {
  return Boolean(p.origen && p.destino && p.origen !== p.destino);
}

/** Día con salidas más cercano a `fecha`, buscando hacia adelante y atrás (empate: hacia adelante). */
function diaMasCercano(dias: readonly DiaConSalidas[], fecha: string): DiaConSalidas | null {
  const objetivo = Date.parse(`${fecha}T00:00:00Z`);
  if (Number.isNaN(objetivo)) return null;
  let mejor: DiaConSalidas | null = null;
  let mejorAbs = Number.POSITIVE_INFINITY;
  let mejorDiff = 0;
  for (const d of dias) {
    if (d.fecha === fecha || d.salidas <= 0) continue;
    const ms = Date.parse(`${d.fecha}T00:00:00Z`);
    if (Number.isNaN(ms)) continue;
    const diff = ms - objetivo;
    const abs = Math.abs(diff);
    if (abs < mejorAbs || (abs === mejorAbs && diff > 0 && mejorDiff <= 0)) {
      mejor = d;
      mejorAbs = abs;
      mejorDiff = diff;
    }
  }
  return mejor;
}

function PildoraTasa({ tasa }: { tasa: TasaRef | null }) {
  if (!tasa) return null;
  return (
    <span className={`${s.tasaPill} s-num`}>
      Tasa BCV: <strong>Bs {formatNumeroVE(tasa.tasa, 2)}</strong> · {fechaTasaCorta(tasa.fecha)}
    </span>
  );
}

export async function generateMetadata({ searchParams }: { searchParams: Params }): Promise<Metadata> {
  const p = leerParametros(await searchParams);
  if (!hayRuta(p)) {
    return {
      title: "Buscar pasajes de bus",
      description: "Busca salidas de bus por ciudad y fecha, compara cooperativas y elige tu asiento.",
    };
  }
  const origen = formatCiudad(p.origen);
  const destino = formatCiudad(p.destino);
  return {
    title: `Pasajes de ${origen} a ${destino}`,
    description: `Salidas de bus de ${origen} a ${destino}: horarios, precios en dólares y bolívares a tasa BCV, amenidades y asientos disponibles.`,
    ...(sitioUrl() ? { alternates: { canonical: urlBusqueda({ origen: p.origen, destino: p.destino }) } } : {}),
  };
}

export default async function Viajes({ searchParams }: { searchParams: Params }) {
  const p = leerParametros(await searchParams);
  const [ciudades, tasa] = await Promise.all([ciudadesConSalidas(), tasaVigente()]);

  // Sin una ruta válida: el buscador y las rutas más usadas.
  if (!hayRuta(p)) {
    const populares = await rutasPopulares(6);
    return (
      <>
        <section className={s.banda} aria-labelledby="viajes-titulo">
          <div className={`s-marco ${s.bandaInterior}`}>
            <div className={s.bandaTop}>
              <h1 id="viajes-titulo" className={s.titulo}>
                Busca tu pasaje
              </h1>
              <PildoraTasa tasa={tasa} />
            </div>
            <Buscador ciudades={ciudades} modo="hero" inicial={{ origen: p.origen, destino: p.destino, fecha: p.fecha }} />
          </div>
        </section>
        {populares.length > 0 && (
          <section className={`s-marco ${s.cuerpo}`} aria-labelledby="viajes-populares">
            <h2 id="viajes-populares" className={s.subtitulo}>
              Rutas populares
            </h2>
            <ul className={s.rutas}>
              {populares.map((r) => (
                <li key={`${r.ciudad_origen}-${r.ciudad_destino}`}>
                  <TarjetaRuta ruta={r} tasa={tasa} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    );
  }

  const origenTxt = formatCiudad(p.origen);
  const destinoTxt = formatCiudad(p.destino);
  const [delDia, dias] = await Promise.all([
    buscarViajes({ origen: p.origen, destino: p.destino, fecha: p.fecha }),
    diasConSalidas({ origen: p.origen, destino: p.destino, desde: desdeCercanas(p.fecha), dias: 40 }),
  ]);

  const visibles = ordenarViajes(aplicarFiltros(delDia, p), p.orden);

  // Opciones de filtro a partir del día completo (no del filtrado).
  const porCoop = new Map<string, OpcionCooperativa>();
  const porFranja: Record<Franja, number> = { madrugada: 0, manana: 0, tarde: 0, noche: 0 };
  const porAmenidad: Partial<Record<AmenidadBus, number>> = {};
  for (const v of delDia) {
    const c = porCoop.get(v.cooperativa.id);
    if (c) c.salidas += 1;
    else porCoop.set(v.cooperativa.id, { id: v.cooperativa.id, nombre: v.cooperativa.nombre, salidas: 1 });
    porFranja[franjaDe(v.salida)] += 1;
    for (const a of v.amenidades) {
      porAmenidad[a] = (porAmenidad[a] ?? 0) + 1;
    }
  }
  const cooperativas = [...porCoop.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const cercano = diaMasCercano(dias, p.fecha);
  const hayFiltros = p.cooperativas.length > 0 || p.franjas.length > 0 || p.amenidades.length > 0;
  const conHerramientas = delDia.length >= 2 || hayFiltros;
  const rutaSinSalidas = dias.length === 0 && delDia.length === 0;
  const otrosDestinos = (ciudades.destinosPorOrigen[p.origen] ?? []).filter((d) => d !== p.destino).slice(0, 8);

  const rutasActivas = delDia.length === 0 && otrosDestinos.length === 0 ? await rutasPopulares(6) : [];
  const soporte =
    delDia.length === 0
      ? soporteContextualHref({
          contexto: "viajes",
          mensaje: `Hola, busco pasajes de ${origenTxt} a ${destinoTxt} para el ${formatDiaVE(p.fecha)} y no encontré salidas disponibles.`,
        })
      : null;

  if (delDia.length === 0) {
    void registrarEventoServidor({
      evento: "busqueda_vacia",
      rutaPath: "/viajes",
      origen: p.origen,
      destino: p.destino,
      meta: { fecha: p.fecha, sinSalidasRuta: rutaSinSalidas },
    });
  }

  return (
    <>
      <section className={s.banda} aria-labelledby="viajes-titulo">
        <div className="s-marco">
          <EditorBusqueda
            titulo={
              <div className={s.bandaTop}>
                <h1 id="viajes-titulo" className={s.titulo}>
                  {origenTxt} <span aria-hidden>→</span>
                  <span className="sr-only"> a </span> {destinoTxt}
                </h1>
                <PildoraTasa tasa={tasa} />
              </div>
            }
          >
            <Buscador
              key={`${p.origen}|${p.destino}|${p.fecha}`}
              ciudades={ciudades}
              modo="compacto"
              inicial={{ origen: p.origen, destino: p.destino, fecha: p.fecha }}
            />
          </EditorBusqueda>
        </div>
      </section>

      <div className={`s-marco ${s.cuerpo}`}>
        {!rutaSinSalidas && <TiraFechas busqueda={p} dias={dias} />}

        {delDia.length > 0 ? (
          <>
            <div className={s.resumenFila}>
              <p className={s.resumenTexto} role="status" aria-live="polite">
                <strong className="s-num">{textoSalidas(visibles.length)}</strong>
                {hayFiltros ? <span className="s-num"> de {delDia.length}</span> : null}
                {" · "}
                <span>{formatDiaVE(p.fecha)}</span>
              </p>
            </div>

            {conHerramientas && (
              <div className={s.herramientas}>
                <FiltrosViajes
                  busqueda={p}
                  cooperativas={cooperativas}
                  porFranja={porFranja}
                  porAmenidad={porAmenidad}
                />
                <nav aria-label="Ordenar salidas" className={s.orden}>
                  <span className="sr-only">Ordenar por:</span>
                  {ORDENES.map((o) => (
                    <Link
                      key={o.id}
                      href={urlBusqueda({ ...p, orden: o.id })}
                      className={s.pildora}
                      aria-current={p.orden === o.id ? "true" : undefined}
                      replace
                      scroll={false}
                    >
                      {o.etiqueta}
                    </Link>
                  ))}
                </nav>
              </div>
            )}

            <div className={s.principal}>
              {visibles.length > 0 ? (
                <ol className={s.lista}>
                  {visibles.map((v) => (
                    <li key={v.id}>
                      <TarjetaViaje viaje={v} tasa={tasa} />
                    </li>
                  ))}
                </ol>
              ) : (
                <div className={s.vacio}>
                  <span className="s-icono s-icono--sol" aria-hidden>
                    <MagnifyingGlass />
                  </span>
                  <h2>Nada con esos filtros</h2>
                  <p>Prueba quitando algún filtro de horario, cooperativa o amenidad para ver todas las salidas del día.</p>
                  <Link
                    href={urlBusqueda({ ...p, cooperativas: [], franjas: [], amenidades: [] })}
                    className="s-boton s-boton--tinta"
                    replace
                    scroll={false}
                  >
                    Ver las {textoSalidas(delDia.length)}
                  </Link>
                </div>
              )}
            </div>
          </>
        ) : (
          <div className={s.vacioBloque}>
            <div className={s.vacio}>
              <span className="s-icono s-icono--sol" aria-hidden>
                <CalendarX />
              </span>
              <h2>{rutaSinSalidas ? "Esta ruta aún no tiene salidas publicadas" : "Sin salidas este día"}</h2>
              <p>
                {cercano
                  ? `No encontramos salidas de ${origenTxt} a ${destinoTxt} para el ${formatDiaVE(p.fecha)}, pero sí hay disponibilidad cercana.`
                  : `Todavía no hay salidas activas de ${origenTxt} a ${destinoTxt}. Déjanos tu contacto y te avisamos apenas se publiquen.`}
              </p>

              <div className={s.vacioAcciones}>
                {cercano && (
                  <Link
                    href={urlBusqueda({
                      ...p,
                      fecha: cercano.fecha,
                      cooperativas: [],
                      franjas: [],
                      amenidades: [],
                    })}
                    className="s-boton s-boton--sol"
                  >
                    Ver el {formatDiaVE(cercano.fecha)}
                    {cercano.precioMinUsd > 0 ? ` · desde $${formatNumeroVE(Math.round(cercano.precioMinUsd), 0)}` : ""}
                    <ArrowRight aria-hidden weight="bold" />
                  </Link>
                )}

                {soporte &&
                  (soporte.externo ? (
                    <a
                      href={soporte.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="s-boton s-boton--claro"
                    >
                      <WhatsappLogo aria-hidden weight="bold" />
                      Consultar por WhatsApp
                    </a>
                  ) : (
                    <Link href={soporte.href} className="s-boton s-boton--claro">
                      <Lifebuoy aria-hidden weight="bold" />
                      Pedir ayuda en soporte
                    </Link>
                  ))}
              </div>

              {otrosDestinos.length > 0 && (
                <div className={s.otrosBloque}>
                  <p className={s.otrosTitulo}>Otros destinos activos desde {origenTxt}</p>
                  <ul className={s.chips}>
                    {otrosDestinos.map((d) => (
                      <li key={d}>
                        <Link
                          href={urlBusqueda({ origen: p.origen, destino: d, fecha: p.fecha })}
                          className={`s-chip s-chip--cielo ${s.chipEnlace}`}
                        >
                          {formatCiudad(d)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className={s.demandaWrap}>
                <FormularioDemanda
                  vertical="pasaje"
                  origen={p.origen}
                  destino={p.destino}
                  fechaDeseada={p.fecha}
                  titulo="¿Necesitas viajar en esta ruta?"
                  descripcion="Déjanos tu WhatsApp o correo y te avisamos apenas una cooperativa publique salidas."
                />
              </div>
            </div>

            {rutasActivas.length > 0 && (
              <section className={s.rutasActivas} aria-labelledby="viajes-rutas-activas">
                <h2 id="viajes-rutas-activas" className={s.subtitulo}>
                  Rutas activas hoy en EnBus
                </h2>
                <ul className={s.rutas}>
                  {rutasActivas.map((r) => (
                    <li key={`${r.ciudad_origen}-${r.ciudad_destino}`}>
                      <TarjetaRuta ruta={r} tasa={tasa} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </>
  );
}
