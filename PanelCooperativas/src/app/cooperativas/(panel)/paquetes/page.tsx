import { Suspense } from "react";
import { redirect } from "next/navigation";
import { PaquetesLista } from "@/components/paquetes/paquetes-lista";
import { TablaSkeleton } from "@/components/tabla-skeleton";
import { humanizeError } from "@/lib/errores";
import { hoyVE } from "@/lib/fechas";
import { INICIO } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";
import { createClient } from "@/lib/supabase/server";
import {
  normalizarPaquete,
  normalizarSalidaPaquete,
  type Paquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";

function esFila(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export default async function PaquetesPage() {
  const user = await exigirModuloPanel("paquetes_turisticos");
  if (!user.cooperativa_id) redirect(INICIO);

  const supabase = await createClient();
  const hoy = hoyVE();

  const [paquetesRes, salidasRes] = await Promise.all([
    supabase
      .from("paquetes")
      .select("*")
      .eq("cooperativa_id", user.cooperativa_id)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("paquete_salidas")
      .select("*")
      .eq("cooperativa_id", user.cooperativa_id)
      .gte("fecha_inicio", hoy)
      .order("fecha_inicio", { ascending: true })
      .limit(1000),
  ]);

  if (paquetesRes.error) console.error("[PaquetesPage] paquetes:", paquetesRes.error);
  if (salidasRes.error) console.error("[PaquetesPage] salidas:", salidasRes.error);

  const paquetes: Paquete[] = (paquetesRes.data ?? [])
    .filter(esFila)
    .map((row) => normalizarPaquete(row));

  const salidasFuturas: PaqueteSalida[] = (salidasRes.data ?? [])
    .filter(esFila)
    .map((row) => normalizarSalidaPaquete(row));

  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
          <TablaSkeleton columnas={5} conFiltros />
        </div>
      }
    >
      <PaquetesLista
        paquetes={paquetes}
        salidasFuturas={salidasFuturas}
        esAdmin={user.role === "admin_cooperativa"}
        errorCarga={paquetesRes.error ? humanizeError(paquetesRes.error, "cargar los paquetes") : null}
      />
    </Suspense>
  );
}
