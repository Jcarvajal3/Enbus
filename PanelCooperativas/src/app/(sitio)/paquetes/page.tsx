import type { Metadata } from "next";
import { Suspense } from "react";

import { CatalogoPaquetes } from "@/components/pasajero/paquetes/catalogo-paquetes";
import s from "@/components/pasajero/paquetes/paquetes-sitio.module.css";
import { formatNumeroVE } from "@/lib/dinero.generated";
import {
  buscarPaquetesPublicos,
  destinosConPaquetes,
  type OrdenPaquetes,
} from "@/lib/pasajero/paquetes";
import { tasaVigente } from "@/lib/pasajero/viajes";
import { sitioUrl } from "@/lib/sitio/urls";
import { esTipoDuracionPaquete, type TipoDuracionPaquete } from "@/lib/types/paquetes";

const TITULO = "Paquetes turísticos en bus";
const DESCRIPCION =
  "Explora full days y escapadas de varios días con agencias aliadas verificadas en Venezuela. Paga en bolívares a la tasa BCV del día.";

export const revalidate = 60;

export const metadata: Metadata = {
  title: TITULO,
  description: DESCRIPCION,
  openGraph: { title: `${TITULO} · EnBus`, description: DESCRIPCION },
  ...(sitioUrl() ? { alternates: { canonical: "/paquetes" } } : {}),
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function primerValor(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "").trim() : (v ?? "").trim();
}

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function PaginaPaquetes({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const destino = primerValor(sp.destino);
  const tipoRaw = primerValor(sp.tipo).toUpperCase();
  const tipo: TipoDuracionPaquete | "" = esTipoDuracionPaquete(tipoRaw) ? tipoRaw : "";
  const fechaRaw = primerValor(sp.fecha);
  const fecha = FECHA_RE.test(fechaRaw) ? fechaRaw : "";
  const orden: OrdenPaquetes = primerValor(sp.orden) === "precio" ? "precio" : "proxima";

  const [paquetes, destinos, tasa] = await Promise.all([
    buscarPaquetesPublicos({
      destino: destino || null,
      tipo: tipo || null,
      fecha: fecha || null,
      orden,
    }),
    destinosConPaquetes(),
    tasaVigente(),
  ]);

  return (
    <>
      <section className={s.banda} aria-labelledby="paquetes-titulo">
        <div className={`s-marco ${s.bandaInterior}`}>
          <div className={s.bandaTop}>
            <div className={s.bandaTexto}>
              <h1 id="paquetes-titulo" className={s.titulo}>
                Paquetes turísticos
              </h1>
              <p className={s.bajada}>
                Full days y escapadas organizadas con agencias verificadas en toda Venezuela.
              </p>
            </div>
            {tasa && (
              <span className={`${s.tasaPill} s-num`}>
                Tasa BCV: <strong>Bs {formatNumeroVE(tasa.tasa, 2)}</strong>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="s-marco">
        <Suspense fallback={<div className={s.cuerpo} aria-hidden />}>
          <CatalogoPaquetes
            paquetes={paquetes}
            destinos={destinos}
            tasa={tasa}
            filtros={{ destino, tipo, fecha, orden }}
          />
        </Suspense>
      </div>
    </>
  );
}
