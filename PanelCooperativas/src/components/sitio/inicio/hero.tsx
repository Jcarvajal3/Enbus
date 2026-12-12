import Image from "next/image";

import { Buscador } from "@/components/pasajero/busqueda/buscador";
import { fotoCiudad } from "@/components/sitio/fotos";
import type { CiudadesConSalidas } from "@/lib/pasajero/viajes";
import s from "./hero.module.css";

/** Tres destinos para el collage del hero (decorativo). */
const COLLAGE = ["merida", "maracaibo", "caracas"] as const;

/**
 * Portada: titular corto, el buscador como protagonista y un collage de destinos a la derecha
 * (en escritorio). Es estática (ISR): no lee sesión; las ciudades vienen de la caché de salidas.
 */
export function Hero({ ciudades }: { ciudades: CiudadesConSalidas }) {
  return (
    <section id="inicio" aria-labelledby="hero-titulo" className={s.hero}>
      <div className={`s-marco ${s.rejilla}`}>
        <div className={s.cabeza}>
          <h1 id="hero-titulo" className={s.titulo}>
            ¿A dónde <em>viajas?</em>
          </h1>
          <p className={s.bajada}>Pasajes de bus de cooperativas de toda Venezuela.</p>
        </div>

        <div className={s.collage} aria-hidden>
          {COLLAGE.map((c, i) => (
            <div key={c} className={s.pieza} data-pieza={i}>
              <Image
                src={fotoCiudad(c)}
                alt=""
                fill
                placeholder="blur"
                sizes="(min-width: 1024px) 420px, 45vw"
                className={s.foto}
              />
            </div>
          ))}
        </div>

        <div id="buscador" className={s.buscador}>
          <Buscador ciudades={ciudades} modo="hero" />
        </div>
      </div>
    </section>
  );
}
