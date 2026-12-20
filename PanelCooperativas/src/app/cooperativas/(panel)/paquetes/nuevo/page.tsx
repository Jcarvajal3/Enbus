import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MigaObjeto } from "@/components/miga-objeto";
import { PaqueteEditor } from "@/components/paquetes/paquete-editor";
import { Skeleton } from "@/components/ui/skeleton";
import { INICIO } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";

function EditorFallback() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <Skeleton className="h-10 w-64 rounded-xl" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

export default async function NuevoPaquetePage() {
  const user = await exigirModuloPanel("paquetes_turisticos", ["admin_cooperativa"]);
  if (!user.cooperativa_id) redirect(INICIO);

  return (
    <>
      <MigaObjeto label="Nuevo paquete" />
      <Suspense fallback={<EditorFallback />}>
        <PaqueteEditor
          modo="crear"
          paqueteInicial={null}
          salidasIniciales={[]}
          esAdmin
          cooperativaId={user.cooperativa_id}
        />
      </Suspense>
    </>
  );
}
