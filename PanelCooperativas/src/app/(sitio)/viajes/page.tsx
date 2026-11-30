import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarX, MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";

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
import { buscarViajes, ciudadesConSalidas, diasConSalidas, tasaVigente } from "@/lib/pasajero/viajes";
import { rutasPopulares } from "@/lib/sitio/consultas";
import { sitioUrl } from "@/lib/sitio/urls";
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
    description: `Salidas de bus de ${origen} a ${destino}: horarios, precios en bolívares y asientos disponibles. Elige tu asiento y paga a la tasa BCV del día.`,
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
            <h1 id="viajes-titulo" className={s.titulo}>
              Busca tu pasaje
            </h1>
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
  for (const v of delDia) {
    const c = porCoop.get(v.cooperativa.id);
    if (c) c.salidas += 1;
    else porCoop.set(v.cooperativa.id, { id: v.cooperativa.id, nombre: v.cooperativa.nombre, salidas: 1 });
    porFranja[franjaDe(v.salida)] += 1;
  }
  const cooperativas = [...porCoop.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  const proxima = dias.find((d) => d.fecha > p.fecha) ?? null;
  const hayFiltros = p.cooperativas.length > 0 || p.franjas.length > 0;
  // Con pocas salidas, filtrar u ordenar no ayuda: solo estorba.
  const conHerramientas = delDia.length > 3 || hayFiltros;
  const rutaSinSalidas = dias.length === 0 && delDia.length === 0;
  const otrosDestinos = (ciudades.destinosPorOrigen[p.origen] ?? []).filter((d) => d !== p.destino).slice(0, 8);

  return (
    <>
      <section className={s.banda} aria-labelledby="viajes-titulo">
        <div className="s-marco">
          <EditorBusqueda
            titulo={
              <h1 id="viajes-titulo" className={s.titulo}>
                {origenTxt} <span aria-hidden>→</span>
                <span className="sr-only"> a </span> {destinoTxt}
              </h1>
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
            {conHerramientas && (
              <div className={s.herramientas}>
                <FiltrosViajes busqueda={p} cooperativas={cooperativas} porFranja={porFranja} />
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
              <p className="sr-only" role="status" aria-live="polite">
                {textoSalidas(visibles.length)}
                {hayFiltros ? ` de ${delDia.length}` : ""}, {formatDiaVE(p.fecha)}
              </p>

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
                  <Link
                    href={urlBusqueda({ ...p, cooperativas: [], franjas: [] })}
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
          <div className={s.vacio}>
            <span className="s-icono s-icono--sol" aria-hidden>
              <CalendarX />
            </span>
            <h2>{rutaSinSalidas ? "Esta ruta aún no tiene salidas" : "Sin salidas este día"}</h2>
            {proxima && (
              <Link
                href={urlBusqueda({ ...p, fecha: proxima.fecha, cooperativas: [], franjas: [] })}
                className="s-boton s-boton--sol"
              >
                Ver el {formatDiaVE(proxima.fecha)}
                <ArrowRight aria-hidden weight="bold" />
              </Link>
            )}
            {otrosDestinos.length > 0 && (
              <>
                <p className={s.otrosTitulo}>Otros destinos desde {origenTxt}</p>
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
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
