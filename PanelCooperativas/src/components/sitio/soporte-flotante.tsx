"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lifebuoy, WhatsappLogo } from "@phosphor-icons/react";

import { registrarEventoSitio } from "@/lib/sitio/telemetria";
import { RUTAS_SITIO, soporteContextualHref } from "@/lib/sitio/urls";
import estilos from "./soporte-flotante.module.css";

interface ContextoSoporte {
  contexto: string;
  mensaje: string;
}

function contextoPorRuta(pathname: string): ContextoSoporte {
  if (pathname.startsWith("/viajes") || pathname.startsWith("/comprar/boleto")) {
    return {
      contexto: "pasajes",
      mensaje: "Hola, necesito ayuda para buscar o comprar un pasaje en EnBus.",
    };
  }
  if (pathname.startsWith("/paquetes") || pathname.startsWith("/comprar/paquete")) {
    return {
      contexto: "paquetes",
      mensaje: "Hola, necesito ayuda con un paquete turístico en EnBus.",
    };
  }
  if (pathname.startsWith("/enviar")) {
    return {
      contexto: "encomiendas",
      mensaje: "Hola, necesito ayuda para enviar o rastrear una encomienda en EnBus.",
    };
  }
  if (pathname.startsWith("/cuenta")) {
    return {
      contexto: "cuenta",
      mensaje: "Hola, necesito ayuda con mi cuenta o mis reservas en EnBus.",
    };
  }
  return {
    contexto: "general",
    mensaje: "Hola, tengo una pregunta sobre EnBus.",
  };
}

/**
 * Botón discreto y contextual de soporte en el sitio público.
 * Si hay WhatsApp configurado abre el chat con mensaje prellenado; si no, abre `/ayuda?contexto=…`.
 */
export function SoporteFlotante() {
  const pathname = usePathname() || "/";

  if (pathname === RUTAS_SITIO.ayuda || pathname.startsWith(`${RUTAS_SITIO.ayuda}/`)) {
    return null;
  }

  const enFlujo = pathname.startsWith("/comprar/") || pathname.startsWith("/enviar");
  const { contexto, mensaje } = contextoPorRuta(pathname);
  const destino = soporteContextualHref({ contexto, mensaje });

  const registrarClic = () => {
    registrarEventoSitio({
      evento: "soporte_clic",
      rutaPath: pathname,
      meta: { contexto, canal: destino.tipo },
    });
  };

  if (destino.externo) {
    return (
      <a
        href={destino.href}
        target="_blank"
        rel="noopener noreferrer"
        className={estilos.boton}
        data-flujo={enFlujo ? "true" : undefined}
        aria-label="Contactar soporte por WhatsApp"
        onClick={registrarClic}
      >
        <WhatsappLogo weight="fill" aria-hidden />
        <span>Ayuda</span>
      </a>
    );
  }

  return (
    <Link
      href={destino.href}
      className={estilos.boton}
      data-flujo={enFlujo ? "true" : undefined}
      aria-label="Abrir centro de ayuda"
      onClick={registrarClic}
    >
      <Lifebuoy weight="fill" aria-hidden />
      <span>Ayuda</span>
    </Link>
  );
}
