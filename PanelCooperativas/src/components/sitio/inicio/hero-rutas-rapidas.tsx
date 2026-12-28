"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { ArrowRight } from "@phosphor-icons/react";

import { formatNumeroVE, usdABs, type TasaRef } from "@/lib/dinero.generated";
import { urlViajes } from "@/lib/pasajero/rutas";
import type { RutaPopular } from "@/lib/sitio/consultas";
import {
  EXPERIMENTO_HERO_RUTAS,
  obtenerVarianteExperimento,
  registrarConversionExperimento,
  registrarExposicionUnaVez,
  type VarianteHeroRutas,
} from "@/lib/sitio/experimentos";
import { registrarEventoSitio } from "@/lib/sitio/telemetria";
import { formatCiudad } from "@/lib/ve.generated";
import s from "./hero.module.css";

const VARIANTES: readonly VarianteHeroRutas[] = ["control", "rutas_destacadas"];
let varianteClienteCache: VarianteHeroRutas | null = null;

function suscribirVacio() {
  return () => {};
}

function snapshotServidor(): VarianteHeroRutas {
  return "control";
}

function snapshotCliente(): VarianteHeroRutas {
  if (varianteClienteCache === null) {
    varianteClienteCache = obtenerVarianteExperimento(EXPERIMENTO_HERO_RUTAS, VARIANTES);
  }
  return varianteClienteCache;
}

function formatUsdCorto(usd: number): string {
  const esEntero = Math.abs(usd - Math.round(usd)) < 0.005;
  return `$${formatNumeroVE(usd, esEntero ? 0 : 2)}`;
}

/**
 * Accesos rápidos a rutas con salidas activas debajo del buscador del hero.
 * Integra el experimento A/B `EXPERIMENTO_HERO_RUTAS` (control vs rutas_destacadas).
 */
export function HeroRutasRapidas({
  rutas,
  tasa,
}: {
  rutas: RutaPopular[];
  tasa?: TasaRef | null;
}) {
  const variante = useSyncExternalStore(suscribirVacio, snapshotCliente, snapshotServidor);

  useEffect(() => {
    if (rutas.length === 0) return;
    registrarExposicionUnaVez(EXPERIMENTO_HERO_RUTAS, variante);
  }, [rutas.length, variante]);

  if (rutas.length === 0) return null;

  const esDestacadas = variante === "rutas_destacadas";
  const rotulo = esDestacadas
    ? "Rutas activas hoy · elige y ve asientos al instante"
    : "Rutas populares";

  return (
    <div className={s.rutasRapidas} aria-label="Rutas activas populares">
      <p className={s.rutasRotulo}>{rotulo}</p>
      <ul className={s.rutasLista}>
        {rutas.map((r) => {
          const origen = formatCiudad(r.ciudad_origen);
          const destino = formatCiudad(r.ciudad_destino);
          const href = urlViajes({ origen: r.ciudad_origen, destino: r.ciudad_destino });
          const bsRef =
            tasa && Number.isFinite(tasa.tasa) && tasa.tasa > 0
              ? `≈ Bs ${formatNumeroVE(usdABs(r.desde_usd, tasa.tasa), 0)} a tasa BCV`
              : undefined;

          return (
            <li key={`${r.ciudad_origen}-${r.ciudad_destino}`} className={s.rutaItem}>
              <Link
                href={href}
                className={s.rutaChip}
                title={bsRef ? `${origen} a ${destino} · Desde ${formatUsdCorto(r.desde_usd)} (${bsRef})` : undefined}
                onClick={() => {
                  registrarEventoSitio({
                    evento: "clic_ruta_hero",
                    rutaPath: "/",
                    origen: r.ciudad_origen,
                    destino: r.ciudad_destino,
                    experimento: EXPERIMENTO_HERO_RUTAS,
                    variante,
                  });
                  registrarConversionExperimento(EXPERIMENTO_HERO_RUTAS, variante, {
                    origen: r.ciudad_origen,
                    destino: r.ciudad_destino,
                    desde_usd: r.desde_usd,
                  });
                }}
              >
                <span className={s.rutaTrayecto}>
                  <span>{origen}</span>
                  <ArrowRight weight="bold" aria-hidden="true" className={s.rutaFlecha} />
                  <span>{destino}</span>
                </span>
                {esDestacadas && (
                  <span className={`${s.rutaPrecio} s-num`}>
                    Desde {formatUsdCorto(r.desde_usd)}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
