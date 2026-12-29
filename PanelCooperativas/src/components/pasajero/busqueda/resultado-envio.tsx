"use client";

import Link from "next/link";
import { ArrowRight, Lifebuoy, Package, Star, WhatsappLogo } from "@phosphor-icons/react";

import type { EstadoCotizacion } from "@/app/(sitio)/acciones";
import type { RutasEnvio } from "@/components/pasajero/encomienda/tipos";
import { FormularioDemanda } from "@/components/sitio/formulario-demanda";
import { fechaTasaCorta, formatBs, formatNumeroVE, formatUsd } from "@/lib/dinero.generated";
import { urlEnviar } from "@/lib/pasajero/rutas";
import { registrarEventoSitio } from "@/lib/sitio/telemetria";
import { soporteContextualHref } from "@/lib/sitio/urls";
import { formatCiudad, formatDuracion } from "@/lib/ve.generated";
import s from "./buscador.module.css";

/** Respuesta del cotizador de encomiendas: una opción por cooperativa, de la más barata a la más cara. */
export function ResultadoEnvio({
  estado,
  origen,
  destino,
  rutasEnvio,
}: {
  estado: EstadoCotizacion;
  origen: string;
  destino: string;
  /** Cobertura activa opcional (si no se pasa, usa las alternativas devueltas por `cotizarEnvio`). */
  rutasEnvio?: RutasEnvio;
}) {
  if (estado.tipo === "limite") {
    return (
      <p className={s.vacio} data-tono="error">
        Hiciste muchas cotizaciones seguidas. Intenta de nuevo en {estado.espera}.
      </p>
    );
  }
  if (estado.tipo === "no_disponible" || estado.tipo === "error" || estado.tipo === "invalido") {
    return (
      <p className={s.vacio} data-tono="error">
        No pudimos calcular el costo en este momento. Intenta de nuevo en unos minutos.
      </p>
    );
  }
  if (estado.tipo === "sin_opciones") {
    const origenTxt = formatCiudad(origen);
    const destinoTxt = formatCiudad(destino);

    const destinosMismoOrigen = (
      rutasEnvio?.destinosPorOrigen[origen]?.map((c) => c.ciudad) ??
      estado.destinosDesdeOrigen ??
      []
    )
      .filter((c) => c !== destino)
      .slice(0, 6);

    const corredoresAlternativos =
      destinosMismoOrigen.length === 0
        ? (rutasEnvio?.corredoresActivos ?? estado.corredoresActivos ?? [])
            .filter((c) => !(c.origen === origen && c.destino === destino))
            .slice(0, 6)
        : [];

    const soporte = soporteContextualHref({
      contexto: "encomiendas",
      mensaje: `Hola, necesito enviar una encomienda de ${origenTxt} a ${destinoTxt}.`,
    });

    const registrarClicSoporte = () => {
      registrarEventoSitio({
        evento: "soporte_clic",
        rutaPath: "/",
        origen,
        destino,
        meta: { vertical: "encomienda", canal: soporte.tipo },
      });
    };

    return (
      <div className="flex flex-col gap-4 rounded-xl border border-[var(--s-line)] bg-[var(--s-canvas)] p-4 text-[var(--s-ink)]">
        <div className="flex items-start gap-3">
          <span className="s-icono s-icono--coral" aria-hidden>
            <Package />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="text-[15px] leading-snug font-semibold text-[var(--s-ink)]">
              Aún no tenemos cooperativas habilitadas para encomiendas en {origenTxt} → {destinoTxt}.
            </p>
            <p className="text-[14px] text-[var(--s-muted)]">
              {destinosMismoOrigen.length > 0 || corredoresAlternativos.length > 0
                ? "Puedes revisar una ruta con cobertura activa o dejar tus datos para avisarte cuando habilitemos esta."
                : "Déjanos tu contacto y te avisaremos apenas habilitemos cooperativas en este corredor."}
            </p>
          </div>
        </div>

        {destinosMismoOrigen.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-[var(--s-ink)]">Destinos activos desde {origenTxt}</p>
            <div className="flex flex-wrap gap-2">
              {destinosMismoOrigen.map((d) => (
                <Link
                  key={d}
                  href={urlEnviar({ origen, destino: d })}
                  className="s-chip s-chip--cielo min-h-9 rounded-full px-3 text-[13px] no-underline hover:underline"
                >
                  <span>{formatCiudad(d)}</span>
                  <ArrowRight aria-hidden weight="bold" />
                </Link>
              ))}
            </div>
          </div>
        ) : corredoresAlternativos.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold text-[var(--s-ink)]">Rutas con encomiendas activas</p>
            <div className="flex flex-wrap gap-2">
              {corredoresAlternativos.map((c) => (
                <Link
                  key={`${c.origen}-${c.destino}`}
                  href={urlEnviar({ origen: c.origen, destino: c.destino })}
                  className="s-chip s-chip--cielo min-h-9 rounded-full px-3 text-[13px] no-underline hover:underline"
                >
                  <span>
                    {formatCiudad(c.origen)} → {formatCiudad(c.destino)}
                  </span>
                  <ArrowRight aria-hidden weight="bold" />
                </Link>
              ))}
            </div>
          </div>
        ) : null}

        <FormularioDemanda
          key={`${origen}|${destino}`}
          vertical="encomienda"
          origen={origen}
          destino={destino}
          titulo="Avísame cuando habilitemos esta ruta"
          descripcion="Registramos tu solicitud para priorizar cooperativas en este corredor."
          compacto
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--s-line)] pt-3 text-[13px] text-[var(--s-muted)]">
          <span>¿Necesitas consultar otro envío o hablar con soporte?</span>
          {soporte.externo ? (
            <a
              href={soporte.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={registrarClicSoporte}
              className="s-enlace inline-flex items-center gap-1.5"
            >
              <WhatsappLogo size={16} aria-hidden />
              <span>Consultar por WhatsApp</span>
            </a>
          ) : (
            <Link href={soporte.href} onClick={registrarClicSoporte} className="s-enlace inline-flex items-center gap-1.5">
              <Lifebuoy size={16} aria-hidden />
              <span>Ir al centro de ayuda</span>
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <p className={s.resultadosTitulo}>
        {estado.opciones.length === 1 ? "1 cooperativa lleva" : `${estado.opciones.length} cooperativas llevan`} tu paquete de{" "}
        {formatNumeroVE(estado.pesoKg, estado.pesoKg % 1 === 0 ? 0 : 2)} kg de {formatCiudad(origen)} a{" "}
        {formatCiudad(destino)}
      </p>
      <ul className={s.opciones}>
        {estado.opciones.map((o) => (
          <li key={o.cooperativaId} className={s.opcionEnvio}>
            <p className={s.opcionEnvioNombre}>{o.cooperativa}</p>
            <p className={s.opcionEnvioMeta}>
              {o.calificacion !== null && o.calificacion > 0 && (
                <span>
                  <Star weight="fill" aria-hidden style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
                  {formatNumeroVE(o.calificacion, 1)}
                </span>
              )}
              {o.duracionMin !== null && o.duracionMin > 0 && <span>Aprox. {formatDuracion(o.duracionMin)}</span>}
            </p>
            <p className={`${s.opcionEnvioPrecio} s-num`}>
              <strong>{formatUsd(o.costoUsd)}</strong>
              {o.costoBs !== null ? (
                <span>
                  ≈ {formatBs(o.costoBs)} · BCV{estado.tasaFecha ? ` ${fechaTasaCorta(estado.tasaFecha)}` : ""}
                </span>
              ) : (
                <span>Se paga en Bs a la tasa BCV del día</span>
              )}
            </p>
            <div className={s.opcionEnvioAccion}>
              <Link
                href={urlEnviar({ origen, destino, peso: estado.pesoKg })}
                className="s-boton s-boton--tinta s-boton--sm"
              >
                Enviar con {o.cooperativa}
                <ArrowRight aria-hidden weight="bold" />
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <p className={s.aviso}>
        Es un estimado según el peso que escribiste. El costo final lo confirma la taquilla al pesar el paquete.
      </p>
    </>
  );
}
