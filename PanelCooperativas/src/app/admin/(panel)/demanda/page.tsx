export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { verificarSuperAdmin } from "@/lib/data/admin-auth";
import { obtenerDatosAdminDemanda } from "@/lib/data/admin-demanda";
import { DemandaClient } from "./demanda-client";

export default async function AdminDemandaPage() {
  const acceso = await verificarSuperAdmin();
  if (acceso.estado === "sin_sesion") redirect("/ingresar");
  if (acceso.estado === "sin_permiso") redirect("/ingresar?motivo=sin-acceso");

  const datos = await obtenerDatosAdminDemanda(30);
  return <DemandaClient datos={datos} />;
}
