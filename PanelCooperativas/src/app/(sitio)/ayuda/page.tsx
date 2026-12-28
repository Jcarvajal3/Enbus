import type { Metadata } from "next";

import { obtenerPasajero } from "@/lib/pasajero/sesion";
import { correoSoporte, RUTAS_SITIO, sitioUrl, soporteWhatsApp } from "@/lib/sitio/urls";
import type { CategoriaSoporte } from "./acciones";
import { AyudaClient } from "./ayuda-client";

const url = sitioUrl();

export const metadata: Metadata = {
  title: "Centro de ayuda",
  description:
    "Guías prácticas sobre pasajes en bus, tasa BCV, Pago Móvil, boletos QR, encomiendas y cancelaciones en EnBus, además de soporte directo.",
  ...(url ? { alternates: { canonical: `${url}${RUTAS_SITIO.ayuda}` } } : {}),
};

function categoriaDesdeContexto(contextoRaw: string | undefined): CategoriaSoporte {
  const ctx = (contextoRaw ?? "").trim().toLowerCase();
  if (ctx === "pago" || ctx === "pagos" || ctx === "pago-movil") return "PAGO";
  if (ctx === "boleto" || ctx === "boletos" || ctx === "pasajes" || ctx === "viajes") return "BOLETO";
  if (ctx === "encomienda" || ctx === "encomiendas" || ctx === "envio" || ctx === "envios") return "ENCOMIENDA";
  if (ctx === "paquete" || ctx === "paquetes") return "PAQUETE";
  if (ctx === "cuenta" || ctx === "perfil" || ctx === "eliminacion-cuenta") return "CUENTA";
  if (ctx === "otro") return "OTRO";
  return "BOLETO";
}

export default async function AyudaPage({
  searchParams,
}: {
  searchParams: Promise<{ contexto?: string; codigo?: string }>;
}) {
  const sp = await searchParams;
  const contexto = typeof sp.contexto === "string" ? sp.contexto.trim().slice(0, 40) : "";
  const codigoInicial = typeof sp.codigo === "string" ? sp.codigo.trim().slice(0, 60) : "";
  const categoriaInicial = categoriaDesdeContexto(contexto);
  const rutaOrigen = contexto ? `${RUTAS_SITIO.ayuda}?contexto=${encodeURIComponent(contexto)}` : RUTAS_SITIO.ayuda;

  let pasajero: { nombre: string; contacto: string } | null = null;
  try {
    const sesion = await obtenerPasajero();
    if (sesion) {
      pasajero = {
        nombre: sesion.nombre,
        contacto: sesion.telefono ?? sesion.email ?? "",
      };
    }
  } catch {
    pasajero = null;
  }

  const whatsappHref = soporteWhatsApp("Hola, necesito ayuda con EnBus.");
  const correo = correoSoporte();

  return (
    <AyudaClient
      categoriaInicial={categoriaInicial}
      codigoInicial={codigoInicial}
      rutaOrigen={rutaOrigen}
      pasajero={pasajero}
      whatsappHref={whatsappHref}
      correo={correo}
    />
  );
}
