import Link from "next/link";
import { ArrowRight, Bus, Package, Storefront, UserCheck } from "@phosphor-icons/react/dist/ssr";

import type { TasaRef } from "@/lib/dinero.generated";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import { Rastreador } from "./rastreo";
import estilos from "./encomiendas.module.css";

const PASOS = [
  { icono: Package, titulo: "Créalo", texto: "en la web o la app" },
  { icono: Storefront, titulo: "Llévalo", texto: "a la taquilla" },
  { icono: Bus, titulo: "Viaja", texto: "en el próximo bus" },
  { icono: UserCheck, titulo: "Retíralo", texto: "con cédula y PIN" },
] as const;

/** Encomiendas en la portada: banda coral con los 4 pasos en iconos, el botón para enviar y el rastreador. */
// El costo se ve al crear el envío; se conserva la firma que usa la portada.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function Encomiendas(_props: { tasa: TasaRef | null }) {
  return (
    <section id="encomiendas" className={`s-seccion ${estilos.seccion}`} aria-labelledby="titulo-encomiendas">
      <div className={`s-marco ${estilos.marco}`}>
        <div className={estilos.banda}>
          <div className={estilos.texto}>
            <p className={estilos.etiqueta}>Encomiendas</p>
            <h2 id="titulo-encomiendas" className={estilos.titulo}>
              Envía paquetes en el bus
            </h2>
            <Link href={RUTAS_PASAJERO.enviar} className={`s-boton s-boton--tinta s-boton--lg ${estilos.cta}`}>
              Enviar una encomienda
              <ArrowRight weight="bold" aria-hidden />
            </Link>
          </div>

          <ol className={estilos.pasos} aria-label="Así funciona un envío">
            {PASOS.map(({ icono: Icono, titulo, texto }, i) => (
              <li key={titulo} className={estilos.paso}>
                <span className={estilos.icono} aria-hidden>
                  <Icono weight="fill" />
                  <span className={`${estilos.numero} s-num`}>{i + 1}</span>
                </span>
                <strong>{titulo}</strong>
                <span>{texto}</span>
              </li>
            ))}
          </ol>
        </div>

        <div id="rastrear" className={estilos.panel} role="group" aria-labelledby="titulo-rastrear">
          <h3 id="titulo-rastrear" className={estilos.panelTitulo}>
            ¿Dónde va tu paquete?
          </h3>
          <Rastreador />
        </div>
      </div>
    </section>
  );
}
