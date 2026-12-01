import { createClient } from "@/lib/supabase/server";
import { humanizeError } from "@/lib/errores";
import { RESPUESTAS_OPINION, esRespuestaOpinion, esTipoOpinion, type ClaveRespuestaOpinion } from "@/lib/opiniones";
import type {
  FetchOpinionesFilters,
  OpinionCompra,
  PaginaOpiniones,
  ResumenOpiniones,
} from "@/lib/types/admin-opiniones";
import { requireSuperAdmin } from "./admin-auth";

// ─── Opiniones de compra (super admin) ──────────────────────────────────────
// public.opiniones_compra (migración 20261201000001): la RLS solo deja leer al
// super admin. Resumen con conteos (`head: true`) y solo las filas de la página.

export const OPINIONES_POR_PAGINA = 50;

const SELECT_FILA = `
  id, usuario_id, tipo, referencia_id, cooperativa_id, respuesta, comentario, canal, created_at,
  pasajero:profiles!usuario_id(nombre_completo),
  cooperativa:cooperativas!cooperativa_id(nombre)
`;

/** Sin la migración no existe la tabla: la página se muestra vacía en vez de romperse. */
function faltaTablaOpiniones(err: { code?: string } | null): boolean {
  return err?.code === "42P01" || err?.code === "PGRST205";
}

type Embed<T> = T | T[] | null | undefined;
function uno<T>(v: Embed<T>): T | null {
  return Array.isArray(v) ? v[0] ?? null : v ?? null;
}

type FilaOpinion = Omit<OpinionCompra, "pasajero" | "cooperativa"> & {
  pasajero?: Embed<{ nombre_completo: string }>;
  cooperativa?: Embed<{ nombre: string }>;
};

function resumenVacio(): ResumenOpiniones {
  return {
    total: 0,
    ultimos30Dias: 0,
    porRespuesta: Object.fromEntries(RESPUESTAS_OPINION.map((r) => [r.clave, 0])) as Record<ClaveRespuestaOpinion, number>,
  };
}

/**
 * Resumen (total, últimos 30 días y conteo por respuesta, con el filtro de tipo)
 * y una página de opiniones, la más reciente primero, filtrada por tipo y
 * respuesta en el servidor. Si la tabla aún no existe devuelve todo vacío
 * (`sinTabla`); cualquier otro fallo lanza un error legible (error.tsx).
 */
export async function fetchOpiniones(filters: FetchOpinionesFilters = {}): Promise<PaginaOpiniones> {
  await requireSuperAdmin();
  const supabase = await createClient();
  const porPagina = OPINIONES_POR_PAGINA;
  const tipo = esTipoOpinion(filters.tipo) ? filters.tipo : null;
  const respuesta = esRespuestaOpinion(filters.respuesta) ? filters.respuesta : null;
  const paginaPedida = Math.max(1, Math.floor(Number(filters.pagina) || 1));

  const vacio: PaginaOpiniones = {
    resumen: resumenVacio(),
    opiniones: [],
    total: 0,
    pagina: 1,
    porPagina,
    sinTabla: false,
  };

  /** Conteo con el filtro de tipo (el resumen no depende del filtro de respuesta). */
  const contar = () => {
    const q = supabase.from("opiniones_compra").select("id", { count: "exact", head: true });
    return tipo ? q.eq("tipo", tipo) : q;
  };
  const hace30Dias = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  // 1. Resumen: total, últimos 30 días y una cuenta por respuesta.
  const [totalRes, recientesRes, ...porRespuestaRes] = await Promise.all([
    contar(),
    contar().gte("created_at", hace30Dias),
    ...RESPUESTAS_OPINION.map((r) => contar().eq("respuesta", r.clave)),
  ]);
  const errorConteo = [totalRes, recientesRes, ...porRespuestaRes].find((c) => c.error)?.error ?? null;
  if (faltaTablaOpiniones(errorConteo)) return { ...vacio, sinTabla: true };
  if (errorConteo) {
    console.error("Error counting opiniones:", errorConteo);
    throw new Error(humanizeError(errorConteo, "cargar las opiniones"));
  }

  const resumen = resumenVacio();
  resumen.total = totalRes.count ?? 0;
  resumen.ultimos30Dias = recientesRes.count ?? 0;
  RESPUESTAS_OPINION.forEach((r, i) => {
    resumen.porRespuesta[r.clave] = porRespuestaRes[i].count ?? 0;
  });

  // 2. Filas de la página (la página se ajusta al total para no pedir un rango vacío).
  const total = respuesta ? resumen.porRespuesta[respuesta] : resumen.total;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginaPedida, paginas);
  if (total === 0) return { ...vacio, resumen, pagina };

  const desde = (pagina - 1) * porPagina;
  let consulta = supabase.from("opiniones_compra").select(SELECT_FILA);
  if (tipo) consulta = consulta.eq("tipo", tipo);
  if (respuesta) consulta = consulta.eq("respuesta", respuesta);
  const { data, error } = await consulta
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(desde, desde + porPagina - 1);

  if (faltaTablaOpiniones(error)) return { ...vacio, sinTabla: true };
  if (error) {
    console.error("Error fetching opiniones:", error);
    throw new Error(humanizeError(error, "cargar las opiniones"));
  }

  const opiniones = ((data ?? []) as unknown as FilaOpinion[]).map((fila) => ({
    ...fila,
    pasajero: uno(fila.pasajero),
    cooperativa: uno(fila.cooperativa),
  }));

  return { resumen, opiniones, total, pagina, porPagina, sinTabla: false };
}
