"use server";

import { revalidatePath } from "next/cache";
import { SESION_VENCIDA } from "@/components/pasajero/cuenta/resultado";
import { humanizeError } from "@/lib/errores";
import { leerPasajerosFrecuentesServidor, type PasajeroFrecuente } from "@/lib/pasajero/frecuentes";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import { obtenerPasajero } from "@/lib/pasajero/sesion";
import { createClient } from "@/lib/supabase/server";
import { CEDULA_ERROR, TELEFONO_ERROR, cedulaParaGuardar, telefonoParaGuardar } from "@/lib/ve";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOLO_PASAJEROS = "Esta cuenta es del panel de cooperativas y no puede guardar pasajeros frecuentes.";

export interface EntradaPasajeroFrecuente {
  id?: string | null;
  nombre: string;
  cedula: string;
  telefono?: string | null;
  etiqueta?: string | null;
}

export type CamposErrorFrecuente = Partial<Record<"nombre" | "cedula" | "telefono" | "etiqueta", string>>;

export type ResultadoListarFrecuentes = {
  ok: true;
  items: PasajeroFrecuente[];
  autenticado: boolean;
};

export type ResultadoGuardarFrecuente =
  | { ok: true; item: PasajeroFrecuente }
  | { ok: false; error: string; campos?: CamposErrorFrecuente };

export type ResultadoEliminarFrecuente =
  | { ok: true }
  | { ok: false; error: string };

interface FilaFrecuente {
  id: string;
  nombre: string;
  cedula: string;
  telefono: string | null;
  etiqueta: string | null;
}

function normalizarFila(fila: FilaFrecuente): PasajeroFrecuente {
  return {
    id: fila.id,
    nombre: fila.nombre,
    cedula: fila.cedula,
    telefono: fila.telefono ?? null,
    etiqueta: fila.etiqueta ?? null,
  };
}

function esTablaNoDisponible(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  const code = error?.code ?? "";
  return code === "42P01" || code === "PGRST205" || code === "PGRST204";
}

/**
 * Lista los pasajeros frecuentes del pasajero autenticado.
 * Seguro para llamadas desde invitados: sin sesión o ante cualquier error devuelve `[]`.
 */
export async function listarPasajerosFrecuentesAction(): Promise<ResultadoListarFrecuentes> {
  try {
    const pasajero = await obtenerPasajero();
    if (!pasajero || !pasajero.esPasajero) {
      return { ok: true, items: [], autenticado: false };
    }
    const items = await leerPasajerosFrecuentesServidor(pasajero.id);
    return { ok: true, items, autenticado: true };
  } catch (err) {
    console.warn("[frecuentes] Error al listar pasajeros frecuentes:", err);
    return { ok: true, items: [], autenticado: false };
  }
}

/**
 * Crea (upsert por usuario + cédula) o actualiza un pasajero frecuente del usuario autenticado.
 */
export async function guardarPasajeroFrecuenteAction(
  entrada: EntradaPasajeroFrecuente
): Promise<ResultadoGuardarFrecuente> {
  const nombre = typeof entrada?.nombre === "string" ? entrada.nombre.trim().replace(/\s+/g, " ") : "";
  const cedula = cedulaParaGuardar(entrada?.cedula);
  const telefonoCrudo = typeof entrada?.telefono === "string" ? entrada.telefono.trim() : "";
  const telefono = telefonoCrudo ? telefonoParaGuardar(telefonoCrudo) : null;
  const etiquetaCruda = typeof entrada?.etiqueta === "string" ? entrada.etiqueta.trim().replace(/\s+/g, " ") : "";
  const etiqueta = etiquetaCruda || null;
  const id = typeof entrada?.id === "string" && entrada.id.trim() ? entrada.id.trim() : null;

  const campos: CamposErrorFrecuente = {};
  if (nombre.length < 2 || nombre.length > 100 || !/\p{L}/u.test(nombre)) {
    campos.nombre = "Escribe el nombre y apellido (entre 2 y 100 caracteres).";
  }
  if (!cedula) {
    campos.cedula = CEDULA_ERROR;
  }
  if (telefonoCrudo && !telefono) {
    campos.telefono = TELEFONO_ERROR;
  }
  if (etiqueta && etiqueta.length > 40) {
    campos.etiqueta = "Usa una etiqueta corta (máximo 40 caracteres).";
  }
  if (Object.keys(campos).length > 0 || !cedula) {
    return { ok: false, error: "Revisa los datos marcados.", campos };
  }
  if (id && !UUID_RE.test(id)) {
    return { ok: false, error: "No pudimos identificar el pasajero a editar." };
  }

  const pasajero = await obtenerPasajero();
  if (!pasajero) return { ok: false, error: SESION_VENCIDA };
  if (!pasajero.esPasajero) return { ok: false, error: SOLO_PASAJEROS };

  try {
    const supabase = await createClient();

    if (id) {
      const { data, error } = await supabase
        .from("pasajeros_frecuentes")
        .update({ nombre, cedula, telefono, etiqueta })
        .eq("id", id)
        .eq("usuario_id", pasajero.id)
        .select("id, nombre, cedula, telefono, etiqueta")
        .maybeSingle<FilaFrecuente>();

      if (error) {
        if (error.code === "23505") {
          return {
            ok: false,
            error: "Ya tienes un pasajero frecuente guardado con esa cédula.",
            campos: { cedula: "Esta cédula ya está en tu lista de frecuentes." },
          };
        }
        if (esTablaNoDisponible(error)) {
          return { ok: false, error: "La agenda de pasajeros frecuentes estará disponible en breve." };
        }
        return { ok: false, error: humanizeError(error, "guardar el pasajero frecuente") };
      }
      if (!data) {
        return { ok: false, error: "No encontramos ese pasajero en tu lista." };
      }
      revalidatePath(RUTAS_PASAJERO.configuracion);
      return { ok: true, item: normalizarFila(data) };
    }

    const { data, error } = await supabase
      .from("pasajeros_frecuentes")
      .upsert(
        { usuario_id: pasajero.id, nombre, cedula, telefono, etiqueta },
        { onConflict: "usuario_id,cedula" }
      )
      .select("id, nombre, cedula, telefono, etiqueta")
      .single<FilaFrecuente>();

    if (error) {
      if (esTablaNoDisponible(error)) {
        return { ok: false, error: "La agenda de pasajeros frecuentes estará disponible en breve." };
      }
      return { ok: false, error: humanizeError(error, "guardar el pasajero frecuente") };
    }
    if (!data) {
      return { ok: false, error: "No pudimos guardar el pasajero frecuente. Intenta de nuevo." };
    }

    revalidatePath(RUTAS_PASAJERO.configuracion);
    return { ok: true, item: normalizarFila(data) };
  } catch (err) {
    return { ok: false, error: humanizeError(err, "guardar el pasajero frecuente") };
  }
}

/**
 * Elimina un pasajero frecuente perteneciente al usuario autenticado.
 */
export async function eliminarPasajeroFrecuenteAction(id: string): Promise<ResultadoEliminarFrecuente> {
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    return { ok: false, error: "No pudimos identificar el pasajero a eliminar." };
  }

  const pasajero = await obtenerPasajero();
  if (!pasajero) return { ok: false, error: SESION_VENCIDA };
  if (!pasajero.esPasajero) return { ok: false, error: SOLO_PASAJEROS };

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("pasajeros_frecuentes")
      .delete()
      .eq("id", id)
      .eq("usuario_id", pasajero.id);

    if (error) {
      if (esTablaNoDisponible(error)) {
        return { ok: false, error: "La agenda de pasajeros frecuentes estará disponible en breve." };
      }
      return { ok: false, error: humanizeError(error, "eliminar el pasajero frecuente") };
    }

    revalidatePath(RUTAS_PASAJERO.configuracion);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: humanizeError(err, "eliminar el pasajero frecuente") };
  }
}
