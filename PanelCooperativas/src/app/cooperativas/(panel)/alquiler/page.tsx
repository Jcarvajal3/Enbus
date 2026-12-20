import { createClient } from "@/lib/supabase/server";
import { exigirRolYModuloPanel } from "@/lib/supabase/auth-guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import type { AlquilerReserva, AlquilerSolicitud } from "@/lib/types/modulos";
import { AlquilerClient } from "./client";

export const dynamic = "force-dynamic";

export default async function AlquilerPage() {
  const user = await exigirRolYModuloPanel(["admin_cooperativa"], ["alquiler"]);
  const supabase = await createClient();

  const [solRes, resRes, busesRes] = await Promise.all([
    supabase
      .from("alquiler_solicitudes")
      .select("id, codigo, origen, destino, fecha_salida, fecha_regreso, pasajeros, tipo_vehiculo_preferido, itinerario_notas, estado, created_at")
      .or(`cooperativa_id.eq.${user.cooperativa_id},cooperativa_id.is.null`)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("alquiler_reservas")
      .select("id, codigo, fecha_salida, fecha_regreso, monto_total_usd, anticipo_usd, estado, bus_id, chofer_id")
      .eq("cooperativa_id", user.cooperativa_id)
      .order("fecha_salida", { ascending: true })
      .limit(200),
    supabase
      .from("buses")
      .select("id, numero_unidad")
      .eq("cooperativa_id", user.cooperativa_id)
      .eq("activo", true)
      .limit(200),
  ]);

  const faltaMigracion =
    solRes.error?.code === "42P01" ||
    solRes.error?.code === "PGRST205" ||
    resRes.error?.code === "42P01" ||
    resRes.error?.code === "PGRST205";

  if (faltaMigracion) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Alquiler"
          description="Solicitudes de cotización, contratos y bloqueo automático de unidades para viajes privados."
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aplica la migración <code>20261219000005_modulo_alquiler.sql</code> para habilitar este módulo.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <AlquilerClient
      solicitudes={(solRes.data ?? []) as AlquilerSolicitud[]}
      reservas={(resRes.data ?? []) as AlquilerReserva[]}
      unidades={(busesRes.data ?? []) as { id: string; numero_unidad: string }[]}
    />
  );
}
