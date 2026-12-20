import { createClient } from "@/lib/supabase/server";
import { exigirRolYModuloPanel } from "@/lib/supabase/auth-guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import type { Paquete, PaqueteSalida } from "@/lib/types/modulos";
import { PaquetesClient, type PaqueteConDetalle } from "./client";

export const dynamic = "force-dynamic";

export default async function PaquetesPage() {
  const user = await exigirRolYModuloPanel(["admin_cooperativa"], ["paquetes"]);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("paquetes")
    .select(
      "id, slug, titulo, resumen, destino, punto_encuentro, duracion_dias, duracion_noches, publicado, activo, paquete_itinerario(id, dia, orden, hora_ref, titulo), paquete_variantes(id, nombre, precio_usd, anticipo_usd, personas_por_u), paquete_salidas(id, paquete_id, fecha_inicio, fecha_fin, cupos_totales, cupos_reservados, viaje_id, estado)"
    )
    .eq("cooperativa_id", user.cooperativa_id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error?.code === "42P01" || error?.code === "PGRST205") {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Paquetes"
          description="Catálogo de paquetes turísticos con itinerario por día, variantes, salidas y cupos."
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aplica la migración <code>20261219000006_modulo_paquetes.sql</code> para habilitar este módulo.
          </CardContent>
        </Card>
      </div>
    );
  }

  const paquetes: PaqueteConDetalle[] = ((data ?? []) as unknown as (Paquete & {
    paquete_itinerario?: PaqueteConDetalle["itinerario"];
    paquete_variantes?: PaqueteConDetalle["variantes"];
    paquete_salidas?: PaqueteSalida[];
  })[]).map((p) => ({
    ...p,
    itinerario: [...(p.paquete_itinerario ?? [])].sort((a, b) => a.dia - b.dia || a.orden - b.orden),
    variantes: p.paquete_variantes ?? [],
    salidas: p.paquete_salidas ?? [],
  }));

  return <PaquetesClient paquetes={paquetes} />;
}
