import { createClient } from "@/lib/supabase/server";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import type { Chofer, TrasladoReserva, TrasladoTarifa } from "@/lib/types/modulos";
import { TrasladosClient } from "./client";

export const dynamic = "force-dynamic";

export default async function TrasladosPage() {
  const user = await exigirModuloPanel(["traslados"]);
  const supabase = await createClient();

  const [tarifasRes, reservasRes, busesRes, choferesRes] = await Promise.all([
    supabase
      .from("traslado_tarifas")
      .select("id, tipo, nombre, origen_zona, destino_zona, tipo_vehiculo, max_pasajeros, max_maletas, precio_base_usd, recargo_nocturno_usd, recargo_maleta_usd, duracion_estimada_min, activo")
      .eq("cooperativa_id", user.cooperativa_id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("traslado_reservas")
      .select("id, codigo, tipo, origen_direccion, destino_direccion, fecha_hora_inicio, fecha_hora_fin, numero_vuelo, pasajeros, maletas, precio_total_usd, estado, bus_id, chofer_id, orden_id")
      .eq("cooperativa_id", user.cooperativa_id)
      .order("fecha_hora_inicio", { ascending: true })
      .limit(200),
    supabase
      .from("buses")
      .select("id, numero_unidad")
      .eq("cooperativa_id", user.cooperativa_id)
      .eq("activo", true)
      .limit(200),
    supabase
      .from("choferes")
      .select("id, nombre_completo")
      .eq("cooperativa_id", user.cooperativa_id)
      .eq("activo", true)
      .limit(200),
  ]);

  const faltaMigracion =
    tarifasRes.error?.code === "42P01" ||
    tarifasRes.error?.code === "PGRST205" ||
    reservasRes.error?.code === "42P01" ||
    reservasRes.error?.code === "PGRST205";

  if (faltaMigracion) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Traslados"
          description="Tarifas y reservas de traslados ejecutivos y aeropuerto (sedán, van, minibús o bus)."
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aplica la migración <code>20261219000004_modulo_traslados.sql</code> para habilitar este módulo.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <TrasladosClient
      tarifas={(tarifasRes.data ?? []) as TrasladoTarifa[]}
      reservas={(reservasRes.data ?? []) as TrasladoReserva[]}
      unidades={(busesRes.data ?? []) as { id: string; numero_unidad: string }[]}
      choferes={(choferesRes.data ?? []) as Pick<Chofer, "id" | "nombre_completo">[]}
      esAdmin={user.role === "admin_cooperativa"}
    />
  );
}
