import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ReservasLista } from "@/components/paquetes/venta/reservas-lista";
import type {
  PagoResumenReserva,
  PaqueteFiltroOpcion,
  ReservaPaquetePanel,
} from "@/components/paquetes/venta/tipos";
import { TablaSkeleton } from "@/components/tabla-skeleton";
import type { MonedaPago } from "@/lib/dinero";
import { humanizeError } from "@/lib/errores";
import { INICIO } from "@/lib/navigation";
import { exigirModuloPanel } from "@/lib/supabase/auth-guards";
import { createClient } from "@/lib/supabase/server";
import {
  CANALES_RESERVA_PAQUETE,
  ESTADOS_RESERVA_PAQUETE,
  type AcompanantePaquete,
  type CanalReservaPaquete,
  type EstadoReservaPaquete,
} from "@/lib/types/paquetes";

const SET_ESTADOS = new Set<string>(ESTADOS_RESERVA_PAQUETE);
const SET_CANALES = new Set<string>(CANALES_RESERVA_PAQUETE);

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function primeroObjeto(v: unknown): Record<string, unknown> | null {
  if (Array.isArray(v)) {
    const first = v[0];
    return esObjeto(first) ? first : null;
  }
  return esObjeto(v) ? v : null;
}

function aNumero(v: unknown, fallback = 0): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : fallback;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function aNumeroOpcional(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = aNumero(v, Number.NaN);
  return Number.isFinite(n) ? n : null;
}

function aTexto(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function aTextoOpcional(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const limpio = v.trim();
  return limpio.length > 0 ? limpio : null;
}

function normalizarAcompanantes(raw: unknown): AcompanantePaquete[] {
  if (!Array.isArray(raw)) return [];
  const res: AcompanantePaquete[] = [];
  for (const item of raw) {
    if (!esObjeto(item)) continue;
    const nombre = aTexto(item.nombre).trim();
    if (!nombre) continue;
    res.push({
      nombre,
      cedula: aTextoOpcional(item.cedula),
    });
  }
  return res;
}

function normalizarPago(raw: unknown): PagoResumenReserva | null {
  const obj = primeroObjeto(raw);
  if (!obj) return null;
  const monedaRaw = aTexto(obj.moneda);
  const moneda: MonedaPago | null = monedaRaw === "USD" || monedaRaw === "VES" ? monedaRaw : null;
  return {
    id: aTexto(obj.id),
    estado_verificacion: aTextoOpcional(obj.estado_verificacion),
    moneda,
    monto: aNumeroOpcional(obj.monto),
    monto_bs: aNumeroOpcional(obj.monto_bs),
    tipo_pago: aTextoOpcional(obj.tipo_pago),
    metodo_tipo: aTextoOpcional(obj.metodo_tipo),
    numero_referencia: aTextoOpcional(obj.numero_referencia),
  };
}

function normalizarReserva(row: Record<string, unknown>): ReservaPaquetePanel {
  const estadoRaw = aTexto(row.estado);
  const estado: EstadoReservaPaquete = SET_ESTADOS.has(estadoRaw)
    ? (estadoRaw as EstadoReservaPaquete)
    : "RESERVADA";
  const canalRaw = aTexto(row.canal);
  const canal: CanalReservaPaquete = SET_CANALES.has(canalRaw)
    ? (canalRaw as CanalReservaPaquete)
    : "PANEL";

  const pqObj = primeroObjeto(row.paquete);
  const salObj = primeroObjeto(row.salida);

  return {
    id: aTexto(row.id),
    codigo_reserva: aTexto(row.codigo_reserva),
    cooperativa_id: aTexto(row.cooperativa_id),
    paquete_id: aTexto(row.paquete_id),
    salida_id: aTexto(row.salida_id),
    cantidad_personas: Math.max(1, Math.trunc(aNumero(row.cantidad_personas, 1))),
    precio_unitario_usd: aNumero(row.precio_unitario_usd, 0),
    total_usd: aNumero(row.total_usd, 0),
    titular_nombre: aTexto(row.titular_nombre),
    titular_cedula: aTexto(row.titular_cedula),
    titular_telefono: aTextoOpcional(row.titular_telefono),
    acompanantes: normalizarAcompanantes(row.acompanantes),
    notas: aTextoOpcional(row.notas),
    estado,
    canal,
    motivo_cancelacion: aTextoOpcional(row.motivo_cancelacion),
    monto_reembolso: aNumeroOpcional(row.monto_reembolso),
    reembolso_procesado: row.reembolso_procesado === true,
    reembolso_procesado_at: aTextoOpcional(row.reembolso_procesado_at),
    created_at: aTexto(row.created_at),
    paquete: pqObj
      ? {
          id: aTexto(pqObj.id),
          titulo: aTexto(pqObj.titulo),
          ciudad_destino: aTexto(pqObj.ciudad_destino),
          estado_destino: aTexto(pqObj.estado_destino),
          punto_encuentro: aTextoOpcional(pqObj.punto_encuentro),
        }
      : null,
    salida: salObj
      ? {
          id: aTexto(salObj.id),
          fecha_inicio: aTexto(salObj.fecha_inicio),
          fecha_fin: aTexto(salObj.fecha_fin),
          hora_salida: aTextoOpcional(salObj.hora_salida),
        }
      : null,
    pago: normalizarPago(row.pago),
  };
}

export default async function ReservasPaquetesPage() {
  const user = await exigirModuloPanel("paquetes_turisticos");
  if (!user.cooperativa_id) redirect(INICIO);

  const supabase = await createClient();

  const [reservasRes, paquetesRes] = await Promise.all([
    supabase
      .from("reservas_paquetes")
      .select(
        `
        id,
        codigo_reserva,
        cooperativa_id,
        paquete_id,
        salida_id,
        cantidad_personas,
        precio_unitario_usd,
        total_usd,
        titular_nombre,
        titular_cedula,
        titular_telefono,
        acompanantes,
        notas,
        estado,
        canal,
        motivo_cancelacion,
        monto_reembolso,
        reembolso_procesado,
        reembolso_procesado_at,
        created_at,
        paquete:paquetes!paquete_id(id, titulo, ciudad_destino, estado_destino, punto_encuentro),
        salida:paquete_salidas!salida_id(id, fecha_inicio, fecha_fin, hora_salida),
        pago:pagos!reservas_paquetes_pago_id_fkey(id, estado_verificacion, moneda, monto, monto_bs, tipo_pago, metodo_tipo, numero_referencia)
        `
      )
      .eq("cooperativa_id", user.cooperativa_id)
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("paquetes")
      .select("id, titulo")
      .eq("cooperativa_id", user.cooperativa_id)
      .order("titulo", { ascending: true })
      .limit(500),
  ]);

  if (reservasRes.error) {
    console.error("[ReservasPaquetesPage] reservas:", reservasRes.error);
  }
  if (paquetesRes.error) {
    console.error("[ReservasPaquetesPage] paquetes:", paquetesRes.error);
  }

  const reservas: ReservaPaquetePanel[] = (reservasRes.data ?? [])
    .filter(esObjeto)
    .map((row) => normalizarReserva(row));

  const paquetes: PaqueteFiltroOpcion[] = (paquetesRes.data ?? [])
    .filter(esObjeto)
    .map((row) => ({
      id: aTexto(row.id),
      titulo: aTexto(row.titulo),
    }))
    .filter((p) => p.id.length > 0 && p.titulo.length > 0);

  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
          <TablaSkeleton columnas={6} conFiltros />
        </div>
      }
    >
      <ReservasLista
        reservas={reservas}
        paquetes={paquetes}
        errorCarga={
          reservasRes.error ? humanizeError(reservasRes.error, "cargar las reservas") : null
        }
      />
    </Suspense>
  );
}
