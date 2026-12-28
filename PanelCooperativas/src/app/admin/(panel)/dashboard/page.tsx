import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import {
  ArrowRight,
  Buildings,
  ClipboardText,
  CurrencyDollar,
  Package,
  Ticket,
  TrendUp,
  Warning,
} from "@phosphor-icons/react/dist/ssr";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/icon-tile";
import {
  fetchDashboardKPIs,
  fetchActivityLast30Days,
  fetchTop5Cooperativas,
  fetchRutasPopulares,
  fetchIncidenciasRecientes,
} from "@/lib/data/admin-dashboard";
import { calcularDelta, formatIngresos, type IngresosResumen } from "@/lib/types/admin-dashboard";
import { formatNumeroVE } from "@/lib/dinero";
import { Monto } from "@/components/monto";
import { SectionLabel } from "@/components/section-label";
import { KpiCard } from "@/components/kpi-card";
import { obtenerTasaBCV } from "@/lib/tasa-bcv";
import { ErrorRefrescar } from "@/components/admin/error-refrescar";
import { DashboardCharts } from "@/components/admin/dashboard/dashboard-charts";
import { IncidenciasRecientesTable } from "@/components/admin/dashboard/incidencias-recientes-table";

export const dynamic = "force-dynamic";

// El ErrorState de una tarjeta de KPI se apila (la columna es angosta) y ocupa su alto.
const ERROR_KPI = "h-full md:flex-col md:items-start md:justify-between";

export default async function AdminDashboardPage() {
  // La tasa se lee primero: los KPIs la usan para convertir a Bs los pagos antiguos.
  const tasa = await obtenerTasaBCV();

  const [kpis, activityData, topCooperativas, rutasPopulares, incidencias] = await Promise.all([
    fetchDashboardKPIs(tasa?.tasa ?? null),
    fetchActivityLast30Days(),
    fetchTop5Cooperativas(),
    fetchRutasPopulares(),
    fetchIncidenciasRecientes(),
  ]);

  const ingresos = formatIngresos(kpis.ingresos_hoy);
  // El delta de los montos compara el USD de referencia (no depende de la tasa de cada día).
  const deltaIngresos =
    kpis.ingresos_hoy.error || kpis.ayer.ingresos.error ? null : calcularDelta(kpis.ingresos_hoy.usd, kpis.ayer.ingresos.usd);

  const solicitudes = kpis.solicitudes_pendientes;
  const alertas = kpis.alertas_amarillas_abiertas;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Resumen" description="Actividad de EnBus hoy (hora de Venezuela)." />

      {/* Lo urgente primero: lo que espera una respuesta del equipo. */}
      <section aria-labelledby="dash-revisar" className="flex flex-col gap-4">
        <SectionLabel id="dash-revisar">Por revisar</SectionLabel>
        <div className="grid grid-cols-2 gap-3 md:gap-4">
          <KpiCard
            title="Solicitudes por revisar"
            value={kpis.error_solicitudes ? "—" : formatNumeroVE(solicitudes, 0)}
            icon={ClipboardText}
            variant={solicitudes > 0 ? "warning" : "default"}
            description={solicitudes > 0 ? "Esperan tu respuesta" : "Ninguna en espera"}
            href="/admin/solicitudes"
            accion={solicitudes > 0 ? "Revisar" : "Ver"}
          />
          <KpiCard
            title="Más de 72 h en tránsito"
            value={kpis.error_alertas ? "—" : formatNumeroVE(alertas, 0)}
            icon={Warning}
            variant={alertas > 0 ? "warning" : "default"}
            description="Encomiendas sin resolver"
            href="/admin/incidencias?tipo=ALERTA_AMARILLA"
            accion={alertas > 0 ? "Revisar" : "Ver"}
          />
        </div>
      </section>

      {/* Finanzas de hoy (montos en Bs con su referencia en USD). */}
      <section aria-labelledby="dash-finanzas" className="flex flex-col gap-4">
        <SectionLabel id="dash-finanzas">Finanzas de hoy</SectionLabel>
        <div className="grid grid-cols-1 gap-4">
          <KpiCard
            grande
            title="Ingresos brutos"
            value={<MontoKPI resumen={kpis.ingresos_hoy} texto={ingresos} />}
            detail={kpis.ingresos_hoy.error ? ingresos.secundario : kpis.ingresos_hoy.pagos > 0 ? "A la tasa de cada pago" : null}
            delta={deltaIngresos}
            icon={CurrencyDollar}
            tono="mint"
            description="Pagos aprobados hoy"
          />
        </div>
      </section>

      {/* Operación de hoy. Boletos antes que Encomiendas (D2). */}
      <section aria-labelledby="dash-operacion" className="flex flex-col gap-4">
        <SectionLabel id="dash-operacion">Operación de hoy</SectionLabel>
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3">
          {kpis.error_boletos ? (
            <ErrorRefrescar titulo="No pudimos contar los boletos" className={ERROR_KPI} />
          ) : (
            <KpiCard
              title="Boletos"
              value={formatNumeroVE(kpis.boletos_hoy, 0)}
              delta={calcularDelta(kpis.boletos_hoy, kpis.ayer.boletos)}
              icon={Ticket}
              description="Pagados hoy"
            />
          )}
          {kpis.error_encomiendas ? (
            <ErrorRefrescar titulo="No pudimos contar las encomiendas" className={ERROR_KPI} />
          ) : (
            <KpiCard
              title="Encomiendas"
              value={formatNumeroVE(kpis.encomiendas_hoy, 0)}
              delta={calcularDelta(kpis.encomiendas_hoy, kpis.ayer.encomiendas)}
              icon={Package}
              tono="coral"
              description="Registradas hoy"
            />
          )}
          <KpiCard
            title="Aliados activos"
            value={kpis.error_cooperativas ? "—" : formatNumeroVE(kpis.cooperativas_activas, 0)}
            icon={Buildings}
            description="Cooperativas y agencias operando en EnBus"
            href="/admin/cooperativas?estado=ACTIVA"
            accion="Ver"
          />
        </div>
      </section>

      {/* Acceso rápido al tablero de demanda, cobertura, SLA y monitoreo 404. */}
      <Link
        href="/admin/demanda"
        className="group/demanda block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-accent-strong/30"
      >
        <Card size="sm" className="px-4 py-4 motion-safe:transition-shadow group-hover/demanda:shadow-raised md:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <IconTile icon={TrendUp} tone="sky" size="md" />
              <div className="min-w-0">
                <p className="font-heading text-[16px] leading-snug font-semibold text-foreground">
                  Demanda, cobertura y SLA
                </p>
                <p className="text-xs text-muted-foreground">
                  Rutas sin cobertura, lista de espera, tiempos de verificación, monitoreo 404 y soporte web.
                </p>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-foreground underline-offset-4 group-hover/demanda:underline">
              Abrir tablero <ArrowRight className="size-4" aria-hidden />
            </span>
          </div>
        </Card>
      </Link>

      {/* En móvil las gráficas van al final: primero lo que pide acción. */}
      <div className="max-md:order-last">
        <DashboardCharts activityData={activityData} topCooperativas={topCooperativas} rutasPopulares={rutasPopulares} />
      </div>

      <IncidenciasRecientesTable data={incidencias} />
    </div>
  );
}

/** Monto de un KPI: Bs con su referencia en USD (`<Monto>`), o "—" si la consulta falló. */
function MontoKPI({ resumen, texto }: { resumen: IngresosResumen; texto: { principal: string } }) {
  if (resumen.error) return <>{texto.principal}</>;
  // Bs sumados a la tasa de cada pago: sin el sufijo "BCV dd/mm" (no hay una sola tasa).
  return <Monto usd={resumen.usd} bs={resumen.bs} tasa={null} size="lg" />;
}
