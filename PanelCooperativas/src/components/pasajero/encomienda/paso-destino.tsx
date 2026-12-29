"use client";

// ─── Paso 1: ¿A dónde la envías? ─────────────────────────────────────────────
// Paralelo a `PasoDestino` del panel: origen y destino (mismos selectores de ciudad y botón de
// intercambio que la portada) y, debajo, las cooperativas que llevan encomiendas por esa ruta con
// su "Desde USD X,XX (1 kg)" y equivalente en bolívares BCV. El peso se escribe en "Detalles".

import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowsDownUpIcon,
  ArrowsLeftRightIcon,
  FlagIcon,
  LifebuoyIcon,
  MapPinIcon,
  PackageIcon,
  WarningCircleIcon,
  WhatsappLogoIcon,
} from "@phosphor-icons/react";
import b from "@/components/pasajero/busqueda/buscador.module.css";
import { ComboCiudad } from "@/components/pasajero/busqueda/combo-ciudad";
import { GrupoOpciones, OpcionTile } from "@/components/opcion-tile";
import { FormularioDemanda } from "@/components/sitio/formulario-demanda";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatMoney, formatNumeroVE } from "@/lib/dinero";
import { formatPesoKg } from "@/lib/peso";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import { registrarEventoSitio } from "@/lib/sitio/telemetria";
import { soporteContextualHref } from "@/lib/sitio/urls";
import { formatCiudad, formatDuracion } from "@/lib/ve.generated";
import type { Cotizacion, OpcionEnvio, RutasEnvio } from "./tipos";

export interface ErroresDestino {
  origen?: string;
  destino?: string;
}

interface Props {
  rutas: RutasEnvio;
  origen: string;
  destino: string;
  onCambiar(cambio: { origen?: string; destino?: string }): void;
  errores: ErroresDestino;
  cotizacion: Cotizacion | null;
  cotizando: boolean;
  onReintentar(): void;
  cooperativaId: string;
  onElegir(id: string): void;
  /** La cuenta es del panel de cooperativas: no puede registrar envíos aquí. */
  avisoStaff: boolean;
}

/** Monto principal y secundario de una opción (USD como principal, Bs BCV como secundario). */
export function montoOpcion(o: OpcionEnvio, tasa: number | null, fecha: string | null) {
  const base = formatMoney({
    usd: o.costoUsd,
    bs: o.costoBs,
    tasa: tasa && fecha ? { tasa, fecha } : null,
    moneda: "USD",
  });
  const secundario =
    base.secundario !== null
      ? tasa && fecha
        ? base.secundario
        : `${base.secundario} · BCV`
      : "Se paga en Bs a la tasa BCV del día";
  return { ...base, secundario };
}

/** "Máximo 25 kg y 80 × 80 × 80 cm", con lo que se conozca. */
export function limitesOpcion(o: OpcionEnvio): string | null {
  const partes: string[] = [];
  if (o.pesoMaxKg && o.pesoMaxKg > 0) partes.push(`${formatPesoKg(o.pesoMaxKg)} kg`);
  if (o.dimensionesMaxCm && o.dimensionesMaxCm > 0) {
    partes.push(`${o.dimensionesMaxCm} × ${o.dimensionesMaxCm} × ${o.dimensionesMaxCm} cm`);
  }
  return partes.length ? `Máximo ${partes.join(" y ")}` : null;
}

const CLASE_AVISO = "rounded-md bg-surface p-4 text-[15px] text-muted-foreground";

export function PasoDestino({
  rutas,
  origen,
  destino,
  onCambiar,
  errores,
  cotizacion,
  cotizando,
  onReintentar,
  cooperativaId,
  onElegir,
  avisoStaff,
}: Props) {
  const destinos = rutas.destinosPorOrigen[origen] ?? [];
  const puedeInvertir = Boolean(origen && destino && rutas.destinosPorOrigen[destino]?.some((c) => c.ciudad === origen));
  const sinRutas = rutas.origenes.length === 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Mismo selector de ciudad y botón de intercambio que el buscador de la portada. */}
      {!sinRutas && (
        <div className="rounded-xl bg-card p-5 shadow-card">
          <div className={b.ruta}>
            <ComboCiudad
              id="envio-origen"
              label="Origen"
              value={origen}
              onChange={(clave) => onCambiar({ origen: clave })}
              opciones={rutas.origenes.map((c) => c.ciudad).filter((c) => c !== destino)}
              placeholder="¿Desde dónde la envías?"
              icono={<MapPinIcon />}
              error={errores.origen}
              sinResultados="Todavía no enviamos desde esa ciudad."
            />
            <button
              type="button"
              className={b.intercambiar}
              onClick={() => onCambiar({ origen: destino, destino: origen })}
              aria-label="Intercambiar origen y destino"
              disabled={!puedeInvertir}
            >
              <ArrowsLeftRightIcon className={b.iconoH} aria-hidden />
              <ArrowsDownUpIcon className={b.iconoV} aria-hidden />
            </button>
            <ComboCiudad
              id="envio-destino"
              label="Destino"
              value={destino}
              onChange={(clave) => onCambiar({ destino: clave })}
              opciones={destinos.map((c) => c.ciudad).filter((c) => c !== origen)}
              placeholder={origen ? "¿A dónde va?" : "Elige primero el origen"}
              icono={<FlagIcon />}
              error={errores.destino}
              sinResultados="No enviamos hacia esa ciudad desde el origen elegido."
            />
          </div>
        </div>
      )}

      <div aria-live="polite" aria-busy={cotizando || undefined} className="flex flex-col gap-3">
        {cotizando ? (
          <p className={CLASE_AVISO} role="status">
            Buscando cooperativas…
          </p>
        ) : sinRutas && (!cotizacion || cotizacion.tipo === "sin_opciones") ? (
          <RecuperacionEnvio rutas={rutas} origen={origen} destino={destino} onCambiar={onCambiar} />
        ) : cotizacion ? (
          <Cooperativas
            cotizacion={cotizacion}
            rutas={rutas}
            origen={origen}
            destino={destino}
            cooperativaId={cooperativaId}
            onElegir={onElegir}
            onCambiar={onCambiar}
            onReintentar={onReintentar}
          />
        ) : (
          <p className={CLASE_AVISO}>Elige el origen y el destino para ver qué cooperativas llevan tu paquete.</p>
        )}
      </div>

      {avisoStaff && (
        <Alert variant="warning">
          <WarningCircleIcon weight="fill" aria-hidden />
          <AlertDescription>
            Esta cuenta es del panel de cooperativas. Para enviar una encomienda entra con una cuenta de pasajero.{" "}
            <a className="font-medium text-info-text underline underline-offset-4" href={`${RUTAS_PASAJERO.ingresar}?motivo=cuenta-panel`}>
              Cambiar de cuenta
            </a>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function RecuperacionEnvio({
  rutas,
  origen,
  destino,
  onCambiar,
}: {
  rutas: RutasEnvio;
  origen: string;
  destino: string;
  onCambiar(cambio: { origen?: string; destino?: string }): void;
}) {
  const hayTrayecto = Boolean(origen && destino);
  const origenTxt = origen ? formatCiudad(origen) : "";
  const destinoTxt = destino ? formatCiudad(destino) : "";

  const destinosMismoOrigen = origen
    ? (rutas.destinosPorOrigen[origen] ?? []).filter((c) => c.ciudad !== destino).slice(0, 6)
    : [];
  const corredoresAlternativos =
    destinosMismoOrigen.length === 0
      ? (rutas.corredoresActivos ?? []).filter((c) => !(c.origen === origen && c.destino === destino)).slice(0, 6)
      : [];
  const hayAlternativas = destinosMismoOrigen.length > 0 || corredoresAlternativos.length > 0;

  const soporte = soporteContextualHref({
    contexto: "encomiendas",
    mensaje: hayTrayecto
      ? `Hola, necesito enviar una encomienda de ${origenTxt} a ${destinoTxt}.`
      : "Hola, necesito consultar disponibilidad para enviar una encomienda.",
  });

  const registrarClicSoporte = () => {
    registrarEventoSitio({
      evento: "soporte_clic",
      rutaPath: "/enviar",
      origen: origen || null,
      destino: destino || null,
      meta: { vertical: "encomienda", canal: soporte.tipo },
    });
  };

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface text-foreground"
          aria-hidden
        >
          <PackageIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-[16px] leading-snug font-semibold text-foreground">
            {hayTrayecto
              ? `Aún no tenemos cooperativas habilitadas para encomiendas en ${origenTxt} → ${destinoTxt}.`
              : "Aún no tenemos cooperativas habilitadas para encomiendas en línea en este momento."}
          </p>
          <p className="text-[14px] text-muted-foreground">
            {hayAlternativas
              ? "Prueba una de nuestras rutas activas o déjanos tu contacto para avisarte apenas activemos este corredor."
              : "Déjanos tu contacto para priorizar cooperativas y avisarte apenas abramos este corredor."}
          </p>
        </div>
      </div>

      {destinosMismoOrigen.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold text-foreground">Destinos activos desde {origenTxt}</p>
          <div className="flex flex-wrap gap-2">
            {destinosMismoOrigen.map((d) => (
              <button
                key={d.ciudad}
                type="button"
                onClick={() => onCambiar({ origen, destino: d.ciudad })}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-accent-strong/30 focus-visible:outline-none"
              >
                <span>{formatCiudad(d.ciudad)}</span>
                <ArrowRightIcon className="size-3.5 text-muted-foreground" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      ) : corredoresAlternativos.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-[13px] font-semibold text-foreground">Rutas con encomiendas activas</p>
          <div className="flex flex-wrap gap-2">
            {corredoresAlternativos.map((c) => (
              <button
                key={`${c.origen}-${c.destino}`}
                type="button"
                onClick={() => onCambiar({ origen: c.origen, destino: c.destino })}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-accent-strong/30 focus-visible:outline-none"
              >
                <span>
                  {formatCiudad(c.origen)} → {formatCiudad(c.destino)}
                </span>
                <ArrowRightIcon className="size-3.5 text-muted-foreground" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <FormularioDemanda
        key={`${origen}|${destino}`}
        vertical="encomienda"
        origen={origen || undefined}
        destino={destino || undefined}
        titulo="Avísame cuando habilitemos esta ruta"
        descripcion="Registramos tu solicitud para priorizar cooperativas en este corredor."
        compacto
      />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[13px] text-muted-foreground">
        <span>¿Necesitas ayuda con otro corredor o un envío urgente?</span>
        {soporte.externo ? (
          <a
            href={soporte.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={registrarClicSoporte}
            className="inline-flex items-center gap-1.5 font-semibold text-info-text underline underline-offset-4"
          >
            <WhatsappLogoIcon className="size-4 shrink-0" aria-hidden />
            <span>Consultar por WhatsApp</span>
          </a>
        ) : (
          <Link
            href={soporte.href}
            onClick={registrarClicSoporte}
            className="inline-flex items-center gap-1.5 font-semibold text-info-text underline underline-offset-4"
          >
            <LifebuoyIcon className="size-4 shrink-0" aria-hidden />
            <span>Escribir a soporte</span>
          </Link>
        )}
      </div>
    </div>
  );
}

function Cooperativas({
  cotizacion,
  rutas,
  origen,
  destino,
  cooperativaId,
  onElegir,
  onCambiar,
  onReintentar,
}: {
  cotizacion: Cotizacion;
  rutas: RutasEnvio;
  origen: string;
  destino: string;
  cooperativaId: string;
  onElegir(id: string): void;
  onCambiar(cambio: { origen?: string; destino?: string }): void;
  onReintentar(): void;
}) {
  if (cotizacion.tipo === "limite") {
    return (
      <p className={CLASE_AVISO} role="status">
        Hiciste muchas consultas seguidas. Intenta de nuevo en {cotizacion.espera}.
      </p>
    );
  }
  if (cotizacion.tipo === "no_disponible" || cotizacion.tipo === "error") {
    return (
      <div className={`${CLASE_AVISO} flex flex-col items-start gap-3`}>
        <p>No pudimos calcular el costo en este momento.</p>
        <Button type="button" variant="outline" size="sm" onClick={onReintentar}>
          Reintentar
        </Button>
      </div>
    );
  }
  // El mensaje de un dato inválido ya se ve bajo su campo.
  if (cotizacion.tipo === "invalido") return null;
  if (cotizacion.tipo === "sin_opciones") {
    return <RecuperacionEnvio rutas={rutas} origen={origen} destino={destino} onCambiar={onCambiar} />;
  }

  const { opciones, tasa, tasaFecha } = cotizacion;
  return (
    <>
      <p className="text-[15px] font-medium">
        {opciones.length === 1 ? "1 cooperativa lleva" : `${opciones.length} cooperativas llevan`} tu paquete
      </p>
      <GrupoOpciones etiqueta="Cooperativa" className="grid gap-2 md:grid-cols-2">
        {opciones.map((o) => {
          const monto = montoOpcion(o, tasa, tasaFecha);
          const limites = limitesOpcion(o);
          const extras = [
            o.calificacion !== null && o.calificacion > 0 ? `Calificación ${formatNumeroVE(o.calificacion, 1)}` : null,
            o.duracionMin !== null && o.duracionMin > 0 ? `Viaje de unas ${formatDuracion(o.duracionMin)}` : null,
          ].filter(Boolean);
          return (
            <OpcionTile
              key={o.cooperativaId}
              seleccionado={o.cooperativaId === cooperativaId}
              onSelect={() => onElegir(o.cooperativaId)}
              titulo={o.cooperativa}
              detalle={
                <>
                  <span className="font-semibold text-foreground tabular-nums">Desde {monto.principal}</span>{" "}
                  <span>(1 kg)</span>
                  {monto.secundario && (
                    <>
                      <br />
                      <span className="tabular-nums">{monto.secundario}</span>
                    </>
                  )}
                  {limites && (
                    <>
                      <br />
                      {limites}
                    </>
                  )}
                  {extras.length > 0 && (
                    <>
                      <br />
                      {extras.join(" · ")}
                    </>
                  )}
                </>
              }
            />
          );
        })}
      </GrupoOpciones>
      <p className="text-[13px] text-muted-foreground">
        El costo final depende del peso: lo calculas en el paso de detalles y la taquilla lo confirma al pesar el paquete.
      </p>
    </>
  );
}
