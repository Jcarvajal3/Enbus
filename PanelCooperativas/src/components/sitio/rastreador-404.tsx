"use client";

import { useEffect, useRef } from "react";

import { registrarEventoSitio } from "@/lib/sitio/telemetria";

/**
 * Registra de forma silenciosa una visita 404 para detectar enlaces rotos
 * sin bloquear el render ni guardar datos personales.
 */
export function Rastreador404() {
  const enviado = useRef(false);

  useEffect(() => {
    if (enviado.current) return;
    enviado.current = true;

    registrarEventoSitio({
      evento: "404",
      rutaPath: window.location.pathname,
      meta: { referrer: document.referrer || null },
    });
  }, []);

  return null;
}
