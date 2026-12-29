import { Buscador } from "@/components/pasajero/busqueda/buscador";
import type { RutasEnvio } from "@/components/pasajero/encomienda/tipos";
import type { TasaRef } from "@/lib/dinero.generated";
import type { DestinoPaquete } from "@/lib/pasajero/paquetes";
import type { CiudadesConSalidas } from "@/lib/pasajero/viajes";
import type { Estadisticas, RutaPopular } from "@/lib/sitio/consultas";
import { HeroRutasRapidas } from "./hero-rutas-rapidas";
import s from "./hero.module.css";

interface MetricaHero {
  valor: string;
  etiqueta: string;
  tono: "ink" | "sol";
}

function construirMetricas(estadisticas?: Estadisticas | null): MetricaHero[] {
  let primera: MetricaHero;
  if (estadisticas && estadisticas.rutas > 0) {
    primera = {
      valor: String(estadisticas.rutas),
      etiqueta: estadisticas.rutas === 1 ? "Ruta activa" : "Rutas activas",
      tono: "ink",
    };
  } else if (estadisticas && estadisticas.ciudades > 0) {
    primera = {
      valor: String(estadisticas.ciudades),
      etiqueta: estadisticas.ciudades === 1 ? "Ciudad conectada" : "Ciudades conectadas",
      tono: "ink",
    };
  } else {
    primera = {
      valor: "Directo",
      etiqueta: "Sin intermediarios",
      tono: "ink",
    };
  }

  return [
    primera,
    { valor: "QR", etiqueta: "Boleto digital", tono: "ink" },
    { valor: "BCV", etiqueta: "Tasa del día", tono: "sol" },
  ];
}

/**
 * Portada: titular claro a la izquierda con indicadores clave y el buscador protagonista a la
 * derecha en escritorio (apilado en móvil). Sin imágenes decorativas en el hero.
 */
export function Hero({
  ciudades,
  rutasEnvio,
  destinosPaquetes = [],
  estadisticas = null,
  rutasActivas = [],
  tasa = null,
}: {
  ciudades: CiudadesConSalidas;
  rutasEnvio?: RutasEnvio;
  destinosPaquetes?: DestinoPaquete[];
  estadisticas?: Estadisticas | null;
  rutasActivas?: RutaPopular[];
  tasa?: TasaRef | null;
}) {
  const metricas = construirMetricas(estadisticas);

  return (
    <section id="inicio" aria-labelledby="hero-titulo" className={s.hero}>
      <div className={`s-marco ${s.rejilla}`}>
        <div className={s.cabeza}>
          <span className={s.eyebrow}>
            <span className={s.eyebrowDot} aria-hidden="true" />
            Compra directo a cooperativas verificadas
          </span>

          <h1 id="hero-titulo" className={s.titulo}>
            ¿A dónde{" "}
            <em>
              viajas<span className={s.soloEscritorio}> hoy</span>?
            </em>
          </h1>

          <p className={`${s.bajada} ${s.bajadaMovil}`}>
            Pasajes, paquetes turísticos y encomiendas en toda Venezuela a tasa BCV.
          </p>
          <p className={`${s.bajada} ${s.bajadaEscritorio}`}>
            Compra pasajes interurbanos directo a cooperativas verificadas, reserva paquetes
            turísticos y cotiza encomiendas con cálculo automático a tasa BCV.
          </p>

          <ul className={s.metricas} aria-label="Ventajas de EnBus">
            {metricas.map((m) => (
              <li key={m.etiqueta} className={s.metrica}>
                <strong className={`${s.metricaValor} s-num`} data-tono={m.tono}>
                  {m.valor}
                </strong>
                <span className={s.metricaEtiqueta}>{m.etiqueta}</span>
              </li>
            ))}
          </ul>
        </div>

        <div id="buscador" className={s.buscador}>
          <Buscador
            ciudades={ciudades}
            rutasEnvio={rutasEnvio}
            destinosPaquetes={destinosPaquetes}
            modo="hero"
          />
          {rutasActivas.length > 0 && <HeroRutasRapidas rutas={rutasActivas} tasa={tasa} />}
        </div>
      </div>
    </section>
  );
}
