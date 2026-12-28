import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CompraBoleto } from "@/components/pasajero/compra-boleto/compra-boleto";
import { SalidaNoDisponible } from "@/components/pasajero/compra-boleto/salida-no-disponible";
import { leerCuentaActual } from "@/lib/auth/cuenta";
import { destinoAlIngresar } from "@/lib/auth/destino";
import { leerMetodosPago, leerTasaVigente } from "@/lib/pasajero/pagos";
import { obtenerPasajero } from "@/lib/pasajero/sesion";
import { asientosOcupadosPublicos, viajePublico } from "@/lib/pasajero/viajes";
import { fechaVE } from "@/lib/ve.generated";

export const metadata: Metadata = {
  title: "Comprar boleto",
  description: "Elige tus asientos, indica quién viaja y paga tu boleto de bus.",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ComprarBoletoPage({ params }: { params: Promise<{ viajeId: string }> }) {
  const { viajeId } = await params;
  if (!UUID.test(viajeId)) notFound();

  // Sin sesión se puede elegir asiento e indicar quién viaja; la cuenta se pide justo antes de pagar.
  // Una cuenta del panel (taquillero/admin) entra en modo vista previa: ve el mapa y el flujo sin reservar.
  const pasajero = await obtenerPasajero();
  const esStaff = Boolean(pasajero && !pasajero.esPasajero);
  const esPasajero = Boolean(pasajero && pasajero.esPasajero);

  let modoVistaPrevia: { correo: string | null; destinoPanel: string } | null = null;
  if (esStaff && pasajero) {
    const cuenta = await leerCuentaActual();
    const destinoPanel =
      cuenta.estado === "ok"
        ? (destinoAlIngresar(cuenta) ?? "/ingresar")
        : (destinoAlIngresar({ rol: pasajero.rol, cooperativaId: null }) ?? "/ingresar");
    modoVistaPrevia = {
      correo: pasajero.email,
      destinoPanel,
    };
  }

  const viaje = await viajePublico(viajeId);
  if (!viaje) notFound();
  if (!viaje.vendible) {
    return <SalidaNoDisponible origen={viaje.origen} destino={viaje.destino} fecha={fechaVE(viaje.salida)} />;
  }

  const [metodos, tasa, ocupadosIniciales] = await Promise.all([
    esPasajero ? leerMetodosPago(viaje.cooperativa.id) : Promise.resolve([]),
    leerTasaVigente(),
    asientosOcupadosPublicos(viajeId),
  ]);

  return (
    <CompraBoleto
      viaje={viaje}
      metodos={metodos}
      tasa={tasa}
      ocupadosIniciales={ocupadosIniciales}
      modoVistaPrevia={modoVistaPrevia}
      comprador={
        esPasajero && pasajero
          ? {
              nombre: pasajero.nombre,
              cedula: pasajero.cedula,
              telefono: pasajero.telefono,
              perfilCompleto: pasajero.perfilCompleto,
            }
          : null
      }
    />
  );
}
