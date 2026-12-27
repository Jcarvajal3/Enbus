import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { CompraBoleto } from "@/components/pasajero/compra-boleto/compra-boleto";
import { SalidaNoDisponible } from "@/components/pasajero/compra-boleto/salida-no-disponible";
import { leerMetodosPago, leerTasaVigente } from "@/lib/pasajero/pagos";
import { MOTIVO_CUENTA_PANEL, obtenerPasajero } from "@/lib/pasajero/sesion";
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
  // Una cuenta del panel (taquillero/admin) sí ve el aviso de inmediato para no hacerle perder tiempo.
  const pasajero = await obtenerPasajero();
  if (pasajero && !pasajero.esPasajero) {
    redirect(`/ingresar?motivo=${MOTIVO_CUENTA_PANEL}`);
  }

  const viaje = await viajePublico(viajeId);
  if (!viaje) notFound();
  if (!viaje.vendible) {
    return <SalidaNoDisponible origen={viaje.origen} destino={viaje.destino} fecha={fechaVE(viaje.salida)} />;
  }

  const [metodos, tasa, ocupadosIniciales] = await Promise.all([
    pasajero ? leerMetodosPago(viaje.cooperativa.id) : Promise.resolve([]),
    leerTasaVigente(),
    asientosOcupadosPublicos(viajeId),
  ]);

  return (
    <CompraBoleto
      viaje={viaje}
      metodos={metodos}
      tasa={tasa}
      ocupadosIniciales={ocupadosIniciales}
      comprador={
        pasajero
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
