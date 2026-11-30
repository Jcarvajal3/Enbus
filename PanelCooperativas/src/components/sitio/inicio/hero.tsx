import Image from "next/image";
import { ArrowCounterClockwise, Armchair, QrCode, Receipt } from "@phosphor-icons/react/dist/ssr";

import { Buscador } from "@/components/pasajero/busqueda/buscador";
import { fotoCiudad } from "@/components/sitio/fotos";
import { fechaTasaCorta, formatNumeroVE, type TasaRef } from "@/lib/dinero.generated";
import type { CiudadesConSalidas } from "@/lib/pasajero/viajes";
import s from "./hero.module.css";

const VENTAJAS = [
  { icono: Armchair, texto: "Eliges tu asiento" },
  { icono: QrCode, texto: "Pase QR en el teléfono" },
  { icono: ArrowCounterClockwise, texto: "95 % de reembolso" },
] as const;

/** Tres destinos para el collage del hero (decorativo). */
const COLLAGE = ["merida", "maracaibo", "caracas"] as const;

/**
 * Portada: titular corto, el buscador como protagonista y un collage de destinos a la derecha
 * (en escritorio). Es estática (ISR): no lee sesión; las ciudades vienen de la caché de salidas.
 */
export function Hero({ ciudades, tasa }: { ciudades: CiudadesConSalidas; tasa: TasaRef | null }) {
  const tasaOk = tasa && Number.isFinite(tasa.tasa) && tasa.tasa > 0 ? tasa : null;

  return (
    <section id="inicio" aria-labelledby="hero-titulo" className={s.hero}>
      <div className={`s-marco ${s.rejilla}`}>
        <div className={s.cabeza}>
          <h1 id="hero-titulo" className={s.titulo}>
            ¿A dónde <em>viajas?</em>
          </h1>
          <p className={s.bajada}>Pasajes de bus de cooperativas de toda Venezuela.</p>
          {tasaOk && (
            <p className={s.tasa}>
              <Receipt aria-hidden weight="fill" />
              <span>
                BCV {fechaTasaCorta(tasaOk.fecha)} · <strong className="s-num">Bs {formatNumeroVE(tasaOk.tasa)}</strong>
              </span>
            </p>
          )}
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

        <ul className={s.ventajas}>
          {VENTAJAS.map(({ icono: Icono, texto }) => (
            <li key={texto}>
              <span className={s.ventajaIcono} aria-hidden>
                <Icono weight="fill" />
              </span>
              {texto}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
