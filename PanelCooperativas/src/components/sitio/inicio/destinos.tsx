import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Clock } from "@phosphor-icons/react/dist/ssr";

import { fotoCiudad } from "@/components/sitio/fotos";
import { formatBs, formatUsd, usdABs, type TasaRef } from "@/lib/dinero.generated";
import { urlViajes } from "@/lib/pasajero/rutas";
import type { RutaPopular } from "@/lib/sitio/consultas";
import { formatCiudad, formatDuracion, hoyVE } from "@/lib/ve.generated";
import { EncabezadoSeccion } from "../ui/encabezado";
import s from "./destinos.module.css";

/**
 * Destinos populares como tarjetas con foto: la ciudad de destino manda, el precio "desde" en
 * bolívares y la duración. Toda la tarjeta lleva a las salidas de hoy de esa ruta. La primera,
 * más grande en escritorio. En móvil, un carrusel que se desliza de lado.
 */
export function Destinos({ rutas, tasa }: { rutas: RutaPopular[]; tasa: TasaRef | null }) {
  if (rutas.length === 0) return null;
  const hoy = hoyVE();

  return (
    <section id="rutas" className={`s-seccion ${s.seccion}`} aria-labelledby="titulo-destinos">
      <div className="s-marco">
        <EncabezadoSeccion id="titulo-destinos" titulo="Destinos populares" />

        <ul className={s.lista}>
          {rutas.slice(0, 5).map((r, i) => {
            const origen = formatCiudad(r.ciudad_origen);
            const destino = formatCiudad(r.ciudad_destino);
            const precio = tasa ? formatBs(usdABs(r.desde_usd, tasa.tasa)) : formatUsd(r.desde_usd);
            return (
              <li key={`${r.ciudad_origen}-${r.ciudad_destino}`} className={s.item} data-destacado={i === 0 || undefined}>
                <Link
                  href={urlViajes({ origen: r.ciudad_origen, destino: r.ciudad_destino, fecha: hoy })}
                  className={s.tarjeta}
                >
                  <span className={s.foto}>
                    <Image
                      src={fotoCiudad(r.ciudad_destino)}
                      alt=""
                      fill
                      placeholder="blur"
                      sizes={i === 0 ? "(min-width: 900px) 600px, 80vw" : "(min-width: 900px) 300px, 80vw"}
                      className={s.imagen}
                    />
                  </span>
                  <span className={s.velo} aria-hidden />
                  <span className={s.texto}>
                    <span className={s.desde}>Desde {origen}</span>
                    <span className={s.ciudad}>
                      <span className="sr-only">de {origen} a </span>
                      {destino}
                    </span>
                    <span className={s.datos}>
                      <span className={s.precio}>
                        <small>desde</small> <strong className="s-num">{precio}</strong>
                      </span>
                      {r.duracion_min ? (
                        <span className={s.duracion}>
                          <Clock aria-hidden weight="bold" />
                          <span className="s-num">{formatDuracion(r.duracion_min)}</span>
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className={s.ir} aria-hidden>
                    <ArrowRight weight="bold" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
