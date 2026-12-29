import Link from "next/link";

import { formatNumeroVE } from "@/lib/dinero.generated";
import { hoyVE, sumarDiasVE } from "@/lib/ve.generated";
import { urlBusqueda, type ParametrosBusqueda } from "./utilidades";
import s from "./tira-fechas.module.css";

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** Cuántos días muestra la tira. */
const LARGO = 14;

function partes(fecha: string) {
  const [y, m, d] = fecha.split("-").map(Number);
  const dia = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { semana: DIAS[dia], numero: d, mes: MESES[m - 1] };
}

/**
 * Tira de días para /viajes: el día elegido resaltado y, en cada día, si hay salidas (punto y precio mínimo).
 * Un día sin salidas no es enlace: así nunca se llega a una página vacía desde aquí.
 */
export function TiraFechas({
  busqueda,
  dias,
}: {
  busqueda: Omit<ParametrosBusqueda, "fechaExplicita">;
  /** Días con salidas de la ruta (los demás cuentan como 0). */
  dias: { fecha: string; salidas: number; precioMinUsd?: number }[];
}) {
  const hoy = hoyVE();
  const atras = sumarDiasVE(busqueda.fecha, -3);
  const inicio = atras < hoy ? hoy : atras;
  const porFecha = new Map(dias.map((d) => [d.fecha, d]));
  const lista = Array.from({ length: LARGO }, (_, i) => sumarDiasVE(inicio, i));

  return (
    <nav aria-label="Elegir día" className={s.tira}>
      <ol className={s.lista}>
        {lista.map((fecha) => {
          const p = partes(fecha);
          const info = porFecha.get(fecha);
          const salidas = info?.salidas ?? 0;
          const precioMinUsd = info?.precioMinUsd && info.precioMinUsd > 0 ? Math.round(info.precioMinUsd) : null;
          const activa = fecha === busqueda.fecha;
          const contenido = (
            <>
              <span className={s.semana}>{fecha === hoy ? "hoy" : p.semana}</span>
              <span className={`${s.numero} s-num`}>{p.numero}</span>
              <span className={s.mes}>{p.mes}</span>
              {salidas > 0 && precioMinUsd !== null ? (
                <span className={`${s.precio} s-num`} aria-hidden="true">
                  desde ${formatNumeroVE(precioMinUsd, 0)}
                </span>
              ) : (
                <span className={s.punto} data-hay={salidas > 0 || undefined} aria-hidden />
              )}
              <span className="sr-only">
                {salidas > 0
                  ? `, ${salidas === 1 ? "1 salida" : `${salidas} salidas`}${precioMinUsd !== null ? `, desde ${formatNumeroVE(precioMinUsd, 0)} dólares` : ""}`
                  : ", sin salidas"}
              </span>
            </>
          );
          return (
            <li key={fecha}>
              {salidas > 0 && !activa ? (
                <Link
                  href={urlBusqueda({ ...busqueda, fecha, cooperativas: [], franjas: [], amenidades: [] })}
                  className={s.dia}
                  scroll={false}
                  replace
                >
                  {contenido}
                </Link>
              ) : (
                <span className={s.dia} aria-current={activa ? "date" : undefined} data-vacio={salidas === 0 || undefined}>
                  {contenido}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
