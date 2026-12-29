import { createClient } from "@/lib/supabase/server";
import { requireSuperAdmin } from "./admin-auth";
import {
  CATEGORIAS_SOPORTE_WEB,
  ESTADOS_BAJA_WEB,
  ESTADOS_DEMANDA,
  ESTADOS_SOPORTE_WEB,
  VERTICALES_DEMANDA,
  type CategoriaSoporteWeb,
  type DatosAdminDemanda,
  type DemandaPorVertical,
  type EstadoBajaWeb,
  type EstadoDemanda,
  type EstadoSoporteWeb,
  type MetricaExperimento,
  type MetricasDemandaCobertura,
  type NivelSlaOperador,
  type RutaSinCobertura,
  type SlaOperador,
  type SolicitudBajaWebRow,
  type SolicitudDemandaRow,
  type SolicitudSoporteWebRow,
  type Top404,
  type TotalesDemanda,
  type VerticalDemanda,
} from "@/lib/types/admin-demanda";

export {
  CATEGORIAS_SOPORTE_WEB,
  ESTADOS_BAJA_WEB,
  ESTADOS_DEMANDA,
  ESTADOS_SOPORTE_WEB,
  VERTICALES_DEMANDA,
};
export type {
  CategoriaSoporteWeb,
  DatosAdminDemanda,
  DemandaPorVertical,
  EstadoBajaWeb,
  EstadoDemanda,
  EstadoSoporteWeb,
  MetricaExperimento,
  MetricasDemandaCobertura,
  NivelSlaOperador,
  RutaSinCobertura,
  SlaOperador,
  SolicitudBajaWebRow,
  SolicitudDemandaRow,
  SolicitudSoporteWebRow,
  Top404,
  TotalesDemanda,
  VerticalDemanda,
};

const TOTALES_VACIOS: TotalesDemanda = {
  waitlist_pendientes: 0,
  waitlist_periodo: 0,
  busquedas_vacias: 0,
  errores_404: 0,
  soporte_abierto: 0,
  bajas_pendientes: 0,
};

const METRICAS_VACIAS: MetricasDemandaCobertura = {
  totales: TOTALES_VACIOS,
  rutas_sin_cobertura: [],
  demanda_por_vertical: [],
  top_404: [],
  experimentos: [],
};

function faltaObjetoBD(err: { code?: string } | null | undefined): boolean {
  return (
    err?.code === "42P01" ||
    err?.code === "PGRST205" ||
    err?.code === "PGRST202" ||
    err?.code === "42883"
  );
}

function num(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function numNullable(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function strNullable(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t.length > 0 ? t : null;
}

function normalizarNivelSla(v: unknown): NivelSlaOperador {
  if (v === "OPTIMO" || v === "ATENCION" || v === "CRITICO" || v === "SIN_DATOS") return v;
  return "SIN_DATOS";
}

function normalizarMetricas(raw: unknown): MetricasDemandaCobertura {
  if (!raw || typeof raw !== "object") return METRICAS_VACIAS;
  const obj = raw as Record<string, unknown>;
  const tot = (obj.totales && typeof obj.totales === "object" ? obj.totales : {}) as Record<string, unknown>;

  const rutas = Array.isArray(obj.rutas_sin_cobertura)
    ? obj.rutas_sin_cobertura.map((r) => {
        const x = (r ?? {}) as Record<string, unknown>;
        return {
          origen: strNullable(x.origen),
          destino: strNullable(x.destino),
          vertical: typeof x.vertical === "string" && x.vertical ? x.vertical : "pasaje",
          busquedas_vacias: num(x.busquedas_vacias),
          waitlist_count: num(x.waitlist_count),
          total_demanda: num(x.total_demanda),
        };
      })
    : [];

  const porVertical = Array.isArray(obj.demanda_por_vertical)
    ? obj.demanda_por_vertical.map((v) => {
        const x = (v ?? {}) as Record<string, unknown>;
        return {
          vertical: typeof x.vertical === "string" && x.vertical ? x.vertical : "pasaje",
          pendientes: num(x.pendientes),
          total: num(x.total),
        };
      })
    : [];

  const top404 = Array.isArray(obj.top_404)
    ? obj.top_404
        .map((t) => {
          const x = (t ?? {}) as Record<string, unknown>;
          return {
            ruta_path: typeof x.ruta_path === "string" ? x.ruta_path : "",
            hits: num(x.hits),
            ultimo_visto: typeof x.ultimo_visto === "string" ? x.ultimo_visto : "",
            referrer: strNullable(x.referrer),
          };
        })
        .filter((t) => t.ruta_path.length > 0)
    : [];

  const experimentos = Array.isArray(obj.experimentos)
    ? obj.experimentos
        .map((e) => {
          const x = (e ?? {}) as Record<string, unknown>;
          return {
            experimento: typeof x.experimento === "string" ? x.experimento : "",
            variante: typeof x.variante === "string" ? x.variante : "",
            exposiciones: num(x.exposiciones),
            conversiones: num(x.conversiones),
          };
        })
        .filter((e) => e.experimento.length > 0)
    : [];

  return {
    totales: {
      waitlist_pendientes: num(tot.waitlist_pendientes),
      waitlist_periodo: num(tot.waitlist_periodo),
      busquedas_vacias: num(tot.busquedas_vacias),
      errores_404: num(tot.errores_404),
      soporte_abierto: num(tot.soporte_abierto),
      bajas_pendientes: num(tot.bajas_pendientes),
    },
    rutas_sin_cobertura: rutas,
    demanda_por_vertical: porVertical,
    top_404: top404,
    experimentos,
  };
}

function normalizarSla(raw: unknown): SlaOperador[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const x = (item ?? {}) as Record<string, unknown>;
      return {
        cooperativa_id: typeof x.cooperativa_id === "string" ? x.cooperativa_id : "",
        nombre: typeof x.nombre === "string" ? x.nombre : "Operador",
        tipo_aliado: strNullable(x.tipo_aliado),
        pagos_verificados: num(x.pagos_verificados),
        pagos_pendientes: num(x.pagos_pendientes),
        pagos_rechazados: num(x.pagos_rechazados),
        minutos_mediana_verificacion: numNullable(x.minutos_mediana_verificacion),
        minutos_promedio_verificacion: numNullable(x.minutos_promedio_verificacion),
        tasa_aprobacion: numNullable(x.tasa_aprobacion),
        calificacion_promedio: numNullable(x.calificacion_promedio),
        total_calificaciones: num(x.total_calificaciones),
        total_opiniones: num(x.total_opiniones),
        opiniones_positivas_pct: numNullable(x.opiniones_positivas_pct),
        nivel_sla: normalizarNivelSla(x.nivel_sla),
      };
    })
    .filter((x) => x.cooperativa_id.length > 0);
}

/**
 * Carga el panel de demanda, cobertura, SLA de operadores, monitoreo 404,
 * experimentos de conversión y colas de soporte/bajas web.
 * Cada fuente degrada a vacío si la migración aún no está aplicada.
 */
export async function obtenerDatosAdminDemanda(dias = 30): Promise<DatosAdminDemanda> {
  await requireSuperAdmin();
  const diasLimpios = Math.max(1, Math.min(Math.trunc(dias) || 30, 365));
  const supabase = await createClient();
  const ahoraIso = new Date().toISOString();

  let migracionPendiente = false;

  const [metricas, slaOperadores, solicitudesDemanda, solicitudesSoporte, solicitudesBaja] = await Promise.all([
    (async (): Promise<MetricasDemandaCobertura> => {
      try {
        const { data, error } = await supabase.rpc("fn_metricas_demanda_cobertura", { p_dias: diasLimpios });
        if (error) {
          if (faltaObjetoBD(error)) {
            migracionPendiente = true;
          } else {
            console.error("[obtenerDatosAdminDemanda] fn_metricas_demanda_cobertura:", error);
          }
          return METRICAS_VACIAS;
        }
        return normalizarMetricas(data);
      } catch (err) {
        console.error("[obtenerDatosAdminDemanda] fn_metricas_demanda_cobertura exception:", err);
        return METRICAS_VACIAS;
      }
    })(),

    (async (): Promise<SlaOperador[]> => {
      try {
        const { data, error } = await supabase.rpc("fn_sla_operadores", { p_dias: diasLimpios });
        if (error) {
          if (faltaObjetoBD(error)) {
            migracionPendiente = true;
          } else {
            console.error("[obtenerDatosAdminDemanda] fn_sla_operadores:", error);
          }
          return [];
        }
        return normalizarSla(data);
      } catch (err) {
        console.error("[obtenerDatosAdminDemanda] fn_sla_operadores exception:", err);
        return [];
      }
    })(),

    (async (): Promise<SolicitudDemandaRow[]> => {
      try {
        const { data, error } = await supabase
          .from("solicitudes_demanda")
          .select(
            "id, vertical, origen, destino, fecha_deseada, referencia_item, nombre, contacto_whatsapp, contacto_email, nota, estado, created_at"
          )
          .order("created_at", { ascending: false })
          .limit(100);
        if (error) {
          if (faltaObjetoBD(error)) {
            migracionPendiente = true;
          } else {
            console.error("[obtenerDatosAdminDemanda] solicitudes_demanda:", error);
          }
          return [];
        }
        return (data ?? []) as SolicitudDemandaRow[];
      } catch (err) {
        console.error("[obtenerDatosAdminDemanda] solicitudes_demanda exception:", err);
        return [];
      }
    })(),

    (async (): Promise<SolicitudSoporteWebRow[]> => {
      try {
        const { data, error } = await supabase
          .from("solicitudes_soporte_web")
          .select("id, folio, categoria, referencia_codigo, nombre, contacto, mensaje, ruta_origen, estado, created_at")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) {
          if (faltaObjetoBD(error)) {
            migracionPendiente = true;
          } else {
            console.error("[obtenerDatosAdminDemanda] solicitudes_soporte_web:", error);
          }
          return [];
        }
        return (data ?? []) as SolicitudSoporteWebRow[];
      } catch (err) {
        console.error("[obtenerDatosAdminDemanda] solicitudes_soporte_web exception:", err);
        return [];
      }
    })(),

    (async (): Promise<SolicitudBajaWebRow[]> => {
      try {
        const { data, error } = await supabase
          .from("solicitudes_baja_web")
          .select("id, folio, email, telefono, motivo, estado, sla_fecha_limite, notas_admin, atendida_at, created_at")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) {
          if (faltaObjetoBD(error)) {
            migracionPendiente = true;
          } else {
            console.error("[obtenerDatosAdminDemanda] solicitudes_baja_web:", error);
          }
          return [];
        }
        return (data ?? []) as SolicitudBajaWebRow[];
      } catch (err) {
        console.error("[obtenerDatosAdminDemanda] solicitudes_baja_web exception:", err);
        return [];
      }
    })(),
  ]);

  return {
    dias: diasLimpios,
    ahoraIso,
    metricas,
    slaOperadores,
    solicitudesDemanda,
    solicitudesSoporte,
    solicitudesBaja,
    migracionPendiente,
  };
}
