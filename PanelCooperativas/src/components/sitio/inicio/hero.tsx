import { Buscador } from "@/components/pasajero/busqueda/buscador";
import type { DestinoPaquete } from "@/lib/pasajero/paquetes";
import type { CiudadesConSalidas } from "@/lib/pasajero/viajes";
import s from "./hero.module.css";

const METRICAS = [
  { valor: "+45", etiqueta: "Rutas activas", tono: "ink" as const },
  { valor: "QR", etiqueta: "Boleto digital", tono: "ink" as const },
  { valor: "BCV", etiqueta: "Tasa del día", tono: "sol" as const },
] as const;

/**
 * Portada: titular claro a la izquierda con indicadores clave y el buscador protagonista a la
 * derecha en escritorio (apilado en móvil). Sin imágenes decorativas en el hero.
 */
export function Hero({
  ciudades,
  destinosPaquetes = [],
}: {
  ciudades: CiudadesConSalidas;
  destinosPaquetes?: DestinoPaquete[];
}) {
  return (
    <section id="inicio" aria-labelledby="hero-titulo" className={s.hero}>
      <div className={`s-marco ${s.rejilla}`}>
        <div className={s.cabeza}>
          <span className={s.eyebrow}>
            <span className={s.eyebrowDot} aria-hidden />
            Plataforma líder de movilidad en Venezuela
          </span>

          <h1 id="hero-titulo" className={s.titulo}>
            ¿A dónde{" "}
            <em>
              viajas<span className={s.soloEscritorio}> hoy</span>?
            </em>
          </h1>

          <p className={`${s.bajada} ${s.bajadaMovil}`}>
            Pasajes, traslados y encomiendas en toda Venezuela.
          </p>
          <p className={`${s.bajada} ${s.bajadaEscritorio}`}>
            Compra pasajes interurbanos, cotiza encomiendas, reserva traslados ejecutivos al
            aeropuerto y descubre paquetes turísticos y posadas aliadas con cálculo automático a
            tasa BCV.
          </p>

          <ul className={s.metricas} aria-label="Ventajas de EnBus">
            {METRICAS.map((m) => (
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
          <Buscador ciudades={ciudades} destinosPaquetes={destinosPaquetes} modo="hero" />
        </div>
      </div>
    </section>
  );
}
