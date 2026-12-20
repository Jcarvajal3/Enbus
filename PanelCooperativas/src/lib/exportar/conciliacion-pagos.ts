// ─── Conciliación de pagos: filas para exportar (CSV y PDF) ─────────────────
// Función pura: de los pagos verificados de un día (fn_pagos_conciliacion) a filas ya formateadas.

import { formatFechaVE, formatFechaHoraVE } from "@/lib/fechas";
import { nombreMetodo } from "@/components/pagos/formato-pago";
import type { PagoPorVerificar, TipoRecursoPago } from "@/lib/types/pagos";
import { decimalCsv, textoCsv } from "./csv";

export type TipoConciliacion = TipoRecursoPago;

export const ENCABEZADOS_CONCILIACION = [
  "Nombre",
  "Monto USD",
  "Monto Bs",
  "Tasa BCV",
  "Referencia",
  "Método de pago",
  "Fecha del pago",
  "Ruta",
] as const;

export interface FilaConciliacion {
  nombre: string;
  usd: number;
  bs: number | null;
  tasa: number | null;
  tasaFecha: string;
  referencia: string;
  metodo: string;
  fecha: string;
  ruta: string;
}

const redondear2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function fechaDelPago(p: PagoPorVerificar): string {
  const f = p.fecha_transaccion;
  if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) return `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;
  return formatFechaVE(f || p.creado_at);
}

function metodoLegible(p: PagoPorVerificar): string {
  const base = nombreMetodo(p.metodo_tipo);
  return p.metodo_tipo !== "ZELLE" && p.banco_emisor ? `${base} (${p.banco_emisor})` : base;
}

function detalleConciliacion(p: PagoPorVerificar): string {
  if (p.tipo_recurso === "paquete") {
    const cupos =
      p.paquete_personas && p.paquete_personas > 0
        ? p.paquete_personas === 1
          ? "1 cupo"
          : `${p.paquete_personas} cupos`
        : null;
    const partes = [p.codigo_reserva_paquete, p.paquete_titulo, cupos].filter(Boolean);
    return partes.length > 0 ? partes.join(" · ") : (p.ruta ?? "");
  }
  return p.ruta ?? "";
}

export function filasConciliacion(pagos: PagoPorVerificar[], tipo: TipoConciliacion): FilaConciliacion[] {
  return pagos
    .filter((p) => p.tipo_recurso === tipo)
    .map((p) => {
      const usd = Number(p.monto_usd ?? 0);
      const tasa = p.tasa_bcv != null ? Number(p.tasa_bcv) : null;
      const bs =
        p.monto_bs != null ? Number(p.monto_bs) : usd && tasa ? redondear2(usd * tasa) : null;
      return {
        nombre: p.cliente_nombre ?? "",
        usd,
        bs,
        tasa,
        tasaFecha: p.tasa_bcv_fecha ? formatFechaVE(p.tasa_bcv_fecha) : "",
        referencia: p.numero_referencia ?? "",
        metodo: metodoLegible(p),
        fecha: fechaDelPago(p),
        ruta: detalleConciliacion(p),
      };
    });
}

export function totalesConciliacion(filas: FilaConciliacion[]) {
  return {
    usd: redondear2(filas.reduce((s, f) => s + f.usd, 0)),
    bs: redondear2(filas.reduce((s, f) => s + (f.bs ?? 0), 0)),
  };
}

export const TITULO_CONCILIACION: Record<TipoConciliacion, string> = {
  boleto: "Boletos",
  encomienda: "Encomiendas",
  paquete: "Paquetes",
};

const SUFIJO_ARCHIVO: Record<TipoConciliacion, string> = {
  boleto: "boletos",
  encomienda: "encomiendas",
  paquete: "paquetes",
};

/** "02/12/2026" desde 'AAAA-MM-DD'. */
export const fechaDMA = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`;

/** `fecha` es el día elegido ('AAAA-MM-DD'): conciliacion-boletos-2026-12-02.csv */
export function nombreArchivoConciliacion(tipo: TipoConciliacion, ext: "csv" | "pdf", fecha: string): string {
  return `conciliacion-${SUFIJO_ARCHIVO[tipo]}-${fecha}.${ext}`;
}

export function csvConciliacion(filas: FilaConciliacion[]): string {
  const lineas = filas.map((f) =>
    [
      textoCsv(f.nombre),
      decimalCsv(f.usd),
      f.bs != null ? decimalCsv(f.bs) : "",
      f.tasa != null ? decimalCsv(f.tasa, 4) : "",
      textoCsv(f.referencia),
      textoCsv(f.metodo),
      f.fecha,
      textoCsv(f.ruta),
    ].join(";")
  );
  return [ENCABEZADOS_CONCILIACION.join(";"), ...lineas].join("\r\n");
}

/** "02/12/2026 · 3:15 p. m." para el subtítulo del PDF. */
export const marcaGeneracion = () => formatFechaHoraVE(new Date());
