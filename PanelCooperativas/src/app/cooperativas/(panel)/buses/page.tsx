import { createClient } from "@/lib/supabase/server";
import { exigirRolPanel } from "@/lib/supabase/auth-guards";
import { normalizarAmenidades, normalizarTipoUnidad } from "@/lib/buses/amenidades";
import { humanizeError } from "@/lib/errores";
import type { Bus } from "@/lib/types/operacion";
import { BusesClient, type BusConDetalles } from "./client";

/** "Unidad 2" antes que "Unidad 10". */
const ORDEN_UNIDAD = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

const COLUMNAS_BASE = "id, numero_unidad, placa, asientos, chofer_nombre, chofer_telefono, activo, created_at";
const COLUMNAS_COMPLETAS = `${COLUMNAS_BASE}, tipo_unidad, amenidades, politica_equipaje`;

function esErrorColumnaFaltante(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === "42703" || error.code === "PGRST204") return true;
  const msg = (error.message ?? "").toLowerCase();
  return msg.includes("tipo_unidad") || msg.includes("amenidades") || msg.includes("politica_equipaje");
}

export default async function BusesPage() {
  // Solo el administrador gestiona los buses (como las rutas).
  const user = await exigirRolPanel(["admin_cooperativa"]);

  const supabase = await createClient();
  const consultar = (columnas: string) =>
    supabase
      .from("buses")
      .select(columnas)
      .eq("cooperativa_id", user.cooperativa_id)
      // Tope de seguridad (PostgREST corta en 1000): una cooperativa no tiene tantos buses.
      .limit(500);

  let { data, error } = await consultar(COLUMNAS_COMPLETAS);
  if (error && esErrorColumnaFaltante(error)) {
    const fallback = await consultar(COLUMNAS_BASE);
    data = fallback.data;
    error = fallback.error;
  }

  // Si falla, la pantalla muestra el error con "Reintentar" (no "no tienes buses").
  if (error) console.error("[BusesPage] Error:", error);

  // Activos primero; dentro de cada grupo, los más recientes arriba (desempate por unidad).
  const filas = (data ?? []) as unknown as (Bus & {
    tipo_unidad?: unknown;
    amenidades?: unknown;
    politica_equipaje?: unknown;
  })[];

  const buses: BusConDetalles[] = filas
    .map((b) => ({
      ...b,
      tipo_unidad: normalizarTipoUnidad(b.tipo_unidad),
      amenidades: normalizarAmenidades(b.amenidades),
      politica_equipaje:
        typeof b.politica_equipaje === "string" && b.politica_equipaje.trim()
          ? b.politica_equipaje.trim()
          : null,
    }))
    .sort(
      (a, b) =>
        Number(b.activo) - Number(a.activo) ||
        String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")) ||
        ORDEN_UNIDAD.compare(a.numero_unidad, b.numero_unidad)
    );

  return <BusesClient buses={buses} errorCarga={error ? humanizeError(error, "cargar los buses") : null} />;
}
