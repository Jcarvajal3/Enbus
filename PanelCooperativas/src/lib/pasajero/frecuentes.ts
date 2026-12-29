import "server-only";

import { createClient } from "@/lib/supabase/server";

export type PasajeroFrecuente = {
  id: string;
  nombre: string;
  cedula: string;
  telefono: string | null;
  etiqueta: string | null;
};

interface FilaPasajeroFrecuente {
  id: string;
  nombre: string;
  cedula: string;
  telefono: string | null;
  etiqueta: string | null;
}

/**
 * Lee los pasajeros frecuentes guardados del usuario en el servidor (más recientes primero).
 * Degrada silenciosamente a `[]` si la tabla aún no existe o si ocurre cualquier error.
 */
export async function leerPasajerosFrecuentesServidor(usuarioId: string): Promise<PasajeroFrecuente[]> {
  if (!usuarioId) return [];
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("pasajeros_frecuentes")
      .select("id, nombre, cedula, telefono, etiqueta")
      .eq("usuario_id", usuarioId)
      .order("updated_at", { ascending: false })
      .limit(50);

    if (error || !Array.isArray(data)) {
      if (error) {
        console.warn("[frecuentes] No se pudieron leer pasajeros frecuentes:", error.code, error.message);
      }
      return [];
    }

    return (data as FilaPasajeroFrecuente[]).map((fila) => ({
      id: fila.id,
      nombre: fila.nombre,
      cedula: fila.cedula,
      telefono: fila.telefono ?? null,
      etiqueta: fila.etiqueta ?? null,
    }));
  } catch (err) {
    console.warn("[frecuentes] Error inesperado al leer pasajeros frecuentes:", err);
    return [];
  }
}
