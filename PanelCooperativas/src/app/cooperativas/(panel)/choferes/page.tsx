import { createClient } from "@/lib/supabase/server";
import { exigirRolYModuloPanel } from "@/lib/supabase/auth-guards";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import type { Chofer } from "@/lib/types/modulos";
import { ChoferesClient } from "./client";

export const dynamic = "force-dynamic";

export default async function ChoferesPage() {
  const user = await exigirRolYModuloPanel(["admin_cooperativa"], ["pasajes", "traslados", "alquiler"]);
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("choferes")
    .select("id, cooperativa_id, profile_id, nombre_completo, cedula, telefono, licencia_grado, licencia_vence, notas, activo, created_at")
    .eq("cooperativa_id", user.cooperativa_id)
    .order("activo", { ascending: false })
    .order("nombre_completo", { ascending: true })
    .limit(500);

  if (error?.code === "42P01" || error?.code === "PGRST205") {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Choferes"
          description="Directorio único de conductores para buses, traslados y alquiler de unidades."
        />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aplica la migración <code>20261219000002_flota_choferes_bloqueos.sql</code> para habilitar este directorio.
          </CardContent>
        </Card>
      </div>
    );
  }

  return <ChoferesClient choferes={(data ?? []) as Chofer[]} />;
}
