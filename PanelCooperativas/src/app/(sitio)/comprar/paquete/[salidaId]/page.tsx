import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CompraPaquete } from "@/components/pasajero/compra-paquete/compra-paquete";
import { SalidaNoDisponiblePaquete } from "@/components/pasajero/compra-paquete/salida-no-disponible";
import { obtenerSalidaParaCompra } from "@/lib/pasajero/paquetes";
import { urlComprarPaquete } from "@/lib/pasajero/rutas";
import { exigirPasajero } from "@/lib/pasajero/sesion";
import { obtenerTasaBCV } from "@/lib/tasa-bcv";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import CargandoCompraPaquete from "./loading";

export const metadata: Metadata = {
  title: "Reservar paquete turístico",
  description: "Completa los datos de los viajeros y reporta tu pago para apartar tu paquete turístico.",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ComprarPaquetePage({
  params,
  searchParams,
}: {
  params: Promise<{ salidaId: string }>;
  searchParams: Promise<{ personas?: string | string[] }>;
}) {
  const { salidaId } = await params;
  if (!UUID_RE.test(salidaId)) notFound();

  const pasajero = await exigirPasajero(urlComprarPaquete(salidaId));
  const { personas: personasCrudo } = await searchParams;
  const personasStr = Array.isArray(personasCrudo) ? personasCrudo[0] : personasCrudo;
  const personasPedidas = Math.trunc(Number(personasStr));

  const [info, tasaBCV] = await Promise.all([
    obtenerSalidaParaCompra(salidaId),
    obtenerTasaBCV(),
  ]);

  if (!info || !info.vendible) {
    return <SalidaNoDisponiblePaquete titulo={info?.paquete.titulo} slug={info?.paquete.slug} />;
  }

  const maxPersonas = Math.max(
    1,
    Math.min(info.salida.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA)
  );
  const personasIniciales =
    Number.isFinite(personasPedidas) && personasPedidas >= 1
      ? Math.min(personasPedidas, maxPersonas)
      : 1;

  const tasa = tasaBCV ? { tasa: tasaBCV.tasa, fecha: tasaBCV.fecha } : null;

  return (
    <Suspense fallback={<CargandoCompraPaquete />}>
      <CompraPaquete
        info={info}
        personasIniciales={personasIniciales}
        tasa={tasa}
        comprador={{
          nombre: pasajero.nombre,
          cedula: pasajero.cedula,
          telefono: pasajero.telefono,
          perfilCompleto: pasajero.perfilCompleto,
        }}
      />
    </Suspense>
  );
}
