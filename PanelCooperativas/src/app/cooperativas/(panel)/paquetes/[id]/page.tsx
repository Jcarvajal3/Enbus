import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { MigaObjeto } from "@/components/miga-objeto";
import { UUID_PAQUETE_RE } from "@/components/paquetes/helpers";
import { PaqueteEditor } from "@/components/paquetes/paquete-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { INICIO } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";
import { createClient } from "@/lib/supabase/server";
import {
  normalizarPaquete,
  normalizarSalidaPaquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";

function esFila(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function EditorFallback() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <Skeleton className="h-10 w-64 rounded-xl" />
      <Skeleton className="h-12 w-full max-w-lg rounded-full" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

export default async function PaqueteDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await exigirModuloPanel("paquetes_turisticos");
  if (!user.cooperativa_id) redirect(INICIO);

  const { id } = await params;
  if (!UUID_PAQUETE_RE.test(id)) notFound();

  const supabase = await createClient();

  const [paqueteRes, salidasRes] = await Promise.all([
    supabase
      .from("paquetes")
      .select("*")
      .eq("id", id)
      .eq("cooperativa_id", user.cooperativa_id)
      .maybeSingle(),
    supabase
      .from("paquete_salidas")
      .select("*")
      .eq("paquete_id", id)
      .eq("cooperativa_id", user.cooperativa_id)
      .order("fecha_inicio", { ascending: true })
      .order("hora_salida", { ascending: true })
      .limit(500),
  ]);

  if (paqueteRes.error) console.error("[PaqueteDetallePage] paquete:", paqueteRes.error);
  if (salidasRes.error) console.error("[PaqueteDetallePage] salidas:", salidasRes.error);

  if (paqueteRes.error || !paqueteRes.data || !esFila(paqueteRes.data)) {
    notFound();
  }

  const paquete = normalizarPaquete(paqueteRes.data);
  const salidas: PaqueteSalida[] = (salidasRes.data ?? [])
    .filter(esFila)
    .map((row) => normalizarSalidaPaquete(row));

  return (
    <>
      <MigaObjeto label={paquete.titulo} />
      <Suspense fallback={<EditorFallback />}>
        <PaqueteEditor
          modo="editar"
          paqueteInicial={paquete}
          salidasIniciales={salidas}
          esAdmin={user.role === "admin_cooperativa"}
          cooperativaId={user.cooperativa_id}
        />
      </Suspense>
    </>
  );
}
