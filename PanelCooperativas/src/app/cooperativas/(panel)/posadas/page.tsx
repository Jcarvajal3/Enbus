import { createClient } from "@/lib/supabase/server";
import { exigirRolYModuloPanel } from "@/lib/supabase/auth-guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import type { Posada } from "@/lib/types/modulos";
import { PosadasClient, type PosadaConHabitaciones } from "./client";

export const dynamic = "force-dynamic";

export default async function PosadasPage() {
  const user = await exigirRolYModuloPanel(["admin_cooperativa"], ["posadas"]);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("posadas")
    .select(
      "id, nombre, estado_geo, ciudad, direccion, publicada, activo, posada_habitaciones(id, nombre, capacidad, cantidad_total, precio_noche_usd, activo)"
    )
    .eq("cooperativa_id", user.cooperativa_id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error?.code === "42P01" || error?.code === "PGRST205") {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Posadas" description="Alojamientos verificados, habitaciones y reservas por noche." />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aplica la migración <code>20261219000007_modulo_posadas.sql</code> para habilitar este módulo.
          </CardContent>
        </Card>
      </div>
    );
  }

  const posadas: PosadaConHabitaciones[] = ((data ?? []) as unknown as (Posada & {
    posada_habitaciones?: PosadaConHabitaciones["habitaciones"];
  })[]).map((p) => ({
    ...p,
    habitaciones: p.posada_habitaciones ?? [],
  }));

  return <PosadasClient posadas={posadas} />;
}
