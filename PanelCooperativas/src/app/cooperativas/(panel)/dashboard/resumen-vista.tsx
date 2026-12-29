// ─── Resumen: la vista (sin consultas) ──────────────────────────────────────
// La página reúne los datos en el servidor y esta vista los dibuja.

import dynamic from "next/dynamic";
import Link from "next/link";
import { Clock, Coins, Star } from "@phosphor-icons/react/dist/ssr";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { IconTile, type IconTileTone } from "@/components/icon-tile";
import { TonoBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { KpiCard } from "@/components/kpi-card";
import { ChecklistPuestaEnMarcha, type ChecklistCooperativa } from "@/components/checklist-puesta-en-marcha";
import type { MontoFormateado } from "@/lib/dinero";
import type { Tono } from "@/lib/estados";
import { ICONO_SECCION } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { BandejaAtencion } from "./bandeja-atencion";
import { EncomiendasRecientes } from "./encomiendas-recientes";
import { ErrorRecargable } from "./error-recargable";
import type { ResultadoBandeja } from "./actions";

// Gráfico con recharts cargado aparte (~280 KB menos en la carga inicial)
const ActivityChart = dynamic(
  () => import("@/components/activity-chart").then((m) => ({ default: m.ActivityChart })),
  {
    loading: () => (
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Actividad</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[240px] w-full md:h-[250px]" />
        </CardContent>
      </Card>
    ),
  }
);

export type EncomiendaReciente = {
  id: string;
  tracking_id: string;
  receiver_nombre: string | null;
  estado: string;
  created_at: string;
  ciudad_origen: string | null;
  ciudad_destino: string | null;
  origen_registro?: string | null;
  remitente_nombre?: string | null;
  sender: unknown;
};

export type NivelSlaOperador = "OPTIMO" | "ATENCION" | "CRITICO" | "SIN_DATOS";

export type SlaOperadorResumen = {
  pagos_verificados: number;
  pagos_pendientes: number;
  pagos_rechazados: number;
  minutos_mediana_verificacion: number | null;
  minutos_promedio_verificacion: number | null;
  tasa_aprobacion: number | null;
  calificacion_promedio: number | null;
  total_calificaciones: number;
  total_opiniones: number;
  opiniones_positivas_pct: number | null;
  nivel_sla: NivelSlaOperador;
};

const CONFIG_SLA: Record<NivelSlaOperador, { etiqueta: string; tonoBadge: Tono; tonoIcono: IconTileTone }> = {
  OPTIMO: { etiqueta: "Óptimo ≤ 15 min", tonoBadge: "exito", tonoIcono: "success" },
  ATENCION: { etiqueta: "Atención 15–45 min", tonoBadge: "pendiente", tonoIcono: "warning" },
  CRITICO: { etiqueta: "Crítico > 45 min", tonoBadge: "peligro", tonoIcono: "danger" },
  SIN_DATOS: { etiqueta: "Sin datos", tonoBadge: "neutro", tonoIcono: "neutral" },
};

function formatMinutosSla(min: number | null): string {
  if (min === null || !Number.isFinite(min)) return "—";
  if (min < 1) return "< 1 min";
  const redondeado = Math.round(min);
  if (redondeado < 60) return `${redondeado} min`;
  const horas = Math.floor(redondeado / 60);
  const resto = redondeado % 60;
  return resto > 0 ? `${horas} h ${resto} min` : `${horas} h`;
}

function formatDecimalEs(n: number): string {
  return n.toLocaleString("es-VE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function formatPorcentajeEs(n: number): string {
  const esEntero = Math.abs(n - Math.round(n)) < 0.05;
  return `${n.toLocaleString("es-VE", {
    minimumFractionDigits: esEntero ? 0 : 1,
    maximumFractionDigits: 1,
  })}%`;
}

export type DatosResumen = {
  esAdmin: boolean;
  checklist: ChecklistCooperativa | null;
  bandeja: ResultadoBandeja;
  /** "—" cuando el dato no se pudo cargar. */
  kpis: { recibidas: string; despachadas: string; boletos: string };
  /** null si el aliado no opera paquetes turísticos (o no es híbrido). */
  reservasPaquetesHoy: string | null;
  /** null si la consulta de pagos falló. */
  ingresos: MontoFormateado | null;
  kpisConError: boolean;
  /** null si la RPC de SLA no está disponible o el operador es de prueba. */
  sla: SlaOperadorResumen | null;
  chartData: { date: string; encomiendas: number; boletos: number }[];
  encomiendasRecientes: EncomiendaReciente[];
  recientesError: boolean;
};

export function ResumenVista({
  esAdmin,
  checklist,
  bandeja,
  kpis,
  reservasPaquetesHoy,
  ingresos,
  kpisConError,
  sla,
  chartData,
  encomiendasRecientes,
  recientesError,
}: DatosResumen) {
  const muestraPaquetesHoy = reservasPaquetesHoy !== null;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <PageHeader title="Resumen" />

      {checklist && <ChecklistPuestaEnMarcha checklist={checklist} />}

      <BandejaAtencion inicial={bandeja} />

      <section aria-label="Hoy" className="flex flex-col gap-4">
        <SectionLabel>Hoy</SectionLabel>
        {kpisConError && <ErrorRecargable titulo="No pudimos cargar algunos datos de hoy" />}
        {/* Móvil: rejilla compacta de 2 columnas; escritorio: 4 o 5 si es aliado híbrido con paquetes. */}
        <div
          className={cn(
            "grid grid-cols-2 gap-3 md:gap-4",
            muestraPaquetesHoy ? "xl:grid-cols-5" : "xl:grid-cols-4"
          )}
        >
          <KpiCard title="Boletos vendidos" value={kpis.boletos} icon={ICONO_SECCION.taquillaBoletos} />
          <KpiCard
            title="Ingresos verificados"
            tono="mint"
            value={ingresos ? <span aria-label={ingresos.accesible}>{ingresos.principal}</span> : "—"}
            detail={ingresos?.secundario ?? null}
            icon={Coins}
          />
          <KpiCard
            title="Encomiendas recibidas"
            value={kpis.recibidas}
            icon={ICONO_SECCION.taquillaEncomiendas}
            tono="coral"
          />
          <KpiCard
            title="Encomiendas despachadas"
            value={kpis.despachadas}
            icon={ICONO_SECCION.despacho}
            tono="coral"
          />
          {muestraPaquetesHoy && (
            <div className="max-xl:col-span-2">
              <KpiCard
                title="Paquetes hoy"
                value={reservasPaquetesHoy}
                icon={ICONO_SECCION.reservasPaquetes}
                tono="sky"
                href="/cooperativas/reservas-paquetes"
                accion="Ver reservas"
              />
            </div>
          )}
        </div>
      </section>

      {sla && <TarjetaCalidadSla sla={sla} />}

      {/* La tarjeta «Comisión con EnBus» queda oculta temporalmente mientras se valida el modelo de negocio. */}
      {esAdmin && <ActivityChart data={chartData} />}

      <section aria-label="Encomiendas recientes" className="flex flex-col gap-4">
        <SectionLabel>Encomiendas recientes</SectionLabel>
        {recientesError ? (
          <ErrorRecargable titulo="No pudimos cargar las encomiendas recientes" />
        ) : (
          <EncomiendasRecientes items={encomiendasRecientes} />
        )}
      </section>
    </div>
  );
}

function TarjetaCalidadSla({ sla }: { sla: SlaOperadorResumen }) {
  const cfg = CONFIG_SLA[sla.nivel_sla];
  const procesados = sla.pagos_verificados + sla.pagos_rechazados;

  return (
    <section aria-label="Calidad y tiempo de verificación (30 días)" className="flex flex-col gap-4">
      <SectionLabel>Calidad y tiempo de verificación (30 días)</SectionLabel>
      <Card size="sm" className="px-5 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <IconTile icon={Clock} tone={cfg.tonoIcono} size="md" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="text-[13px] text-muted-foreground">Mediana de verificación digital</p>
              <p className="font-heading text-[22px] leading-tight font-semibold tracking-tight text-foreground tabular-nums">
                {formatMinutosSla(sla.minutos_mediana_verificacion)}
              </p>
            </div>
          </div>
          <TonoBadge tono={cfg.tonoBadge}>{cfg.etiqueta}</TonoBadge>
        </div>

        {sla.pagos_verificados === 0 && (
          <p className="rounded-lg bg-surface px-4 py-3 text-[13px] text-muted-foreground">
            Aún no hay pagos digitales verificados en los últimos 30 días. Cuando apruebes los primeros pagos, verás aquí tu tiempo de respuesta y aprobación.
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1">
            <p className="text-[13px] text-muted-foreground">Tasa de aprobación</p>
            <p className="font-heading text-[17px] leading-snug font-semibold text-foreground tabular-nums">
              {sla.tasa_aprobacion !== null ? formatPorcentajeEs(sla.tasa_aprobacion) : "—"}
            </p>
            <p className="text-xs text-muted-foreground tabular-nums">
              {procesados > 0
                ? `${sla.pagos_verificados} aprobados · ${sla.pagos_rechazados} rechazados`
                : "Sin pagos procesados"}
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-[13px] text-muted-foreground">Pendientes por verificar</p>
            <p
              className={cn(
                "font-heading text-[17px] leading-snug font-semibold tabular-nums",
                sla.pagos_pendientes > 0 ? "text-warning-text" : "text-foreground"
              )}
            >
              {sla.pagos_pendientes}
            </p>
            {sla.pagos_pendientes > 0 ? (
              <Link
                href="/cooperativas/pagos"
                className="w-fit text-xs font-semibold text-foreground underline-offset-4 hover:underline"
              >
                Revisar pagos
              </Link>
            ) : (
              <p className="text-xs text-muted-foreground">Al día</p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-[13px] text-muted-foreground">Satisfacción de pasajeros</p>
            {sla.total_calificaciones > 0 && sla.calificacion_promedio !== null ? (
              <p className="flex items-center gap-1.5 font-heading text-[17px] leading-snug font-semibold text-foreground tabular-nums">
                <Star weight="fill" className="size-4 shrink-0 text-warning" aria-hidden />
                <span>{formatDecimalEs(sla.calificacion_promedio)}</span>
                <span className="font-sans text-[13px] font-normal text-muted-foreground">
                  · {sla.total_calificaciones} {sla.total_calificaciones === 1 ? "reseña" : "reseñas"}
                </span>
              </p>
            ) : (
              <p className="font-heading text-[17px] leading-snug font-semibold text-foreground">Sin reseñas aún</p>
            )}
            <p className="text-xs text-muted-foreground tabular-nums">
              {sla.total_opiniones > 0 && sla.opiniones_positivas_pct !== null
                ? `${formatPorcentajeEs(sla.opiniones_positivas_pct)} opiniones positivas (${sla.total_opiniones})`
                : "Sin opiniones de compra"}
            </p>
          </div>
        </div>
      </Card>
    </section>
  );
}
