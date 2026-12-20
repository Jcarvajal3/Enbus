export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { fetchCooperativaById } from "@/lib/data/admin-cooperativas";
import {
  esPestanaActividad,
  fetchActividadPestana,
  fetchResumenActividad,
  leerFiltrosActividad,
} from "@/lib/data/admin-cooperativa-actividad";
import { CooperativaDetailTabs } from "@/components/admin/cooperativas/cooperativa-detail-tabs";
import { CooperativaActions } from "@/components/admin/cooperativas/cooperativa-actions";
import { ModulosCooperativaCard } from "@/components/admin/cooperativas/modulos-card";
import { SolicitudAcciones } from "@/components/admin/solicitudes/solicitud-acciones";
import { StatusBadge } from "@/components/status-badge";
import { PageHeader } from "@/components/page-header";
import { MigaObjeto } from "@/components/miga-objeto";
import { formatFechaVE } from "@/lib/fechas";
import { createClient } from "@/lib/supabase/server";
import { MODULOS_POR_DEFECTO, MODULOS_SERVICIO, type ModuloServicio } from "@/lib/navigation";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; estado?: string; desde?: string; hasta?: string; pagina?: string }>;
}

export default async function CooperativaDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { tab = "", ...filtrosUrl } = await searchParams;
  const pestana = esPestanaActividad(tab) ? tab : null;

  const supabase = await createClient();
  // La ficha, las cifras de la cabecera, los módulos y, solo si hay una lista abierta, su página, en paralelo.
  const [cooperativa, resumen, actividad, modulosRes] = await Promise.all([
    fetchCooperativaById(id),
    fetchResumenActividad(id),
    pestana ? fetchActividadPestana(id, pestana, leerFiltrosActividad(pestana, filtrosUrl)) : null,
    supabase.from("cooperativa_modulos").select("modulo").eq("cooperativa_id", id).eq("activo", true),
  ]);

  const migracionModulosPendiente =
    modulosRes.error?.code === "42P01" || modulosRes.error?.code === "PGRST205";
  const modulosValidos = new Set<string>(MODULOS_SERVICIO);
  const modulosIniciales: ModuloServicio[] = migracionModulosPendiente
    ? [...MODULOS_POR_DEFECTO]
    : (modulosRes.data ?? [])
        .map((m) => String((m as { modulo?: unknown }).modulo ?? ""))
        .filter((m): m is ModuloServicio => modulosValidos.has(m));

  if (!cooperativa) {
    notFound();
  }

  // Una solicitud (en revisión o rechazada) se resuelve aquí mismo (AD5-01).
  const esSolicitud = cooperativa.estado === "PENDIENTE" || cooperativa.estado === "RECHAZADA";
  const motivo =
    cooperativa.motivo_estado && cooperativa.estado !== "ACTIVA" && cooperativa.estado !== "PENDIENTE"
      ? `Motivo: ${cooperativa.motivo_estado}${
          cooperativa.estado_cambiado_at ? ` · desde el ${formatFechaVE(cooperativa.estado_cambiado_at)}` : ""
        }`
      : undefined;

  return (
    <div className="flex flex-col gap-8">
      <MigaObjeto label={cooperativa.nombre} />
      <PageHeader
        title={cooperativa.nombre}
        estado={<StatusBadge status={cooperativa.estado} dominio="cooperativa" />}
        description={motivo}
      >
        {esSolicitud ? (
          <SolicitudAcciones
            solicitud={{ id: cooperativa.id, nombre: cooperativa.nombre, rif: cooperativa.rif, estado: cooperativa.estado }}
          />
        ) : (
          <CooperativaActions cooperativa={cooperativa} />
        )}
      </PageHeader>

      <ModulosCooperativaCard
        cooperativaId={cooperativa.id}
        modulosIniciales={modulosIniciales}
        migracionPendiente={migracionModulosPendiente}
      />

      <CooperativaDetailTabs cooperativa={cooperativa} resumen={resumen} actividad={actividad} />
    </div>
  );
}
