import Link from "next/link";
import { CompassIcon } from "@phosphor-icons/react/dist/ssr";

import { RUTAS_PASAJERO, urlPaquete } from "@/lib/pasajero/rutas";
import s from "@/components/pasajero/compra-boleto/compra.module.css";

export function SalidaNoDisponiblePaquete({
  titulo,
  slug,
}: {
  titulo?: string | null;
  slug?: string | null;
}) {
  return (
    <div className="s-marco">
      <section className={s.vacio} aria-labelledby="salida-paquete-no-disponible">
        <span className="s-icono s-icono--sol" aria-hidden>
          <CompassIcon weight="regular" />
        </span>
        <h1 id="salida-paquete-no-disponible">Salida no disponible</h1>
        <p>
          {titulo
            ? `Esta fecha de "${titulo}" ya no tiene cupos abiertos o fue cerrada por la agencia.`
            : "Esta salida ya no está disponible para reservar. Puedes explorar otras fechas y paquetes."}
        </p>
        <div className={s.vacioAcciones}>
          {slug && (
            <Link href={urlPaquete(slug)} className="s-boton s-boton--sol s-boton--lg">
              Ver otras fechas
            </Link>
          )}
          <Link
            href={RUTAS_PASAJERO.paquetes}
            className={slug ? "s-boton s-boton--claro s-boton--lg" : "s-boton s-boton--sol s-boton--lg"}
          >
            Explorar paquetes
          </Link>
        </div>
      </section>
    </div>
  );
}
