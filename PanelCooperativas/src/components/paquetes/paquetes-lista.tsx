"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, SuitcaseRolling, X } from "@phosphor-icons/react";
import { BarraFiltros, TabsUrl } from "@/components/barra-filtros";
import { CeldaEnlace } from "@/components/celda-enlace";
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
import {
  textoDuracionPaquete,
  urlFotoPaquete,
  type EstadoPaquete,
  type Paquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import {
  RUTA_NUEVO_PAQUETE,
  formatDestinoPaquete,
  normalizarTextoBusqueda,
  resumirSalidasFuturas,
  rutaEditarPaquete,
  textoBuscablePaquete,
  type ResumenSalidasPaquete,
} from "./helpers";

const TAB_TODOS = "todos";

type TabEstado = typeof TAB_TODOS | EstadoPaquete;

function MiniaturaPaquete({
  src,
  alt,
  className,
}: {
  src: string | null;
  alt: string;
  className?: string;
}) {
  const [fallo, setFallo] = useState(false);

  if (!src || fallo) {
    return <IconTile icon={SuitcaseRolling} tone="sky" size="md" className={className} />;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- fallback visual si la foto no carga
    <img
      src={src}
      alt={alt}
      onError={() => setFallo(true)}
      className={cn("size-11 shrink-0 rounded-2xl bg-surface object-cover", className)}
    />
  );
}

function textoResumenSalidas(resumen: ResumenSalidasPaquete): string {
  if (resumen.totalActivas === 0) return "Sin salidas";
  const labelSalidas = `${resumen.totalActivas} ${resumen.totalActivas === 1 ? "salida" : "salidas"}`;
  const labelCupos = `${resumen.cuposDisponibles} ${resumen.cuposDisponibles === 1 ? "cupo" : "cupos"}`;
  return `${labelSalidas} · ${labelCupos}`;
}

export function PaquetesLista({
  paquetes,
  salidasFuturas,
  esAdmin,
  errorCarga,
}: {
  paquetes: Paquete[];
  salidasFuturas: PaqueteSalida[];
  esAdmin: boolean;
  errorCarga: string | null;
}) {
  const router = useRouter();
  const [estadoUrl] = useParamUrl("estado", TAB_TODOS);
  const [queryUrl] = useParamUrl("q", "");
  const cambiarParams = useCambiarParams();

  const tabActivo: TabEstado = useMemo(() => {
    if (
      estadoUrl === "PUBLICADO" ||
      estadoUrl === "BORRADOR" ||
      estadoUrl === "PAUSADO" ||
      estadoUrl === "ARCHIVADO"
    ) {
      return estadoUrl;
    }
    return TAB_TODOS;
  }, [estadoUrl]);

  const resumenPorPaquete = useMemo(() => {
    const mapaSalidas = new Map<string, PaqueteSalida[]>();
    for (const s of salidasFuturas) {
      const lista = mapaSalidas.get(s.paquete_id) ?? [];
      lista.push(s);
      mapaSalidas.set(s.paquete_id, lista);
    }

    const resultado = new Map<string, ResumenSalidasPaquete>();
    for (const p of paquetes) {
      resultado.set(p.id, resumirSalidasFuturas(mapaSalidas.get(p.id) ?? []));
    }
    return resultado;
  }, [paquetes, salidasFuturas]);

  const conteos = useMemo(() => {
    const c: Record<EstadoPaquete, number> = {
      BORRADOR: 0,
      PUBLICADO: 0,
      PAUSADO: 0,
      ARCHIVADO: 0,
    };
    for (const p of paquetes) {
      c[p.estado] += 1;
    }
    return c;
  }, [paquetes]);

  const filtrados = useMemo(() => {
    const termino = normalizarTextoBusqueda(queryUrl);
    return paquetes.filter((p) => {
      if (tabActivo !== TAB_TODOS && p.estado !== tabActivo) return false;
      if (termino && !textoBuscablePaquete(p).includes(termino)) return false;
      return true;
    });
  }, [paquetes, tabActivo, queryUrl]);

  const { visibles, pagina, paginas, ir } = usePaginacion(filtrados);

  const opcionesTabs = useMemo(
    () => [
      { valor: TAB_TODOS, etiqueta: "Todos", conteo: paquetes.length },
      { valor: "PUBLICADO", etiqueta: "Publicados", conteo: conteos.PUBLICADO },
      { valor: "BORRADOR", etiqueta: "Borradores", conteo: conteos.BORRADOR },
      { valor: "PAUSADO", etiqueta: "Pausados", conteo: conteos.PAUSADO },
      { valor: "ARCHIVADO", etiqueta: "Archivados", conteo: conteos.ARCHIVADO },
    ],
    [paquetes.length, conteos]
  );

  const mostrarPrincipalEnHeader = esAdmin && !errorCarga && paquetes.length > 0;
  const hayFiltrosActivos = tabActivo !== TAB_TODOS || queryUrl.trim().length > 0;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <PageHeader
        title="Paquetes"
        description="Catálogo de paquetes turísticos, fotos, itinerario y fechas de salida"
        principal={
          mostrarPrincipalEnHeader ? (
            <Link href={RUTA_NUEVO_PAQUETE} className={buttonVariants({ size: "lg" })}>
              <Plus aria-hidden />
              Nuevo paquete
            </Link>
          ) : undefined
        }
      />

      {errorCarga ? (
        <Card>
          <ErrorState
            titulo="No pudimos cargar tus paquetes"
            descripcion={errorCarga}
            onReintentar={() => router.refresh()}
          />
        </Card>
      ) : paquetes.length === 0 ? (
        <Card>
          <EmptyState
            icon={SuitcaseRolling}
            tono="sky"
            title="Aún no tienes paquetes"
            description="Crea tu primer paquete turístico con fotos, itinerario y fechas de salida para empezar a vender."
            action={
              esAdmin ? (
                <Link href={RUTA_NUEVO_PAQUETE} className={buttonVariants({ size: "lg" })}>
                  <Plus aria-hidden />
                  Crear primer paquete
                </Link>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <section className="flex flex-col gap-4">
          <TabsUrl param="estado" defecto={TAB_TODOS} opciones={opcionesTabs} />

          <BarraFiltros
            busqueda={{
              etiqueta: "Buscar",
              placeholder: "Ej. título o destino",
            }}
          />

          <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
            <ListaResponsive
              items={visibles}
              clave={(p) => p.id}
              etiqueta="Paquetes turísticos"
              vacio={
                <Card className="md:rounded-none md:shadow-none">
                  <EmptyState
                    icon={SuitcaseRolling}
                    tono="neutral"
                    title="No encontramos paquetes con ese filtro"
                    description="Prueba con otro término de búsqueda o cambia la pestaña de estado."
                    action={
                      hayFiltrosActivos ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="lg"
                          onClick={() => cambiarParams({ estado: null, q: null })}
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
                      <TableHead>Paquete</TableHead>
                      <TableHead>Destino</TableHead>
                      <TableHead className="text-right">Precio</TableHead>
                      <TableHead>Próximas salidas</TableHead>
                      <TableHead>Estado</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((p) => {
                      const resumen = resumenPorPaquete.get(p.id) ?? {
                        totalActivas: 0,
                        cuposDisponibles: 0,
                        cuposTotales: 0,
                        proximaFecha: null,
                      };
                      const fotoUrl = urlFotoPaquete(p.fotos[0]);
                      const destino = formatDestinoPaquete(p.ciudad_destino, p.estado_destino);
                      const duracion = textoDuracionPaquete(p);

                      return (
                        <TableRow key={p.id} className="relative">
                          <CeldaEnlace
                            href={rutaEditarPaquete(p.id)}
                            etiqueta={`Ver paquete ${p.titulo}`}
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <MiniaturaPaquete src={fotoUrl} alt={p.titulo} />
                              <span className="flex min-w-0 flex-col gap-0.5">
                                <span className="truncate text-[15px] font-semibold text-foreground">
                                  {p.titulo}
                                </span>
                                <span className="text-[13px] font-normal text-muted-foreground">
                                  {duracion}
                                </span>
                              </span>
                            </span>
                          </CeldaEnlace>
                          <TableCell className="text-[15px] text-foreground">{destino}</TableCell>
                          <TableCell className="text-right">
                            <Monto usd={p.precio_usd} size="sm" align="right" />
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[15px] font-medium text-foreground tabular-nums">
                                {textoResumenSalidas(resumen)}
                              </span>
                              {resumen.proximaFecha && (
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  Próxima: {formatFechaCalendario(resumen.proximaFecha)}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={p.estado} dominio="paquete" />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              tarjeta={(p) => {
                const resumen = resumenPorPaquete.get(p.id) ?? {
                  totalActivas: 0,
                  cuposDisponibles: 0,
                  cuposTotales: 0,
                  proximaFecha: null,
                };
                const fotoUrl = urlFotoPaquete(p.fotos[0]);
                const destino = formatDestinoPaquete(p.ciudad_destino, p.estado_destino);
                const duracion = textoDuracionPaquete(p);

                return (
                  <EntityCard
                    href={rutaEditarPaquete(p.id)}
                    leading={<MiniaturaPaquete src={fotoUrl} alt={p.titulo} />}
                    title={p.titulo}
                    subtitle={`${destino} · ${duracion}`}
                    adorno={<Monto usd={p.precio_usd} size="sm" align="right" />}
                    badge={<StatusBadge status={p.estado} dominio="paquete" />}
                    meta={textoResumenSalidas(resumen)}
                  />
                );
              }}
            />
            <PaginacionTabla pagina={pagina} paginas={paginas} onCambio={ir} />
          </Card>
        </section>
      )}
    </div>
  );
}
