import Link from "next/link";
import { SuitcaseRolling } from "@phosphor-icons/react/dist/ssr";

import s from "@/components/pasajero/paquetes/paquetes-sitio.module.css";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";

export default function PaqueteNoEncontrado() {
  return (
    <div className={`s-marco ${s.cuerpo}`}>
      <div className={s.vacio}>
        <span className="s-icono s-icono--sol" aria-hidden>
          <SuitcaseRolling weight="regular" />
        </span>
        <h1>Paquete no disponible</h1>
        <p>
          El paquete que buscas no existe, fue pausado por la agencia o el enlace ya no está vigente.
        </p>
        <div className={s.vacioAcciones}>
          <Link href={RUTAS_PASAJERO.paquetes} className="s-boton s-boton--sol">
            Ver todos los paquetes
          </Link>
          <Link href={RUTAS_PASAJERO.inicio} className="s-boton s-boton--claro">
            Ir al inicio
          </Link>
        </div>
      </div>
    </div>
  );
}
