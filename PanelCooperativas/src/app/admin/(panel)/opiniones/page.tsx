export const dynamic = "force-dynamic";

import { ChatCircleText } from "@phosphor-icons/react/dist/ssr";
import { fetchOpiniones } from "@/lib/data/admin-opiniones";
import { PageHeader } from "@/components/page-header";
import { KpiCard } from "@/components/kpi-card";
import { OpinionesTable } from "@/components/admin/opiniones/opiniones-table";
import { ICONO_RESPUESTA_OPINION } from "@/components/admin/opiniones/iconos";
import { formatNumeroVE } from "@/lib/dinero";
import {
  ETIQUETA_TIPO_OPINION,
  RESPUESTAS_OPINION,
  esRespuestaOpinion,
  esTipoOpinion,
  etiquetaRespuestaOpinion,
} from "@/lib/opiniones";
import { porcentajeOpinion } from "@/lib/types/admin-opiniones";

interface PageProps {
  searchParams: Promise<{ tipo?: string; respuesta?: string; pagina?: string }>;
}

export default async function AdminOpinionesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const tipo = esTipoOpinion(params.tipo) ? params.tipo : "";
  const respuesta = esRespuestaOpinion(params.respuesta) ? params.respuesta : "";
  const pagina = Math.max(1, Number.parseInt(params.pagina ?? "1", 10) || 1);

  // Filtros y paginación se resuelven en el servidor; el resumen sigue el filtro de tipo.
  const resultado = await fetchOpiniones({ tipo, respuesta, pagina });
  const { resumen } = resultado;

  /** Enlace de una tarjeta: filtra la lista por esa respuesta (conserva el tipo). */
  const hrefRespuesta = (clave: string) => {
    const qs = new URLSearchParams({ ...(tipo ? { tipo } : {}), respuesta: clave });
    return `/admin/opiniones?${qs.toString()}`;
  };

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Opiniones" description="Lo que dicen los pasajeros al terminar una compra en la web." />

      <section aria-label="Resumen de opiniones" className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-5">
        <div className="col-span-2 lg:col-span-1">
          <KpiCard
            title={tipo ? `Opiniones · ${ETIQUETA_TIPO_OPINION[tipo]}` : "Opiniones"}
            value={formatNumeroVE(resumen.total, 0)}
            icon={ChatCircleText}
            description={`${formatNumeroVE(resumen.ultimos30Dias, 0)} en los últimos 30 días`}
          />
        </div>
        {RESPUESTAS_OPINION.map((r) => {
          const cantidad = resumen.porRespuesta[r.clave];
          return (
            <KpiCard
              key={r.clave}
              title={etiquetaRespuestaOpinion(r.clave)}
              value={formatNumeroVE(cantidad, 0)}
              icon={ICONO_RESPUESTA_OPINION[r.clave]}
              tono="mint"
              detail={resumen.total > 0 ? `${porcentajeOpinion(cantidad, resumen.total)} del total` : null}
              href={respuesta === r.clave || cantidad === 0 ? undefined : hrefRespuesta(r.clave)}
              accion="Ver"
            />
          );
        })}
      </section>

      <OpinionesTable key={`${tipo}-${respuesta}`} resultado={resultado} tipo={tipo} respuesta={respuesta} />
    </div>
  );
}
