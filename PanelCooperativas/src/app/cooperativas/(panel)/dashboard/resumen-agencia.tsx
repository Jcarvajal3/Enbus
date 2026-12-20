"use client";

// ─── Resumen para agencias de viajes (paquetes turísticos) ───────────────────
// Vista enfocada en la operación de paquetes: accesos rápidos, puesta en marcha,
// bandeja de atención, KPIs del día y reservas recientes.

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle, Coins, Plus, Users, type Icon } from "@phosphor-icons/react";
import { PageHeader } from "@/components/page-header";
import { SectionLabel } from "@/components/section-label";
import { KpiCard } from "@/components/kpi-card";
import { IconTile } from "@/components/icon-tile";
import { EntityCard } from "@/components/entity-card";
import { ListaResponsive } from "@/components/lista-responsive";
import { CeldaEnlace } from "@/components/celda-enlace";
import { FilaVacia } from "@/components/fila-vacia";
import { Monto } from "@/components/monto";
import { StatusBadge } from "@/components/status-badge";
import { ErrorState } from "@/components/error-state";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChecklistPuestaEnMarcha, type ChecklistCooperativa } from "@/components/checklist-puesta-en-marcha";
import type { MontoFormateado } from "@/lib/dinero";
import { MSG } from "@/lib/errores";
import { formatFechaVE } from "@/lib/fechas";
import { ICONO_SECCION } from "@/lib/navigation";
import type { BandejaCooperativa } from "@/lib/types/operacion";
import { cn } from "@/lib/utils";
import { cargarBandeja, type ResultadoBandeja } from "./actions";
import { ErrorRecargable } from "./error-recargable";

export type ReservaPaqueteReciente = {
  id: string;
  codigo: string;
  titular_nombre: string;
  cantidad_personas: number;
  total_usd: number;
  estado: string;
  created_at: string;
  paquete_titulo: string;
  fecha_inicio: string | null;
};

export type DatosResumenAgencia = {
  esAdmin: boolean;
  checklist: ChecklistCooperativa | null;
  bandeja: ResultadoBandeja;
  /** "—" cuando el dato no se pudo cargar. */
  kpis: {
    reservasHoy: string;
    cuposHoy: string;
    paquetesPublicados: string;
  };
  /** Número real de paquetes publicados (para el checklist de puesta en marcha). */
  paquetesPublicadosCount: number;
  /** null si la consulta de pagos falló. */
  ingresos: MontoFormateado | null;
  kpisConError: boolean;
  reservasRecientes: ReservaPaqueteReciente[];
  recientesError: boolean;
};

function plural(n: number, uno: string, varios: string): string {
  return n === 1 ? uno : varios.replace("{n}", String(n));
}

function formatHoraCorta(hora: string | null): string {
  if (!hora) return "";
  return hora.slice(0, 5);
}

export function ResumenAgencia({
  esAdmin,
  checklist,
  bandeja,
  kpis,
  paquetesPublicadosCount,
  ingresos,
  kpisConError,
  reservasRecientes,
  recientesError,
}: DatosResumenAgencia) {
  const IconoVender = ICONO_SECCION.venderPaquete;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <PageHeader
        title="Resumen"
        principal={
          <Link href="/cooperativas/reservas-paquetes/vender" className={buttonVariants({ size: "lg" })}>
            <IconoVender aria-hidden />
            Vender paquete
          </Link>
        }
        secundarias={
          esAdmin
            ? [{ etiqueta: "Nuevo paquete", icono: Plus, href: "/cooperativas/paquetes/nuevo" }]
            : undefined
        }
      />

      {checklist && (
        <ChecklistPuestaEnMarcha
          checklist={checklist}
          soloAgencia
          paquetesPublicados={paquetesPublicadosCount}
        />
      )}

      <BandejaAtencionAgencia inicial={bandeja} />

      <section aria-label="Hoy" className="flex flex-col gap-4">
        <SectionLabel>Hoy</SectionLabel>
        {kpisConError && <ErrorRecargable titulo="No pudimos cargar algunos datos de hoy" />}
        <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
          <KpiCard
            title="Reservas hoy"
            value={kpis.reservasHoy}
            icon={ICONO_SECCION.reservasPaquetes}
          />
          <KpiCard
            title="Cupos vendidos hoy"
            value={kpis.cuposHoy}
            icon={Users}
          />
          <KpiCard
            title="Ingresos del día"
            tono="mint"
            value={ingresos ? <span aria-label={ingresos.accesible}>{ingresos.principal}</span> : "—"}
            detail={ingresos?.secundario ?? null}
            icon={Coins}
          />
          <KpiCard
            title="Paquetes publicados"
            value={kpis.paquetesPublicados}
            icon={ICONO_SECCION.paquetes}
          />
        </div>
      </section>

      <section aria-label="Reservas recientes" className="flex flex-col gap-4">
        <SectionLabel>Reservas recientes</SectionLabel>
        {recientesError ? (
          <ErrorRecargable titulo="No pudimos cargar las reservas recientes" />
        ) : (
          <ReservasRecientes items={reservasRecientes} />
        )}
      </section>
    </div>
  );
}

// ─── Bandeja de atención de agencia ──────────────────────────────────────────

type TarjetaAtencion = {
  clave: string;
  href: string;
  icono: Icon;
  titulo: string;
  detalle: ReactNode;
  urgente?: boolean;
};

function tarjetasAgencia(b: BandejaCooperativa): TarjetaAtencion[] {
  const lista: TarjetaAtencion[] = [];
  if (b.pagos_por_verificar > 0) {
    lista.push({
      clave: "pagos",
      href: "/cooperativas/pagos",
      icono: ICONO_SECCION.pagos,
      titulo: plural(b.pagos_por_verificar, "1 pago por verificar", "{n} pagos por verificar"),
      detalle: "Compáralos con tu banco y verifícalos.",
    });
  }
  if (b.reembolsos_por_devolver > 0) {
    lista.push({
      clave: "reembolsos",
      href: "/cooperativas/reembolsos",
      icono: ICONO_SECCION.reembolsos,
      titulo: plural(b.reembolsos_por_devolver, "1 reembolso por devolver", "{n} reembolsos por devolver"),
      detalle: <Monto usd={b.reembolsos_usd} size="sm" />,
    });
  }
  const prox = b.proxima_salida_paquete;
  if (prox) {
    const fecha = prox.fecha_inicio ? formatFechaVE(prox.fecha_inicio, { day: "2-digit", month: "2-digit" }) : "";
    const hora = formatHoraCorta(prox.hora_salida);
    const cuando = [fecha, hora].filter(Boolean).join(" · ");
    lista.push({
      clave: "proxima-salida-paquete",
      href: prox.paquete_id ? `/cooperativas/paquetes/${encodeURIComponent(prox.paquete_id)}` : "/cooperativas/paquetes",
      icono: ICONO_SECCION.paquetes,
      titulo: `Próxima salida: ${prox.titulo}${cuando ? ` (${cuando})` : ""}`,
      detalle: [
        plural(prox.cupos_vendidos, "1 cupo vendido", "{n} cupos vendidos"),
        plural(prox.cupos_disponibles, "1 cupo disponible", "{n} cupos disponibles"),
      ].join(" · "),
    });
  }
  return lista;
}

function BandejaAtencionAgencia({ inicial }: { inicial: ResultadoBandeja }) {
  const [resultado, setResultado] = useState<ResultadoBandeja>(inicial);

  const reintentar = async () => {
    try {
      setResultado(await cargarBandeja());
    } catch {
      setResultado({ ok: false, error: MSG.sinRed });
    }
  };

  return (
    <section aria-label="Requiere tu atención" className="flex flex-col gap-4">
      <SectionLabel>Requiere tu atención</SectionLabel>
      {!resultado.ok ? (
        <ErrorState
          compacto
          titulo="No pudimos cargar tus pendientes"
          descripcion={resultado.error}
          onReintentar={reintentar}
        />
      ) : (
        <ListaTarjetasAgencia bandeja={resultado.data} />
      )}
    </section>
  );
}

function ListaTarjetasAgencia({ bandeja }: { bandeja: BandejaCooperativa }) {
  const lista = tarjetasAgencia(bandeja);
  if (lista.length === 0) {
    return (
      <Card className="flex-row items-center gap-4 px-5 py-5">
        <IconTile icon={CheckCircle} tone="success" />
        <p className="text-[15px] font-medium text-foreground">Todo al día. Nada pendiente por ahora.</p>
      </Card>
    );
  }
  return (
    <>
      <ul role="list" aria-label="Requiere tu atención" className="flex flex-col gap-3 md:hidden">
        {lista.map(({ clave, href, icono: Icono, titulo, detalle, urgente }) => (
          <li key={clave}>
            <EntityCard
              href={href}
              leading={<IconTile icon={Icono} tone={urgente ? "warning" : "sky"} />}
              title={titulo}
              subtitle={typeof detalle === "string" ? detalle : undefined}
              adorno={typeof detalle === "string" ? undefined : detalle}
              lineasSubtitulo={2}
              etiqueta={typeof detalle === "string" ? `${titulo}. ${detalle}` : titulo}
              className={cn(urgente && "ring-1 ring-warning/40")}
            />
          </li>
        ))}
      </ul>
      <ul className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-3">
        {lista.map(({ clave, href, icono: Icono, titulo, detalle, urgente }) => (
          <li key={clave}>
            <Link
              href={href}
              className="group block h-full rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-accent-strong/30"
            >
              <Card
                className={cn(
                  "h-full flex-row items-start gap-4 px-5 py-5 motion-safe:transition-shadow group-hover:shadow-raised",
                  urgente && "ring-1 ring-warning/40"
                )}
              >
                <IconTile icon={Icono} tone={urgente ? "warning" : "sky"} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className={cn("text-[15px] leading-snug font-semibold", urgente ? "text-warning-text" : "text-foreground")}>
                    {titulo}
                  </span>
                  <span className="text-[13px] text-muted-foreground">{detalle}</span>
                </span>
                <ArrowRight
                  className="mt-1 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                  aria-hidden
                />
              </Card>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

// ─── Reservas recientes (tabla escritorio / tarjetas móvil) ──────────────────

const hrefReserva = (r: ReservaPaqueteReciente) =>
  `/cooperativas/reservas-paquetes?reserva=${encodeURIComponent(r.id)}`;

function ReservasRecientes({ items }: { items: ReservaPaqueteReciente[] }) {
  return (
    <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
      <ListaResponsive
        items={items}
        clave={(r) => r.id}
        etiqueta="Reservas recientes"
        vacio={
          <Table>
            <TableBody>
              <FilaVacia colSpan={7} icon={ICONO_SECCION.reservasPaquetes} titulo="Todavía no hay reservas" />
            </TableBody>
          </Table>
        }
        tabla={(filas) => (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Código</TableHead>
                <TableHead>Titular</TableHead>
                <TableHead className="hidden lg:table-cell">Paquete</TableHead>
                <TableHead className="hidden md:table-cell">Salida</TableHead>
                <TableHead className="hidden xl:table-cell">Personas</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((r) => (
                <TableRow key={r.id} className="relative">
                  <CeldaEnlace
                    href={hrefReserva(r)}
                    etiqueta={`Ver reserva ${r.codigo}`}
                    className="font-mono text-[13px] text-foreground"
                  >
                    {r.codigo}
                  </CeldaEnlace>
                  <TableCell className="max-w-48 truncate">{r.titular_nombre}</TableCell>
                  <TableCell className="hidden max-w-56 truncate lg:table-cell">{r.paquete_titulo}</TableCell>
                  <TableCell className="hidden whitespace-nowrap tabular-nums md:table-cell">
                    {r.fecha_inicio ? formatFechaVE(r.fecha_inicio) : "—"}
                  </TableCell>
                  <TableCell className="hidden tabular-nums xl:table-cell">
                    {plural(r.cantidad_personas, "1 persona", "{n} personas")}
                  </TableCell>
                  <TableCell className="text-right">
                    <Monto usd={r.total_usd} size="sm" align="right" />
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={r.estado} dominio="reserva_paquete" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        tarjeta={(r) => (
          <EntityCard
            href={hrefReserva(r)}
            leading={<IconTile icon={ICONO_SECCION.reservasPaquetes} tone="sky" />}
            title={r.titular_nombre}
            subtitle={[r.paquete_titulo, r.fecha_inicio ? formatFechaVE(r.fecha_inicio) : null].filter(Boolean).join(" · ")}
            adorno={<Monto usd={r.total_usd} size="sm" align="right" />}
            badge={<StatusBadge status={r.estado} dominio="reserva_paquete" />}
            meta={`${r.codigo} · ${plural(r.cantidad_personas, "1 persona", "{n} personas")}`}
            etiqueta={`Ver reserva ${r.codigo}`}
          />
        )}
      />
    </Card>
  );
}
