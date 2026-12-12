import { Fragment } from "react";
import Link from "next/link";
import { DoorOpen, SteeringWheel } from "@phosphor-icons/react/dist/ssr";
import { distribucionAsientos } from "@/lib/asientos.generated";
import { CAPACIDAD_BASE } from "@/lib/capacidad-bus";
import { asientoNumerico } from "./formato";
import s from "./mapa-asiento-boleto.module.css";

export interface AsientoCompanero {
  asiento: string;
  href: string;
  pasajero?: string | null;
}

export interface UbicacionAsiento {
  fila: number;
  totalFilas: number;
  /** Ej: "Fila 3 · Pasillo izquierdo" o "Última fila · Centro". */
  etiqueta: string;
  /** Ej: "Fila 3 · Pasillo izq." */
  corto: string;
}

const LADO_LARGO: Record<number, string> = {
  0: "Ventana izquierda",
  1: "Pasillo izquierdo",
  2: "Centro",
  3: "Pasillo derecho",
  4: "Ventana derecha",
};

const LADO_CORTO: Record<number, string> = {
  0: "Ventana izq.",
  1: "Pasillo izq.",
  2: "Centro",
  3: "Pasillo der.",
  4: "Ventana der.",
};

/** Capacidad efectiva del bus para dibujar el diagrama, garantizando que incluya el asiento. */
export function resolverTotalAsientos(asientosTotales: number | null | undefined, asiento: string | null | undefined): number {
  const numAsiento = asiento ? Number.parseInt(asientoNumerico(asiento), 10) : 0;
  const base = asientosTotales && asientosTotales > 0 ? asientosTotales : CAPACIDAD_BASE;
  if (Number.isFinite(numAsiento) && numAsiento > base) return Math.min(numAsiento, 80);
  return Math.min(Math.max(base, 1), 80);
}

/** Calcula la fila y el lado (ventana/pasillo, izquierda/derecha) del asiento en la distribución oficial. */
export function describirUbicacionAsiento(
  totalAsientos: number,
  asiento: string | null | undefined
): UbicacionAsiento | null {
  if (!asiento) return null;
  const objetivo = asientoNumerico(asiento);
  const { filas } = distribucionAsientos(totalAsientos);
  const totalFilas = filas.length;

  for (let f = 0; f < totalFilas; f++) {
    const col = filas[f].indexOf(objetivo);
    if (col !== -1) {
      const fila = f + 1;
      const esUltima = f === totalFilas - 1 && filas[f][2] !== null;
      const nombreFila = esUltima ? "Última fila" : `Fila ${fila}`;
      return {
        fila,
        totalFilas,
        etiqueta: `${nombreFila} · ${LADO_LARGO[col] ?? ""}`.trim(),
        corto: `${nombreFila} · ${LADO_CORTO[col] ?? ""}`.trim(),
      };
    }
  }
  return null;
}

/**
 * Mapa visual del bus visto desde arriba (frente arriba) resaltando el asiento del boleto actual.
 * Usa exactamente la misma distribución compartida (`distribucionAsientos`) que la compra y la taquilla.
 */
export function MapaAsientoBoleto({
  totalAsientos,
  asientoActual,
  otrosAsientos = [],
}: {
  totalAsientos: number;
  asientoActual: string;
  otrosAsientos?: readonly AsientoCompanero[];
}) {
  const objetivo = asientoNumerico(asientoActual);
  const { filas } = distribucionAsientos(totalAsientos);

  const mapaOtros = new Map<string, AsientoCompanero>();
  for (const item of otrosAsientos) {
    const num = asientoNumerico(item.asiento);
    if (num && num !== objetivo) mapaOtros.set(num, item);
  }

  return (
    <div className={s.contenedor}>
      <div
        className={s.carroceria}
        role="img"
        aria-label={`Diagrama del bus de ${totalAsientos} asientos. El frente está arriba y tu asiento es el ${objetivo}.`}
      >
        <p className={s.frente}>Frente del bus</p>

        <div className={s.grilla}>
          <span className={s.cabina} aria-hidden>
            <SteeringWheel weight="regular" />
            Chofer
          </span>
          <div className={s.hueco} aria-hidden />
          <div className={s.hueco} aria-hidden />
          <div className={s.hueco} aria-hidden />

          {filas.map((fila, f) => (
            <Fragment key={`fila-${f}`}>
              {fila.map((asiento, c) => {
                if (f === 0 && c === 3 && !asiento && !fila[4]) {
                  return (
                    <span key="puerta" className={s.puerta} aria-hidden>
                      <DoorOpen weight="regular" />
                      Puerta
                    </span>
                  );
                }
                if (f === 0 && c === 4 && !asiento && !fila[3]) return null;
                if (!asiento) return <div key={`h-${f}-${c}`} className={s.hueco} aria-hidden />;

                if (asiento === objetivo) {
                  return (
                    <span
                      key={asiento}
                      className={s.asiento}
                      data-tipo="mio"
                      title={`Tu asiento: ${asiento}`}
                    >
                      {asiento}
                    </span>
                  );
                }

                const hermano = mapaOtros.get(asiento);
                if (hermano) {
                  return (
                    <Link
                      key={asiento}
                      href={hermano.href}
                      className={s.asiento}
                      data-tipo="compra"
                      title={`Ver asiento ${asiento}${hermano.pasajero ? ` · ${hermano.pasajero}` : ""}`}
                    >
                      {asiento}
                    </Link>
                  );
                }

                return (
                  <span key={asiento} className={s.asiento} data-tipo="otro" aria-hidden>
                    {asiento}
                  </span>
                );
              })}
            </Fragment>
          ))}
        </div>

        <p className={s.trasera}>Parte trasera</p>
      </div>

      <div className={s.leyenda} aria-hidden>
        <span className={s.leyendaItem}>
          <span className={s.muestra} data-tipo="mio" />
          Tu asiento
        </span>
        {mapaOtros.size > 0 && (
          <span className={s.leyendaItem}>
            <span className={s.muestra} data-tipo="compra" />
            Otro de tu compra
          </span>
        )}
        <span className={s.leyendaItem}>
          <span className={s.muestra} data-tipo="otro" />
          Otros asientos
        </span>
      </div>
    </div>
  );
}
