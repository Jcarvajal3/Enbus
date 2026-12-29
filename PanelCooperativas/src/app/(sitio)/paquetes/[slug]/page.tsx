import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { DetallePaquete } from "@/components/pasajero/paquetes/detalle-paquete";
import { obtenerPaquetePublicoPorSlug } from "@/lib/pasajero/paquetes";
import { urlPaquete } from "@/lib/pasajero/rutas";
import { tasaVigente } from "@/lib/pasajero/viajes";
import { sitioUrl } from "@/lib/sitio/urls";
import { textoDuracionPaquete, urlFotoPaquete } from "@/lib/types/paquetes";

export const revalidate = 60;

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const paquete = await obtenerPaquetePublicoPorSlug(slug);
  if (!paquete) {
    return {
      title: "Paquete no disponible",
      description: "Este paquete turístico no existe o ya no se encuentra publicado.",
    };
  }

  const destino = formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino);
  const titulo = `${paquete.titulo} · ${destino}`;
  const descripcion =
    paquete.descripcion_corta ??
    `${textoDuracionPaquete(paquete)} hacia ${destino} con ${paquete.agencia.nombre}.`;
  const portada = urlFotoPaquete(paquete.fotos[0]);

  return {
    title: titulo,
    description: descripcion,
    openGraph: {
      title: `${titulo} · EnBus`,
      description: descripcion,
      ...(portada ? { images: [{ url: portada, alt: paquete.titulo }] } : {}),
    },
    ...(sitioUrl() ? { alternates: { canonical: urlPaquete(paquete.slug) } } : {}),
  };
}

export default async function PaginaDetallePaquete({ params }: { params: Params }) {
  const { slug } = await params;
  const [paquete, tasa] = await Promise.all([
    obtenerPaquetePublicoPorSlug(slug),
    tasaVigente(),
  ]);

  if (!paquete) notFound();

  return <DetallePaquete paquete={paquete} tasa={tasa} />;
}
