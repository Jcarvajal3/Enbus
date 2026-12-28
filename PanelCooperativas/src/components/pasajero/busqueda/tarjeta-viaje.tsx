import Link from "next/link";
import {
  Armchair,
  ArrowRight,
  Bus,
  SealCheck,
  Snowflake,
  Star,
  Suitcase,
  Television,
  Toilet,
  Usb,
  WifiHigh,
} from "@phosphor-icons/react/dist/ssr";

import {
  ETIQUETA_AMENIDAD_BUS,
  ETIQUETA_TIPO_UNIDAD,
  type AmenidadBus,
} from "@/lib/buses/amenidades";
import { formatBs, formatNumeroVE, formatUsd, usdABs, type TasaRef } from "@/lib/dinero.generated";
import type { ViajeResumen } from "@/lib/pasajero/viajes";
import { urlComprarBoleto } from "@/lib/pasajero/rutas";
import { formatCiudad, formatDiaVE, formatDuracion, formatHoraVE } from "@/lib/ve.generated";
import { ETIQUETA_AMENIDAD_CORTA, POCOS_ASIENTOS } from "./utilidades";
import s from "./tarjeta-viaje.module.css";

function iniciales(nombre: string): string {
  return (
    nombre
      .split(/\s+/)
      .filter((p) => p.length > 2)
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "EB"
  );
}

function IconoAmenidad({ amenidad }: { amenidad: AmenidadBus }) {
  switch (amenidad) {
    case "aire_acondicionado":
      return <Snowflake aria-hidden />;
    case "wifi":
      return <WifiHigh aria-hidden />;
    case "bano":
      return <Toilet aria-hidden />;
    case "usb":
      return <Usb aria-hidden />;
    case "reclinable":
      return <Armchair aria-hidden />;
    case "tv":
      return <Television aria-hidden />;
    case "equipaje_incluido":
      return <Suitcase aria-hidden />;
  }
}

/**
 * Una salida: horas y duración, terminales, cooperativa, unidad y amenidades, asientos libres y precio.
 * Toda la tarjeta lleva a elegir asiento. Sin estado, sirve en servidor y en cliente.
 * Con `contexto`, encabeza la tarjeta con ruta y día (portada).
 */
export function TarjetaViaje({
  viaje,
  tasa,
  contexto = false,
}: {
  viaje: ViajeResumen;
  tasa: TasaRef | null;
  contexto?: boolean;
}) {
  const v = viaje;
  const origen = formatCiudad(v.origen);
  const destino = formatCiudad(v.destino);
  const horaSalida = formatHoraVE(v.salida);
  const horaLlegada = v.llegada ? formatHoraVE(v.llegada) : "";
  const duracion = v.duracionMin > 0 ? formatDuracion(v.duracionMin) : "";
  const pocos = v.asientosDisponibles > 0 && v.asientosDisponibles <= POCOS_ASIENTOS;
  const bs = tasa ? usdABs(v.precioUsd, tasa.tasa) : null;
  const hayComodidades = Boolean(v.tipoUnidad || v.amenidades.length > 0 || v.politicaEquipaje);
  const etiqueta = `Sale ${contexto ? `de ${origen} a ${destino} ` : ""}a las ${horaSalida}${
    horaLlegada
      ? `, llega a las ${horaLlegada}${
          v.diasLlegada === 1 ? " del día siguiente" : v.diasLlegada > 1 ? `, ${v.diasLlegada} días después` : ""
        }`
      : ""
  }, con ${v.cooperativa.nombre}, desde ${formatUsd(v.precioUsd)}`;

  return (
    <article className={s.tarjeta} aria-label={etiqueta}>
      <div className={s.rejilla}>
        <div className={s.principal}>
          {contexto && (
            <p className={s.contexto}>
              <span className={s.ruta}>
                {origen} <span aria-hidden>→</span>
                <span className="sr-only"> a </span> {destino}
              </span>
              <span className={`${s.dia} s-num`}>{formatDiaVE(v.salida)}</span>
            </p>
          )}

          <div className={s.tiempos}>
            <div className={s.momento}>
              <strong className={`${s.hora} s-num`}>{horaSalida}</strong>
              <span className={s.lugar}>{contexto ? origen : (v.terminalOrigen ?? origen)}</span>
            </div>
            <div className={s.trazo} aria-hidden>
              {duracion && <span className="s-num">{duracion}</span>}
            </div>
            <div className={`${s.momento} ${s.momentoLlegada}`}>
              <strong className={`${s.hora} ${s.horaLlegada} s-num`}>
                <span>{horaLlegada || "—"}</span>
                {v.diasLlegada > 0 && (
                  <>
                    <span className={s.diaSiguiente} aria-hidden="true">
                      +{v.diasLlegada} {v.diasLlegada === 1 ? "día" : "días"}
                    </span>
                    <span className="sr-only">
                      {v.diasLlegada === 1 ? " al día siguiente" : ` ${v.diasLlegada} días después`}
                    </span>
                  </>
                )}
              </strong>
              <span className={s.lugar}>{contexto ? destino : (v.terminalDestino ?? destino)}</span>
            </div>
          </div>
          {duracion && <p className="sr-only">Duración {duracion}</p>}
        </div>

        <div className={s.coop}>
          {v.cooperativa.logoUrl ? (
            // Logos de cooperativas en almacenamiento externo: sin optimizador de Next.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={v.cooperativa.logoUrl}
              alt=""
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              className={s.logo}
            />
          ) : (
            <span className={s.logoInicial} aria-hidden>
              {iniciales(v.cooperativa.nombre)}
            </span>
          )}
          <div className={s.coopTexto}>
            <p className={s.coopNombreLinea}>
              <span className={s.coopNombre}>{v.cooperativa.nombre}</span>
              <span className={s.verificada} title="Cooperativa verificada en EnBus">
                <SealCheck weight="fill" aria-hidden />
                <span className="sr-only">Cooperativa verificada</span>
              </span>
            </p>
            <p className={s.coopMeta}>
              {v.cooperativa.calificacion > 0 && (
                <span className={s.calificacion}>
                  <Star weight="fill" aria-hidden />
                  <span className="s-num">{formatNumeroVE(v.cooperativa.calificacion, 1)}</span>
                  {v.cooperativa.totalCalificaciones > 0 && (
                    <span className={`${s.totalCal} s-num`}>
                      ({formatNumeroVE(v.cooperativa.totalCalificaciones, 0)})
                    </span>
                  )}
                  <span className="sr-only">
                    {" "}
                    de 5
                    {v.cooperativa.totalCalificaciones > 0
                      ? ` en ${v.cooperativa.totalCalificaciones} calificaciones`
                      : ""}
                  </span>
                </span>
              )}
              {pocos ? (
                <span className={`s-chip s-chip--coral ${s.asientos}`}>
                  <Armchair weight="fill" aria-hidden />
                  {v.asientosDisponibles === 1 ? "Queda 1 asiento" : `Quedan ${v.asientosDisponibles} asientos`}
                </span>
              ) : (
                <span className={s.asientos}>
                  <Armchair weight="fill" aria-hidden />
                  <span className="s-num">{v.asientosDisponibles}</span> asientos libres
                </span>
              )}
            </p>

            {hayComodidades && (
              <div className={s.comodidades}>
                {v.tipoUnidad && (
                  <span className={`${s.etiquetaBus} ${s.etiquetaTipo}`}>
                    <Bus aria-hidden />
                    {ETIQUETA_TIPO_UNIDAD[v.tipoUnidad]}
                  </span>
                )}
                {v.amenidades.map((a) => (
                  <span key={a} className={s.etiquetaBus} title={ETIQUETA_AMENIDAD_BUS[a]}>
                    <IconoAmenidad amenidad={a} />
                    {ETIQUETA_AMENIDAD_CORTA[a]}
                  </span>
                ))}
                {v.politicaEquipaje && (
                  <span className={s.equipaje} title={v.politicaEquipaje}>
                    <Suitcase aria-hidden />
                    <span>{v.politicaEquipaje}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className={s.compra}>
          <p className={`${s.precio} s-num`}>
            <strong>{formatUsd(v.precioUsd)}</strong>
            <span>{bs !== null ? `≈ ${formatBs(bs)} · BCV` : "En Bs a tasa BCV"}</span>
          </p>
          <Link
            href={urlComprarBoleto(v.id)}
            prefetch={false}
            className={`s-boton s-boton--tinta s-boton--sm ${s.accion}`}
          >
            Elegir asiento
            <span className="sr-only">
              {" "}
              de las {horaSalida} con {v.cooperativa.nombre}
            </span>
            <ArrowRight aria-hidden weight="bold" />
          </Link>
        </div>
      </div>
    </article>
  );
}
