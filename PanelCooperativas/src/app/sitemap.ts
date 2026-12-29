import type { MetadataRoute } from "next";

import { slugsPaquetesPublicados } from "@/lib/pasajero/paquetes";
import { RUTAS_PASAJERO, urlPaquete } from "@/lib/pasajero/rutas";
import { RUTAS_LEGALES, RUTAS_PANEL, RUTAS_SITIO, sitioUrl } from "@/lib/sitio/urls";

// Sin NEXT_PUBLIC_SITIO_URL no hay URLs absolutas que publicar: el sitemap queda vacío.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const url = sitioUrl();
  if (!url) return [];

  const slugs = await slugsPaquetesPublicados();

  return [
    { url: `${url}/`, changeFrequency: "daily", priority: 1 },
    { url: `${url}${RUTAS_PASAJERO.viajes}`, changeFrequency: "daily", priority: 0.9 },
    { url: `${url}${RUTAS_PASAJERO.paquetes}`, changeFrequency: "daily", priority: 0.9 },
    ...slugs.map((slug) => ({
      url: `${url}${urlPaquete(slug)}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    { url: `${url}${RUTAS_PASAJERO.enviar}`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${url}${RUTAS_SITIO.cooperativas}`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${url}${RUTAS_SITIO.ayuda}`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${url}${RUTAS_PANEL.registro}`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${url}${RUTAS_LEGALES.terminos}`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${url}${RUTAS_LEGALES.privacidad}`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${url}${RUTAS_LEGALES.eliminarCuenta}`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
