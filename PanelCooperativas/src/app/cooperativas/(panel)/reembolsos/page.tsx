import { Suspense } from "react";
import { getUserProfile } from "@/lib/supabase/cached";
import { MODULOS_POR_DEFECTO, tieneModulo } from "@/lib/aliados";
import { ReembolsosClient } from "./client";
import { listarReembolsos, listarReembolsosPaquetes } from "./actions";

export default async function ReembolsosPage() {
  const user = await getUserProfile();
  const modulos = user?.cooperativa_modulos ?? MODULOS_POR_DEFECTO[user?.cooperativa_tipo ?? "COOPERATIVA"];
  const tieneBoletos = tieneModulo(modulos, "boletos_bus");
  const tienePaquetes = tieneModulo(modulos, "paquetes_turisticos");
  // Fallback seguro si no tiene ninguno de los dos módulos activos.
  const cargarBoletos = tieneBoletos || !tienePaquetes;

  // Ambos roles ven la bandeja y registran devoluciones (las RPC validan el aliado).
  const [inicial, inicialPaquetes] = await Promise.all([
    cargarBoletos ? listarReembolsos("TODOS") : Promise.resolve({ success: true as const, data: [] }),
    tienePaquetes ? listarReembolsosPaquetes("TODOS") : Promise.resolve({ success: true as const, data: [] }),
  ]);

  // TabsUrl lee ?estado= y ?tipo= con useSearchParams.
  return (
    <Suspense>
      <ReembolsosClient
        inicial={inicial}
        inicialPaquetes={inicialPaquetes}
        tieneBoletos={cargarBoletos}
        tienePaquetes={tienePaquetes}
      />
    </Suspense>
  );
}
