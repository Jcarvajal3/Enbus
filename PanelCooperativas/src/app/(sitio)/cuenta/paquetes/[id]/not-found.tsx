import Link from "next/link";
import { Compass } from "@phosphor-icons/react/dist/ssr";
import { EstadoVacio } from "@/components/pasajero/cuenta/piezas";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";

export default function ReservaPaqueteNoEncontrada() {
  return (
    <EstadoVacio
      icono={<Compass size={28} />}
      titulo="Reserva no encontrada"
      acciones={
        <Link href={RUTAS_PASAJERO.misPaquetes} className="s-boton s-boton--tinta">
          Ir a Mis paquetes
        </Link>
      }
    >
      Puede ser de otra cuenta o tener un error en el enlace.
    </EstadoVacio>
  );
}
