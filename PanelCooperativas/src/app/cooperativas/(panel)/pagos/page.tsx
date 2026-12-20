"use client";

// ─── Pagos por verificar ────────────────────────────────────────────────────
// Bandeja de los pagos digitales que los clientes registraron desde la app
// (boletos y encomiendas). Cada uno se compara con el banco en el diálogo
// único de verificación (aprobar o rechazar con motivo).

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowClockwise, CheckCircle, Info, Warning } from "@phosphor-icons/react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { IconTile } from "@/components/icon-tile";
import { ErrorState } from "@/components/error-state";
import { CeldaEnlace } from "@/components/celda-enlace";
import { EntityCard } from "@/components/entity-card";
import { ListaResponsive } from "@/components/lista-responsive";
import { Monto } from "@/components/monto";
import { TonoBadge } from "@/components/status-badge";
import { TabsUrl } from "@/components/barra-filtros";
import { TablaSkeleton } from "@/components/tabla-skeleton";
import { PaginacionTabla, usePaginacion } from "@/components/paginacion-tabla";
import { VerificarPagoDialog } from "@/components/pagos/verificar-pago-dialog";
import { CerrarAvisosPagos } from "@/components/push/cerrar-avisos-pagos";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useParamUrl } from "@/hooks/use-param-url";
import { useUser } from "@/hooks/use-user";
import { MODULOS_POR_DEFECTO, tieneModulo, type ModuloAliado } from "@/lib/aliados";
import { type TasaRef } from "@/lib/dinero";
import { formatFechaHoraCortaVE, formatHaceTiempo, hoyVE } from "@/lib/fechas";
import { humanizeError } from "@/lib/errores";
import { formatCedula } from "@/lib/ve";
import { ICONO_SECCION } from "@/lib/navigation";
import { conceptoDePago, type PagoPorVerificar, type TipoRecursoPago } from "@/lib/types/pagos";
import { formatEnMoneda, nombreMetodo, ROL_PAGADOR } from "@/components/pagos/formato-pago";
import { cn } from "@/lib/utils";
import { listarPagosPorVerificar } from "./actions";

type Pestana = "todos" | TipoRecursoPago;

const PESTANAS_POR_MODULO: { modulo: ModuloAliado; id: TipoRecursoPago; titulo: string }[] = [
  { modulo: "boletos_bus", id: "boleto", titulo: "Boletos" },
  { modulo: "encomiendas", id: "encomienda", titulo: "Encomiendas" },
  { modulo: "paquetes_turisticos", id: "paquete", titulo: "Paquetes" },
];

const ETIQUETA_VACIO_PESTANA: Record<TipoRecursoPago, string> = {
  boleto: "boletos",
  encomienda: "encomiendas",
  paquete: "paquetes",
};

const COLUMNAS = 7;

const REFRESCO_MS = 60 * 1000;

function leerPestana(valor: string | null, permitidas: readonly Pestana[]): Pestana {
  if (valor && permitidas.includes(valor as Pestana)) return valor as Pestana;
  return "todos";
}

function iconoDeRecurso(tipo: TipoRecursoPago) {
  if (tipo === "encomienda") return { icon: ICONO_SECCION.taquillaEncomiendas, tone: "coral" as const };
  if (tipo === "paquete") return { icon: ICONO_SECCION.paquetes, tone: "sky" as const };
  return { icon: ICONO_SECCION.taquillaBoletos, tone: "sky" as const };
}

function textoRecursoVencido(tipo: TipoRecursoPago): string {
  if (tipo === "encomienda") return "Envío cerrado";
  if (tipo === "paquete") return "Reserva vencida";
  return "Boletos vencidos";
}

function Diferencia({ pago }: { pago: PagoPorVerificar }) {
  if (pago.esperado == null || pago.declarado == null) {
    return (
      <span className="text-[13px] text-muted-foreground">
        {pago.declarado == null ? "Sin monto declarado" : "Sin monto en Bs"}
      </span>
    );
  }
  const dif = pago.diferencia ?? pago.declarado - pago.esperado;
  if (Math.abs(dif) < 0.01) {
    return (
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-success-text">
        <CheckCircle weight="fill" className="size-4 shrink-0" aria-hidden />
        Coincide
      </span>
    );
  }
  const falta = dif < 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-[13px] font-medium whitespace-nowrap tabular-nums",
        falta ? "text-warning-text" : "text-info-text"
      )}
    >
      {falta ? (
        <Warning weight="fill" className="size-4 shrink-0" aria-hidden />
      ) : (
        <Info weight="fill" className="size-4 shrink-0" aria-hidden />
      )}
      {falta ? "Faltan" : "Sobran"} {formatEnMoneda(Math.abs(dif), pago.moneda)}
    </span>
  );
}

function tasaDe(p: PagoPorVerificar): TasaRef | null {
  return p.tasa_bcv && p.tasa_bcv_fecha ? { tasa: Number(p.tasa_bcv), fecha: p.tasa_bcv_fecha } : null;
}

function viajeYaSalio(p: PagoPorVerificar, ahora: number) {
  if (!p.viaje_salida || ahora <= 0) return false;
  if (p.tipo_recurso === "boleto") {
    return new Date(p.viaje_salida).getTime() < ahora;
  }
  if (p.tipo_recurso === "paquete") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(p.viaje_salida)) {
      return p.viaje_salida < hoyVE();
    }
    return new Date(p.viaje_salida).getTime() < ahora;
  }
  return false;
}

function BandejaPagos() {
  const { user } = useUser();
  const pestanas = useMemo<{ id: Pestana; titulo: string }[]>(() => {
    const modulos = user.cooperativa_modulos ?? MODULOS_POR_DEFECTO[user.cooperativa_tipo ?? "COOPERATIVA"];
    const activas = PESTANAS_POR_MODULO.filter((p) => tieneModulo(modulos, p.modulo)).map(({ id, titulo }) => ({
      id,
      titulo,
    }));
    if (activas.length <= 1) return activas;
    return [{ id: "todos", titulo: "Todos" }, ...activas];
  }, [user.cooperativa_modulos, user.cooperativa_tipo]);
  const mostrarPestanas = pestanas.length > 1;

  const [tipo] = useParamUrl("tipo", "todos");
  const pestana = mostrarPestanas ? leerPestana(tipo, pestanas.map((p) => p.id)) : "todos";
  // El pago abierto vive en la URL (?id=): se comparte y "Atrás" lo cierra.
  const [pagoAbierto, setPagoAbierto] = useParamUrl("id");

  const [pagos, setPagos] = useState<PagoPorVerificar[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // Momento de la última carga: "hace X min" y "el viaje ya salió" sin leer el reloj al renderizar.
  const [ahora, setAhora] = useState(0);
  const peticionRef = useRef(0);

  const cargar = useCallback(async (silencioso = false) => {
    const n = ++peticionRef.current;
    if (!silencioso) setCargando(true);
    try {
      const res = await listarPagosPorVerificar();
      if (n !== peticionRef.current) return;
      if (res.success) {
        setPagos(res.data);
        setErrorCarga(null);
      } else if (!silencioso) {
        setErrorCarga(res.error);
      }
      setAhora(Date.now());
    } catch (err) {
      if (n !== peticionRef.current) return;
      // En la recarga silenciosa se conserva la lista que ya se ve.
      if (!silencioso) setErrorCarga(humanizeError(err, "cargar los pagos por verificar"));
    } finally {
      if (n === peticionRef.current) setCargando(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void cargar();
    // Los clientes registran pagos a cualquier hora: se actualiza sola cada minuto.
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void cargar(true);
    }, REFRESCO_MS);
    return () => window.clearInterval(id);
  }, [cargar]);

  const cuenta = (p: Pestana) => (p === "todos" ? pagos.length : pagos.filter((x) => x.tipo_recurso === p).length);
  const filtrados = pestana === "todos" ? pagos : pagos.filter((p) => p.tipo_recurso === pestana);
  const { visibles, pagina, paginas, ir } = usePaginacion(filtrados);
  const primeraCarga = cargando && pagos.length === 0 && !errorCarga;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <PageHeader
        title="Pagos por verificar"
        secundarias={[{ etiqueta: "Actualizar", icono: ArrowClockwise, onClick: () => void cargar(), cargando }]}
      />

      {mostrarPestanas && (
        <TabsUrl
          param="tipo"
          defecto="todos"
          opciones={pestanas.map((p) => ({ valor: p.id, etiqueta: p.titulo, conteo: cargando ? undefined : cuenta(p.id) }))}
        />
      )}

      {primeraCarga ? (
        <TablaSkeleton columnas={COLUMNAS} />
      ) : errorCarga && pagos.length === 0 ? (
        <Card className="p-0">
          <ErrorState titulo="No pudimos cargar los pagos" descripcion={errorCarga} onReintentar={() => cargar()} />
        </Card>
      ) : filtrados.length === 0 ? (
        <Card className="p-0">
          <EmptyState
            icon={ICONO_SECCION.pagos}
            title="Todo al día"
            tono="mint"
            description={
              pestana === "todos"
                ? "Aquí llegan los pagos digitales que registran tus clientes."
                : `No hay pagos de ${ETIQUETA_VACIO_PESTANA[pestana]} por verificar.`
            }
            action={
              <Link href="/cooperativas/dashboard" className={buttonVariants({ variant: "outline", size: "lg" })}>
                Ir al resumen
              </Link>
            }
          />
        </Card>
      ) : (
        <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
          <ListaResponsive
            items={visibles}
            clave={(p) => p.pago_id}
            etiqueta="Pagos por verificar"
            tabla={(items) => (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente</TableHead>
                    <TableHead className="hidden 2xl:table-cell">Registrado</TableHead>
                    <TableHead>Concepto</TableHead>
                    <TableHead className="hidden xl:table-cell">Método</TableHead>
                    <TableHead className="hidden md:table-cell">Referencia</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Acciones</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((p) => {
                    const tasa = tasaDe(p);
                    const viajeSalio = viajeYaSalio(p, ahora);
                    const cliente = p.cliente_nombre || "Sin nombre";
                    return (
                      <TableRow key={p.pago_id} className="relative">
                        <CeldaEnlace onAbrir={() => setPagoAbierto(p.pago_id)} etiqueta={`Verificar el pago de ${cliente}`}>
                          <span className="block">{cliente}</span>
                          <span className="block text-[13px] font-normal text-muted-foreground">
                            {[p.cliente_cedula ? formatCedula(p.cliente_cedula) : null, ROL_PAGADOR[p.pagador_rol] ?? null]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </CeldaEnlace>
                        <TableCell className="hidden whitespace-nowrap 2xl:table-cell">
                          <span className="block">{ahora > 0 ? formatHaceTiempo(p.creado_at, new Date(ahora)) : ""}</span>
                          <span className="block text-[13px] text-muted-foreground tabular-nums">
                            {formatFechaHoraCortaVE(p.creado_at)}
                          </span>
                        </TableCell>
                        <TableCell className="min-w-56 max-w-[18rem]">
                          <div className="flex items-center gap-3">
                            <IconTile {...iconoDeRecurso(p.tipo_recurso)} size="sm" />
                            <span className="block min-w-0 whitespace-normal">{conceptoDePago(p)}</span>
                          </div>
                          {(viajeSalio || p.recurso_vencido) && (
                            <span className="mt-2 flex flex-wrap gap-1">
                              {viajeSalio && (
                                <TonoBadge tono="pendiente">
                                  {p.tipo_recurso === "paquete" ? "La salida ya pasó" : "El viaje ya salió"}
                                </TonoBadge>
                              )}
                              {p.recurso_vencido && (
                                <TonoBadge tono="peligro">{textoRecursoVencido(p.tipo_recurso)}</TonoBadge>
                              )}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          <span className="block">{nombreMetodo(p.metodo_tipo)}</span>
                          {p.metodo_tipo !== "ZELLE" && p.banco_emisor && (
                            <span className="block text-[13px] text-muted-foreground">Desde {p.banco_emisor}</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <span className="font-mono text-[13px] text-foreground">{p.numero_referencia || "—"}</span>
                          {p.referencia_repetida && (
                            <span className="mt-1 flex items-center gap-1 text-[13px] font-medium text-warning-text">
                              <Warning weight="fill" className="size-3.5 shrink-0" aria-hidden />
                              Repetida
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Monto usd={p.monto_usd} bs={p.monto_bs} tasa={tasa} moneda={p.moneda} size="sm" align="right" />
                          {/* Lo declarado frente a lo esperado, bajo el monto (sin columna propia: la tabla cabe a 1024). */}
                          <span className="mt-1 hidden justify-end lg:flex">
                            <Diferencia pago={p} />
                          </span>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="relative z-10"
                            onClick={() => setPagoAbierto(p.pago_id)}
                            aria-label={`Verificar el pago de ${cliente}`}
                          >
                            Verificar pago
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            tarjeta={(p) => {
              const tasa = tasaDe(p);
              const cliente = p.cliente_nombre || "Sin nombre";
              const salio = viajeYaSalio(p, ahora);
              return (
                <EntityCard
                  onClick={() => setPagoAbierto(p.pago_id)}
                  etiqueta={`Verificar el pago de ${cliente}`}
                  leading={<IconTile {...iconoDeRecurso(p.tipo_recurso)} />}
                  title={cliente}
                  subtitle={conceptoDePago(p)}
                  lineasSubtitulo={2}
                  adorno={<Monto usd={p.monto_usd} bs={p.monto_bs} tasa={tasa} moneda={p.moneda} size="sm" align="right" />}
                  badge={
                    <span className="flex min-w-0 flex-col items-start gap-1">
                      <Diferencia pago={p} />
                      {p.referencia_repetida && (
                        <span className="flex items-center gap-1 text-[13px] font-medium text-warning-text">
                          <Warning weight="fill" className="size-3.5 shrink-0" aria-hidden />
                          Referencia repetida
                        </span>
                      )}
                      {salio && (
                        <span className="text-[13px] font-medium text-warning-text">
                          {p.tipo_recurso === "paquete" ? "La salida ya pasó" : "El viaje ya salió"}
                        </span>
                      )}
                      {p.recurso_vencido && (
                        <span className="text-[13px] font-medium text-destructive-text">
                          {textoRecursoVencido(p.tipo_recurso)}
                        </span>
                      )}
                    </span>
                  }
                  meta={ahora > 0 ? formatHaceTiempo(p.creado_at, new Date(ahora)) : undefined}
                />
              );
            }}
          />
          <PaginacionTabla pagina={pagina} paginas={paginas} onCambio={ir} />
        </Card>
      )}

      {pagoAbierto && (
        <VerificarPagoDialog
          pagoId={pagoAbierto}
          open
          onOpenChange={(abierto) => !abierto && setPagoAbierto(null)}
          onResuelto={() => {
            // Se quita de la lista al instante; la recarga confirma el estado real.
            setPagos((prev) => prev.filter((x) => x.pago_id !== pagoAbierto));
            void cargar(true);
          }}
        />
      )}
    </div>
  );
}

export default function PagosPorVerificarPage() {
  // useSearchParams necesita un límite de Suspense (Next.js 16).
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
          <PageHeader title="Pagos por verificar" />
          <TablaSkeleton columnas={COLUMNAS} />
        </div>
      }
    >
      {/* Cierra las notificaciones push de pagos de este equipo al ver la bandeja. */}
      <CerrarAvisosPagos />
      <BandejaPagos />
    </Suspense>
  );
}
