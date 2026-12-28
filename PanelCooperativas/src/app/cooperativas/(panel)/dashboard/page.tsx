import { createClient } from "@/lib/supabase/server";
import { getUserProfile } from "@/lib/supabase/cached";
import { obtenerTasaBCV } from "@/lib/tasa-bcv";
import { esSoloAgencia, tieneModulo } from "@/lib/aliados";
import { formatFechaVE, hoyVE, rangoDiaVE, sumarDiasVE } from "@/lib/fechas";
import { resumirIngresos } from "@/lib/types/admin-dashboard";
import { formatMoney } from "@/lib/dinero";
import type { ChecklistCooperativa } from "@/components/checklist-puesta-en-marcha";
import { cargarBandeja } from "./actions";
import { ResumenVista, type EncomiendaReciente, type SlaOperadorResumen } from "./resumen-vista";
import { ResumenAgencia, type ReservaPaqueteReciente } from "./resumen-agencia";

const TABLA_INEXISTENTE = new Set(["42P01", "PGRST205"]);

function esTablaInexistente(error: { code?: string | null } | null | undefined): boolean {
  return Boolean(error?.code && TABLA_INEXISTENTE.has(error.code));
}

type FilaReservaHoy = {
  id: string;
  cantidad_personas: number | string | null;
};

type FilaSlaOperadorRpc = {
  pagos_verificados?: number | string | null;
  pagos_pendientes?: number | string | null;
  pagos_rechazados?: number | string | null;
  minutos_mediana_verificacion?: number | string | null;
  minutos_promedio_verificacion?: number | string | null;
  tasa_aprobacion?: number | string | null;
  calificacion_promedio?: number | string | null;
  total_calificaciones?: number | string | null;
  total_opiniones?: number | string | null;
  opiniones_positivas_pct?: number | string | null;
  nivel_sla?: string | null;
};

function aNumeroONull(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normalizarSla(data: unknown): SlaOperadorResumen | null {
  const lista = Array.isArray(data) ? data : data && typeof data === "object" ? [data] : [];
  const fila = lista[0] as FilaSlaOperadorRpc | undefined;
  if (!fila || typeof fila !== "object") return null;

  const nivelRaw = fila.nivel_sla;
  const nivel: SlaOperadorResumen["nivel_sla"] =
    nivelRaw === "OPTIMO" || nivelRaw === "ATENCION" || nivelRaw === "CRITICO" || nivelRaw === "SIN_DATOS"
      ? nivelRaw
      : "SIN_DATOS";

  return {
    pagos_verificados: Number(fila.pagos_verificados ?? 0) || 0,
    pagos_pendientes: Number(fila.pagos_pendientes ?? 0) || 0,
    pagos_rechazados: Number(fila.pagos_rechazados ?? 0) || 0,
    minutos_mediana_verificacion: aNumeroONull(fila.minutos_mediana_verificacion),
    minutos_promedio_verificacion: aNumeroONull(fila.minutos_promedio_verificacion),
    tasa_aprobacion: aNumeroONull(fila.tasa_aprobacion),
    calificacion_promedio: aNumeroONull(fila.calificacion_promedio),
    total_calificaciones: Number(fila.total_calificaciones ?? 0) || 0,
    total_opiniones: Number(fila.total_opiniones ?? 0) || 0,
    opiniones_positivas_pct: aNumeroONull(fila.opiniones_positivas_pct),
    nivel_sla: nivel,
  };
}

type FilaReservaReciente = {
  id: string;
  codigo_reserva: string;
  titular_nombre: string | null;
  cantidad_personas: number | string | null;
  total_usd: number | string | null;
  estado: string;
  created_at: string;
  paquete: { titulo: string | null } | { titulo: string | null }[] | null;
  salida: { fecha_inicio: string | null } | { fecha_inicio: string | null }[] | null;
};

function normalizarReservaReciente(f: FilaReservaReciente): ReservaPaqueteReciente {
  const paquete = Array.isArray(f.paquete) ? f.paquete[0] : f.paquete;
  const salida = Array.isArray(f.salida) ? f.salida[0] : f.salida;
  return {
    id: f.id,
    codigo: f.codigo_reserva,
    titular_nombre: f.titular_nombre || "Sin nombre",
    cantidad_personas: Number(f.cantidad_personas ?? 1) || 1,
    total_usd: Number(f.total_usd ?? 0) || 0,
    estado: f.estado,
    created_at: f.created_at,
    paquete_titulo: paquete?.titulo || "Paquete turístico",
    fecha_inicio: salida?.fecha_inicio ?? null,
  };
}

const SELECT_RECIENTES =
  "id, tracking_id, receiver_nombre, estado, created_at, estado_origen, ciudad_origen, estado_destino, ciudad_destino, origen_registro, remitente_nombre, sender:profiles!sender_id(nombre_completo)";
// Respaldo mientras la base no tenga las columnas de la fase 3 (migración 20260720000002).
const SELECT_RECIENTES_BASICO =
  "id, tracking_id, receiver_nombre, estado, created_at, estado_origen, ciudad_origen, estado_destino, ciudad_destino, sender:profiles!sender_id(nombre_completo)";

export default async function DashboardPage() {
  // getUserProfile() y obtenerTasaBCV() usan React cache(): el layout ya los
  // pidió, así que aquí se resuelven sin otra consulta.
  const [user, tasa] = await Promise.all([getUserProfile(), obtenerTasaBCV()]);
  if (!user) return null;

  const supabase = await createClient();
  const cooperativaId = user.cooperativa_id;
  const userRole = user.role;
  const esAdmin = userRole === "admin_cooperativa";
  // Día de hoy en Venezuela (UTC-4), sin depender de la zona horaria del servidor.
  const hoy = hoyVE();
  const { desde: hoyInicio, hasta: hoyFin } = rangoDiaVE(hoy);

  const cargarRecientes = async () => {
    const consulta = (select: string) =>
      supabase
        .from("encomiendas")
        .select(select)
        .eq("cooperativa_id", cooperativaId)
        .order("created_at", { ascending: false })
        .limit(20);
    const res = await consulta(SELECT_RECIENTES);
    // 42703 = columna inexistente: la migración de la fase 3 aún no se aplicó.
    return res.error?.code === "42703" ? consulta(SELECT_RECIENTES_BASICO) : res;
  };

  const leerPagosDelDia = async () => {
    const PAGINA = 1000;
    const MAX_PAGINAS = 50;
    const filas: { monto: number | string | null; monto_bs: number | string | null }[] = [];
    for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
      const { data, error } = await supabase
        .from("pagos")
        .select("id, monto, monto_bs")
        .eq("cooperativa_id", cooperativaId)
        .eq("verificado", true)
        .gte("verificado_at", hoyInicio)
        .lte("verificado_at", hoyFin)
        .order("id", { ascending: true })
        .range(pagina * PAGINA, pagina * PAGINA + PAGINA - 1);
      if (error) return { data: null, error };
      filas.push(...(data ?? []));
      if ((data ?? []).length < PAGINA) break;
    }
    return { data: filas, error: null };
  };

  const cargarSla = async (): Promise<SlaOperadorResumen | null> => {
    try {
      const res = await supabase.rpc("fn_sla_operadores", {
        p_dias: 30,
        p_cooperativa_id: cooperativaId,
      });
      if (res.error) return null;
      return normalizarSla(res.data);
    } catch {
      return null;
    }
  };

  // ── Resumen exclusivo para agencias de viajes (solo paquetes turísticos) ──
  if (esSoloAgencia(user.cooperativa_modulos)) {
    const [reservasHoyRes, kpiPagos, paquetesPublicadosRes, recientesRes, checklistRes, bandeja, sla] =
      await Promise.all([
        supabase
          .from("reservas_paquetes")
          .select("id, cantidad_personas")
          .eq("cooperativa_id", cooperativaId)
          .in("estado", ["PAGADA", "COMPLETADA"])
          .gte("created_at", hoyInicio)
          .lte("created_at", hoyFin),

        leerPagosDelDia(),

        supabase
          .from("paquetes")
          .select("id", { count: "exact", head: true })
          .eq("cooperativa_id", cooperativaId)
          .eq("estado", "PUBLICADO"),

        supabase
          .from("reservas_paquetes")
          .select(
            "id, codigo_reserva, titular_nombre, cantidad_personas, total_usd, estado, created_at, paquete:paquetes!paquete_id(titulo), salida:paquete_salidas!salida_id(fecha_inicio)"
          )
          .eq("cooperativa_id", cooperativaId)
          .order("created_at", { ascending: false })
          .limit(10),

        esAdmin ? supabase.rpc("fn_checklist_cooperativa") : Promise.resolve(null),

        cargarBandeja(),

        cargarSla(),
      ]);

    const reservasHoyError = reservasHoyRes.error && !esTablaInexistente(reservasHoyRes.error);
    const recientesError = Boolean(recientesRes.error && !esTablaInexistente(recientesRes.error));
    if (reservasHoyError) console.error("[DashboardPage] reservas hoy:", reservasHoyRes.error);
    if (kpiPagos.error) console.error("[DashboardPage] pagos:", kpiPagos.error);
    if (paquetesPublicadosRes.error) {
      console.error("[DashboardPage] paquetes publicados:", paquetesPublicadosRes.error);
    }
    if (recientesError) console.error("[DashboardPage] reservas recientes:", recientesRes.error);
    if (checklistRes?.error) console.error("[DashboardPage] checklist:", checklistRes.error);

    const filasHoy = reservasHoyError ? [] : ((reservasHoyRes.data ?? []) as FilaReservaHoy[]);
    const cuposHoy = filasHoy.reduce((sum, r) => sum + (Number(r.cantidad_personas ?? 0) || 0), 0);
    const paquetesPublicadosCount = paquetesPublicadosRes.error ? 0 : (paquetesPublicadosRes.count ?? 0);
    const ingresos = resumirIngresos(kpiPagos.data, tasa?.tasa ?? null);
    const checklist = (checklistRes && !checklistRes.error ? checklistRes.data : null) as ChecklistCooperativa | null;
    const reservasRecientes = recientesError
      ? []
      : ((recientesRes.data ?? []) as unknown as FilaReservaReciente[]).map(normalizarReservaReciente);

    return (
      <ResumenAgencia
        esAdmin={esAdmin}
        checklist={checklist}
        bandeja={bandeja}
        kpis={{
          reservasHoy: reservasHoyError ? "—" : String(filasHoy.length),
          cuposHoy: reservasHoyError ? "—" : String(cuposHoy),
          paquetesPublicados: paquetesPublicadosRes.error ? "—" : String(paquetesPublicadosCount),
        }}
        paquetesPublicadosCount={paquetesPublicadosCount}
        ingresos={kpiPagos.error ? null : formatMoney({ usd: ingresos.usd, bs: ingresos.bs, tasa: null })}
        kpisConError={Boolean(reservasHoyError || kpiPagos.error || paquetesPublicadosRes.error)}
        sla={sla}
        reservasRecientes={reservasRecientes}
        recientesError={recientesError}
      />
    );
  }

  const esHibridoPaquetes =
    tieneModulo(user.cooperativa_modulos, "paquetes_turisticos") &&
    !esSoloAgencia(user.cooperativa_modulos);

  // ── Todas las consultas en paralelo (cooperativas) ──────────────────────
  const [
    kpiRecibidas,
    kpiDespachadas,
    kpiBoletos,
    kpiPagos,
    kpiPaquetesHoy,
    recentData,
    adminData,
    checklistRes,
    bandeja,
    sla,
  ] = await Promise.all([
    // KPI 1 — Encomiendas recibidas hoy
    supabase
      .from("encomiendas")
      .select("id", { count: "exact", head: true })
      .eq("cooperativa_id", cooperativaId)
      .gte("created_at", hoyInicio)
      .lte("created_at", hoyFin)
      .not("estado", "eq", "PENDIENTE_DE_ESCANEO"),

    // KPI 2 — Encomiendas despachadas hoy
    supabase
      .from("encomienda_estado_historial")
      .select("id, encomiendas!inner(cooperativa_id)", { count: "exact", head: true })
      .eq("estado_nuevo", "EN_TRANSITO")
      .eq("encomiendas.cooperativa_id", cooperativaId)
      .gte("created_at", hoyInicio)
      .lte("created_at", hoyFin),

    // KPI 3 — Boletos vendidos hoy
    supabase
      .from("boletos")
      .select("id", { count: "exact", head: true })
      .eq("cooperativa_id", cooperativaId)
      // Un boleto embarcado pasa a USADO: sigue siendo una venta del día.
      .in("estado", ["PAGADO", "USADO"])
      .gte("created_at", hoyInicio)
      .lte("created_at", hoyFin),

    // KPI 4 — Ingresos del día: pagos verificados HOY (por verificado_at, no por la fecha
    // en que el cliente los registró), en USD de referencia y Bs a la tasa de cada pago.
    // PostgREST devuelve como máximo 1000 filas por consulta: se lee por páginas para
    // que un día con más de 1000 pagos no muestre un total recortado sin avisar.
    leerPagosDelDia(),

    // KPI 5 (aliado híbrido con paquetes turísticos) — Reservas de paquetes hoy
    esHibridoPaquetes
      ? supabase
          .from("reservas_paquetes")
          .select("id", { count: "exact", head: true })
          .eq("cooperativa_id", cooperativaId)
          .in("estado", ["PAGADA", "COMPLETADA"])
          .gte("created_at", hoyInicio)
          .lte("created_at", hoyFin)
      : Promise.resolve(null),

    // Encomiendas recientes
    cargarRecientes(),

    // Solo administrador: gráfico de actividad (comisiones ocultas temporalmente en el resumen)
    esAdmin
      ? Promise.all(
          Array.from({ length: 7 })
            .map((_, i) => sumarDiasVE(hoy, -(6 - i)))
            .map(async (dia) => {
              const { desde: start, hasta: end } = rangoDiaVE(dia);
              const [encRes, bolRes] = await Promise.all([
                supabase
                  .from("encomiendas")
                  .select("id", { count: "exact", head: true })
                  .eq("cooperativa_id", cooperativaId)
                  .gte("created_at", start)
                  .lte("created_at", end),
                supabase
                  .from("boletos")
                  .select("id", { count: "exact", head: true })
                  .eq("cooperativa_id", cooperativaId)
                  .in("estado", ["PAGADO", "USADO"])
                  .gte("created_at", start)
                  .lte("created_at", end),
              ]);
              return {
                date: formatFechaVE(dia, { day: "2-digit", month: "2-digit" }),
                encomiendas: encRes.count || 0,
                boletos: bolRes.count || 0,
              };
            })
        )
      : Promise.resolve(null),

    // Puesta en marcha (solo administrador)
    esAdmin ? supabase.rpc("fn_checklist_cooperativa") : Promise.resolve(null),

    // "Requiere tu atención" (#51): conteos de lo pendiente en una sola RPC
    cargarBandeja(),

    // SLA de verificación digital y satisfacción (últimos 30 días)
    cargarSla(),
  ]);

  const paquetesHoyError = Boolean(
    kpiPaquetesHoy?.error && !esTablaInexistente(kpiPaquetesHoy.error)
  );
  if (kpiPagos.error) console.error("[DashboardPage] pagos:", kpiPagos.error);
  if (paquetesHoyError) console.error("[DashboardPage] reservas paquetes hoy:", kpiPaquetesHoy?.error);
  if (recentData.error) console.error("[DashboardPage] encomiendas recientes:", recentData.error);
  // Sin la migración de la fase 3 la RPC no existe: la tarjeta simplemente no se muestra.
  if (checklistRes?.error) console.error("[DashboardPage] checklist:", checklistRes.error);
  const checklist = (checklistRes && !checklistRes.error ? checklistRes.data : null) as ChecklistCooperativa | null;

  const kpi = (r: { count: number | null; error: unknown }) => (r.error ? "—" : String(r.count ?? 0));
  const reservasPaquetesHoy = !esHibridoPaquetes || !kpiPaquetesHoy
    ? null
    : esTablaInexistente(kpiPaquetesHoy.error)
      ? null
      : kpi(kpiPaquetesHoy);
  // Σ coalesce(monto_bs, monto × tasa de hoy) en Bs; cada pago a su propia tasa (sin la de hoy como referencia).
  const ingresos = resumirIngresos(kpiPagos.data, tasa?.tasa ?? null);

  return (
    <ResumenVista
      esAdmin={esAdmin}
      checklist={checklist}
      bandeja={bandeja}
      kpis={{ recibidas: kpi(kpiRecibidas), despachadas: kpi(kpiDespachadas), boletos: kpi(kpiBoletos) }}
      reservasPaquetesHoy={reservasPaquetesHoy}
      ingresos={kpiPagos.error ? null : formatMoney({ usd: ingresos.usd, bs: ingresos.bs, tasa: null })}
      // Un KPI que falla muestra "—" y un solo aviso encima de la fila (PU-14), nunca un 0 engañoso.
      kpisConError={
        [kpiRecibidas, kpiDespachadas, kpiBoletos, kpiPagos].some((r) => r.error) || paquetesHoyError
      }
      sla={sla}
      chartData={adminData ?? []}
      encomiendasRecientes={(recentData.data ?? []) as unknown as EncomiendaReciente[]}
      recientesError={Boolean(recentData.error)}
    />
  );
}
