"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, Plus, X } from "@phosphor-icons/react";
import { BarraFiltros, TabsUrl } from "@/components/barra-filtros";
import { EmptyState } from "@/components/empty-state";
import { EntityCard } from "@/components/entity-card";
import { ErrorState } from "@/components/error-state";
import { IconTile } from "@/components/icon-tile";
import { ListaResponsive } from "@/components/lista-responsive";
import { Monto } from "@/components/monto";
import { PageHeader } from "@/components/page-header";
import { PaginacionTabla, usePaginacion } from "@/components/paginacion-tabla";
import { StatusBadge } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCambiarParams, useParamUrl } from "@/hooks/use-param-url";
import { formatFechaCalendario } from "@/lib/fechas";
import { normalizarTextoBusqueda } from "@/components/paquetes/helpers";
import { ReservaDetalleSheet } from "./reserva-detalle-sheet";
import {
  RUTA_VENDER_PAQUETE,
  estadoUiDeReserva,
  textoBuscableReserva,
  textoPersonas,
  type PaqueteFiltroOpcion,
  type ReservaPaquetePanel,
} from "./tipos";

const TAB_TODAS = "todas";

type TabEstadoReserva = typeof TAB_TODAS | "PAGADA" | "RESERVADA" | "COMPLETADA" | "CANCELADA";

export function ReservasLista({
  reservas,
  paquetes,
  errorCarga,
}: {
  reservas: ReservaPaquetePanel[];
  paquetes: PaqueteFiltroOpcion[];
  errorCarga: string | null;
}) {
  const router = useRouter();
  const [estadoUrl] = useParamUrl("estado", TAB_TODAS);
  const [queryUrl] = useParamUrl("q", "");
  const [paqueteUrl] = useParamUrl("paquete", "");
  const cambiarParams = useCambiarParams();
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null);

  const tabActivo: TabEstadoReserva = useMemo(() => {
    if (
      estadoUrl === "PAGADA" ||
      estadoUrl === "RESERVADA" ||
      estadoUrl === "COMPLETADA" ||
      estadoUrl === "CANCELADA"
    ) {
      return estadoUrl;
    }
    return TAB_TODAS;
  }, [estadoUrl]);

  const conteos = useMemo(() => {
    const c = {
      PAGADA: 0,
      RESERVADA: 0,
      COMPLETADA: 0,
      CANCELADA: 0,
    };
    for (const r of reservas) {
      if (r.estado === "PAGADA") c.PAGADA += 1;
      else if (r.estado === "RESERVADA") c.RESERVADA += 1;
      else if (r.estado === "COMPLETADA") c.COMPLETADA += 1;
      else if (r.estado === "CANCELADA") c.CANCELADA += 1;
    }
    return c;
  }, [reservas]);

  const filtradas = useMemo(() => {
    const termino = normalizarTextoBusqueda(queryUrl);
    return reservas.filter((r) => {
      if (tabActivo !== TAB_TODAS && r.estado !== tabActivo) return false;
      if (paqueteUrl && r.paquete_id !== paqueteUrl) return false;
      if (termino && !textoBuscableReserva(r).includes(termino)) return false;
      return true;
    });
  }, [reservas, tabActivo, paqueteUrl, queryUrl]);

  const { visibles, pagina, paginas, ir } = usePaginacion(filtradas);

  const opcionesTabs = useMemo(
    () => [
      { valor: TAB_TODAS, etiqueta: "Todas", conteo: reservas.length },
      { valor: "PAGADA", etiqueta: "Pagadas", conteo: conteos.PAGADA },
      { valor: "RESERVADA", etiqueta: "Por confirmar", conteo: conteos.RESERVADA },
      { valor: "COMPLETADA", etiqueta: "Completadas", conteo: conteos.COMPLETADA },
      { valor: "CANCELADA", etiqueta: "Canceladas", conteo: conteos.CANCELADA },
    ],
    [reservas.length, conteos]
  );

  const opcionesPaquete = useMemo(
    () => paquetes.map((p) => ({ valor: p.id, etiqueta: p.titulo })),
    [paquetes]
  );

  const reservaSeleccionada = useMemo(
    () => reservas.find((r) => r.id === seleccionadaId) ?? null,
    [reservas, seleccionadaId]
  );

  const mostrarPrincipalEnHeader = !errorCarga && reservas.length > 0;
  const hayFiltrosActivos =
    tabActivo !== TAB_TODAS || queryUrl.trim().length > 0 || paqueteUrl.trim().length > 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <PageHeader
        title="Reservas"
        description="Ventas y reservas de paquetes turísticos"
        principal={
          mostrarPrincipalEnHeader ? (
            <Link href={RUTA_VENDER_PAQUETE} className={buttonVariants({ size: "lg" })}>
              <Plus aria-hidden />
              Vender paquete
            </Link>
          ) : undefined
        }
      />

      {errorCarga ? (
        <Card>
          <ErrorState
            titulo="No pudimos cargar las reservas"
            descripcion={errorCarga}
            onReintentar={() => router.refresh()}
          />
        </Card>
      ) : reservas.length === 0 ? (
        <Card>
          <EmptyState
            icon={CalendarCheck}
            tono="sky"
            title="Aún no hay reservas"
            description="Cuando registres una venta en el panel o recibas una reserva web, aparecerá aquí."
            action={
              <Link href={RUTA_VENDER_PAQUETE} className={buttonVariants({ size: "lg" })}>
                <Plus aria-hidden />
                Vender paquete
              </Link>
            }
          />
        </Card>
      ) : (
        <section className="flex flex-col gap-4">
          <TabsUrl param="estado" defecto={TAB_TODAS} opciones={opcionesTabs} />

          <BarraFiltros
            busqueda={{
              etiqueta: "Buscar",
              placeholder: "Ej. PAQ-XXXX, titular o cédula",
            }}
            selects={
              opcionesPaquete.length > 0
                ? [
                    {
                      param: "paquete",
                      etiqueta: "Paquete",
                      todas: "Todos",
                      opciones: opcionesPaquete,
                    },
                  ]
                : undefined
            }
          />

          <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
            <ListaResponsive
              items={visibles}
              clave={(r) => r.id}
              etiqueta="Reservas de paquetes"
              vacio={
                <Card className="md:rounded-none md:shadow-none">
                  <EmptyState
                    icon={CalendarCheck}
                    tono="neutral"
                    title="No encontramos reservas con ese filtro"
                    description="Prueba con otro término de búsqueda o cambia los filtros."
                    action={
                      hayFiltrosActivos ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => cambiarParams({ estado: null, q: null, paquete: null })}
                        >
                          <X aria-hidden />
                          Limpiar filtros
                        </Button>
                      ) : undefined
                    }
                  />
                </Card>
              }
              tabla={(items) => (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>Titular</TableHead>
                      <TableHead>Paquete y salida</TableHead>
                      <TableHead className="text-right">Personas</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((r) => {
                      const estadoUi = estadoUiDeReserva(r);
                      const fechaTxt = r.salida ? formatFechaCalendario(r.salida.fecha_inicio) : "Sin fecha";

                      return (
                        <TableRow
                          key={r.id}
                          className="relative cursor-pointer"
                          onClick={() => setSeleccionadaId(r.id)}
                        >
                          <TableCell>
                            <button
                              type="button"
                              aria-label={`Ver detalle de reserva ${r.codigo_reserva}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSeleccionadaId(r.id);
                              }}
                              className="rounded-sm font-mono text-[15px] font-semibold text-foreground tabular-nums outline-none after:absolute after:inset-0 focus-visible:ring-[3px] focus-visible:ring-accent-strong/30"
                            >
                              {r.codigo_reserva}
                            </button>
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-[15px] font-medium text-foreground">
                                {r.titular_nombre}
                              </span>
                              <span className="text-[13px] text-muted-foreground tabular-nums">
                                {r.titular_cedula}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="truncate text-[15px] text-foreground">
                                {r.paquete?.titulo ?? "Paquete turístico"}
                              </span>
                              <span className="text-[13px] text-muted-foreground tabular-nums">
                                {fechaTxt}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-[15px] text-foreground tabular-nums">
                            {r.cantidad_personas}
                          </TableCell>
                          <TableCell className="text-right">
                            <Monto usd={r.total_usd} size="sm" align="right" />
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={estadoUi} dominio="reserva_paquete" />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              tarjeta={(r) => {
                const estadoUi = estadoUiDeReserva(r);
                const fechaTxt = r.salida ? formatFechaCalendario(r.salida.fecha_inicio) : "Sin fecha";
                const tituloPaquete = r.paquete?.titulo ?? "Paquete turístico";

                return (
                  <EntityCard
                    onClick={() => setSeleccionadaId(r.id)}
                    leading={<IconTile icon={CalendarCheck} tone="sky" size="md" />}
                    title={r.titular_nombre}
                    subtitle={`${tituloPaquete} · ${fechaTxt}`}
                    adorno={<Monto usd={r.total_usd} size="sm" align="right" />}
                    badge={<StatusBadge status={estadoUi} dominio="reserva_paquete" />}
                    meta={`${r.codigo_reserva} · ${textoPersonas(r.cantidad_personas)}`}
                  />
                );
              }}
            />
            <PaginacionTabla pagina={pagina} paginas={paginas} onCambio={ir} />
          </Card>
        </section>
      )}

      <ReservaDetalleSheet
        reserva={reservaSeleccionada}
        open={reservaSeleccionada !== null}
        onOpenChange={(abierta) => {
          if (!abierta) setSeleccionadaId(null);
        }}
        onActualizado={() => router.refresh()}
      />
    </div>
  );
}
