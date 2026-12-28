"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BellRinging,
  Buildings,
  Clock,
  EnvelopeSimple,
  Flask,
  Info,
  Lifebuoy,
  LinkBreak,
  MagnifyingGlass,
  MapPinLine,
  Star,
  UserMinus,
  WhatsappLogo,
} from "@phosphor-icons/react";
import { PageHeader } from "@/components/page-header";
import { KpiCard } from "@/components/kpi-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TonoBadge } from "@/components/status-badge";
import { FilaVacia } from "@/components/fila-vacia";
import { ETIQUETA_TIPO_ALIADO_CORTO, normalizarTipoAliado } from "@/lib/aliados";
import { avisarError, avisarExito } from "@/lib/avisos";
import { formatCiudad } from "@/lib/ciudades";
import { formatNumeroVE } from "@/lib/dinero";
import type { Tono } from "@/lib/estados";
import { formatFechaCalendario, formatFechaHoraCortaVE } from "@/lib/fechas";
import { cn } from "@/lib/utils";
import { telefonoWhatsApp } from "@/lib/ve";
import {
  ESTADOS_DEMANDA,
  VERTICALES_DEMANDA,
  type CategoriaSoporteWeb,
  type DatosAdminDemanda,
  type EstadoBajaWeb,
  type EstadoDemanda,
  type EstadoSoporteWeb,
  type NivelSlaOperador,
  type SolicitudBajaWebRow,
  type SolicitudDemandaRow,
  type SolicitudSoporteWebRow,
  type VerticalDemanda,
} from "@/lib/types/admin-demanda";
import {
  actualizarEstadoBajaWeb,
  actualizarEstadoDemanda,
  actualizarEstadoSoporteWeb,
} from "./actions";

const ETIQUETA_VERTICAL: Record<VerticalDemanda, string> = {
  pasaje: "Pasaje",
  encomienda: "Encomienda",
  posada: "Posada",
  traslado: "Traslado",
  paquete: "Paquete",
};

const ETIQUETA_ESTADO_DEMANDA: Record<EstadoDemanda, string> = {
  PENDIENTE: "Pendiente",
  NOTIFICADA: "Notificada",
  ATENDIDA: "Atendida",
  DESCARTADA: "Descartada",
};

const TONO_ESTADO_DEMANDA: Record<EstadoDemanda, Tono> = {
  PENDIENTE: "pendiente",
  NOTIFICADA: "info",
  ATENDIDA: "exito",
  DESCARTADA: "terminado",
};

const ETIQUETA_SLA: Record<NivelSlaOperador, string> = {
  OPTIMO: "Óptimo",
  ATENCION: "Atención",
  CRITICO: "Crítico",
  SIN_DATOS: "Sin datos",
};

const TONO_SLA: Record<NivelSlaOperador, Tono> = {
  OPTIMO: "exito",
  ATENCION: "pendiente",
  CRITICO: "peligro",
  SIN_DATOS: "neutro",
};

const ETIQUETA_CATEGORIA_SOPORTE: Record<CategoriaSoporteWeb, string> = {
  PAGO: "Pago",
  BOLETO: "Boleto",
  ENCOMIENDA: "Encomienda",
  PAQUETE: "Paquete",
  CUENTA: "Cuenta",
  OTRO: "Otro",
};

const ETIQUETA_ESTADO_SOPORTE: Record<EstadoSoporteWeb, string> = {
  ABIERTA: "Abierta",
  EN_REVISION: "En revisión",
  RESUELTA: "Resuelta",
};

const TONO_ESTADO_SOPORTE: Record<EstadoSoporteWeb, Tono> = {
  ABIERTA: "pendiente",
  EN_REVISION: "info",
  RESUELTA: "exito",
};

const ETIQUETA_ESTADO_BAJA: Record<EstadoBajaWeb, string> = {
  RECIBIDA: "Recibida",
  EN_REVISION: "En revisión",
  COMPLETADA: "Completada",
  RECHAZADA: "Rechazada",
};

const TONO_ESTADO_BAJA: Record<EstadoBajaWeb, Tono> = {
  RECIBIDA: "pendiente",
  EN_REVISION: "info",
  COMPLETADA: "exito",
  RECHAZADA: "terminado",
};

const DOS_DIAS_MS = 48 * 60 * 60 * 1000;

function etiquetaVertical(vertical: string): string {
  return (ETIQUETA_VERTICAL as Record<string, string>)[vertical] ?? vertical;
}

function formatRutaDemanda(origen: string | null, destino: string | null): string {
  const o = origen ? formatCiudad(origen) : "";
  const d = destino ? formatCiudad(destino) : "";
  if (o && d) return `${o} → ${d}`;
  if (d) return `Hacia ${d}`;
  if (o) return `Desde ${o}`;
  return "Sin ruta especificada";
}

function calcularMediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const mitad = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return ordenados[mitad];
  return Number(((ordenados[mitad - 1] + ordenados[mitad]) / 2).toFixed(1));
}

function evaluarUrgenciaSlaBaja(
  estado: EstadoBajaWeb,
  fechaLimiteIso: string,
  ahoraMs: number
): "vencida" | "proxima" | null {
  if (estado === "COMPLETADA" || estado === "RECHAZADA") return null;
  const limiteMs = Date.parse(fechaLimiteIso);
  if (Number.isNaN(limiteMs)) return null;
  const diff = limiteMs - ahoraMs;
  if (diff < 0) return "vencida";
  if (diff <= DOS_DIAS_MS) return "proxima";
  return null;
}

function enlaceContactoLibre(contacto: string): { href: string; tipo: "whatsapp" | "email" } | null {
  const limpio = contacto.trim();
  if (!limpio) return null;
  if (limpio.includes("@")) return { href: `mailto:${limpio}`, tipo: "email" };
  const wa = telefonoWhatsApp(limpio);
  if (wa) return { href: `https://wa.me/${wa}`, tipo: "whatsapp" };
  return null;
}

function FiltroPill({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-accent-strong/30",
        activo
          ? "bg-foreground text-background"
          : "bg-surface text-muted-foreground hover:bg-surface-dark hover:text-foreground"
      )}
    >
      {children}
    </button>
  );
}

export function DemandaClient({ datos }: { datos: DatosAdminDemanda }) {
  const router = useRouter();
  const [demandaList, setDemandaList] = useState<SolicitudDemandaRow[]>(datos.solicitudesDemanda);
  const [soporteList, setSoporteList] = useState<SolicitudSoporteWebRow[]>(datos.solicitudesSoporte);
  const [bajaList, setBajaList] = useState<SolicitudBajaWebRow[]>(datos.solicitudesBaja);

  const [filtroVertical, setFiltroVertical] = useState<VerticalDemanda | "TODAS">("TODAS");
  const [filtroEstadoDemanda, setFiltroEstadoDemanda] = useState<EstadoDemanda | "TODOS">("TODOS");
  const [procesandoId, setProcesandoId] = useState<string | null>(null);

  const ahoraMs = useMemo(() => Date.parse(datos.ahoraIso), [datos.ahoraIso]);

  // Delta respecto a la carga inicial para mantener el KPI sincronizado tras acciones 1-clic.
  const pendientesInicialesEnLista = useMemo(
    () => datos.solicitudesDemanda.filter((s) => s.estado === "PENDIENTE").length,
    [datos.solicitudesDemanda]
  );
  const pendientesActualesEnLista = useMemo(
    () => demandaList.filter((s) => s.estado === "PENDIENTE").length,
    [demandaList]
  );
  const waitlistPendientes = Math.max(
    0,
    datos.metricas.totales.waitlist_pendientes + (pendientesActualesEnLista - pendientesInicialesEnLista)
  );

  const medianasOperadores = useMemo(
    () =>
      datos.slaOperadores
        .map((op) => op.minutos_mediana_verificacion)
        .filter((v): v is number => v !== null),
    [datos.slaOperadores]
  );
  const medianaSlaGlobal = useMemo(() => calcularMediana(medianasOperadores), [medianasOperadores]);

  const demandaFiltrada = useMemo(
    () =>
      demandaList.filter((item) => {
        if (filtroVertical !== "TODAS" && item.vertical !== filtroVertical) return false;
        if (filtroEstadoDemanda !== "TODOS" && item.estado !== filtroEstadoDemanda) return false;
        return true;
      }),
    [demandaList, filtroVertical, filtroEstadoDemanda]
  );

  const soporteAbiertoActual = useMemo(
    () => soporteList.filter((s) => s.estado === "ABIERTA" || s.estado === "EN_REVISION").length,
    [soporteList]
  );
  const bajasPendientesActual = useMemo(
    () => bajaList.filter((b) => b.estado === "RECIBIDA" || b.estado === "EN_REVISION").length,
    [bajaList]
  );
  const colaSoporteYBajas = soporteAbiertoActual + bajasPendientesActual;

  async function cambiarEstadoDemanda(id: string, nuevoEstado: EstadoDemanda) {
    setProcesandoId(`demanda:${id}`);
    const res = await actualizarEstadoDemanda(id, nuevoEstado);
    setProcesandoId(null);

    if (!res.success) {
      avisarError(res.error ?? "No pudimos actualizar la solicitud.");
      return;
    }

    setDemandaList((prev) => prev.map((row) => (row.id === id ? { ...row, estado: nuevoEstado } : row)));
    avisarExito(`Solicitud marcada como ${ETIQUETA_ESTADO_DEMANDA[nuevoEstado].toLowerCase()}.`);
    router.refresh();
  }

  async function cambiarEstadoSoporte(id: string, nuevoEstado: EstadoSoporteWeb) {
    setProcesandoId(`soporte:${id}`);
    const res = await actualizarEstadoSoporteWeb(id, nuevoEstado);
    setProcesandoId(null);

    if (!res.success) {
      avisarError(res.error ?? "No pudimos actualizar el ticket de soporte.");
      return;
    }

    setSoporteList((prev) => prev.map((row) => (row.id === id ? { ...row, estado: nuevoEstado } : row)));
    avisarExito(`Ticket marcado como ${ETIQUETA_ESTADO_SOPORTE[nuevoEstado].toLowerCase()}.`);
    router.refresh();
  }

  async function cambiarEstadoBaja(id: string, nuevoEstado: EstadoBajaWeb) {
    setProcesandoId(`baja:${id}`);
    const res = await actualizarEstadoBajaWeb(id, nuevoEstado);
    setProcesandoId(null);

    if (!res.success) {
      avisarError(res.error ?? "No pudimos actualizar la solicitud de baja.");
      return;
    }

    setBajaList((prev) => prev.map((row) => (row.id === id ? { ...row, estado: nuevoEstado } : row)));
    avisarExito(`Solicitud de baja marcada como ${ETIQUETA_ESTADO_BAJA[nuevoEstado].toLowerCase()}.`);
    router.refresh();
  }

  const tonoMedianaSla =
    medianaSlaGlobal === null
      ? "neutral"
      : medianaSlaGlobal <= 15
        ? "mint"
        : medianaSlaGlobal <= 45
          ? "warning"
          : "danger";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Demanda y SLA"
        description="Cobertura insatisfecha, tiempos de verificación por operador, monitoreo 404 y experimentos."
      />

      {datos.migracionPendiente && (
        <Card size="sm" className="bg-info-light shadow-none">
          <CardContent className="flex items-start gap-3 text-sm text-info-deep">
            <Info className="mt-0.5 size-5 shrink-0" weight="fill" aria-hidden />
            <p>
              Algunas métricas o colas aún no están disponibles en esta base de datos. Cuando se aplique la migración de
              demanda y SLA, los datos aparecerán automáticamente aquí.
            </p>
          </CardContent>
        </Card>
      )}

      {/* 4 KPIs principales */}
      <section aria-label="Resumen de demanda y SLA" className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <KpiCard
          title="Waitlist pendiente"
          value={formatNumeroVE(waitlistPendientes, 0)}
          icon={BellRinging}
          variant={waitlistPendientes > 0 ? "warning" : "default"}
          description={`${formatNumeroVE(datos.metricas.totales.waitlist_periodo, 0)} en los últimos ${datos.dias} d`}
        />
        <KpiCard
          title={`Búsquedas sin cobertura (${datos.dias}d)`}
          value={formatNumeroVE(datos.metricas.totales.busquedas_vacias, 0)}
          icon={MagnifyingGlass}
          tono="sky"
          description={`${formatNumeroVE(datos.metricas.rutas_sin_cobertura.length, 0)} rutas o destinos con demanda`}
        />
        <KpiCard
          title="Mediana SLA pagos"
          value={medianaSlaGlobal !== null ? `${formatNumeroVE(medianaSlaGlobal, 1)} min` : "—"}
          icon={Clock}
          tono={tonoMedianaSla}
          variant={medianaSlaGlobal !== null && medianaSlaGlobal > 45 ? "warning" : "default"}
          description={
            medianasOperadores.length > 0
              ? `${formatNumeroVE(medianasOperadores.length, 0)} operadores con pagos digitales`
              : "Sin verificaciones digitales en el período"
          }
        />
        <KpiCard
          title={`Errores 404 (${datos.dias}d)`}
          value={formatNumeroVE(datos.metricas.totales.errores_404, 0)}
          icon={LinkBreak}
          variant={datos.metricas.totales.errores_404 > 0 ? "warning" : "default"}
          description={`${formatNumeroVE(datos.metricas.top_404.length, 0)} rutas distintas`}
        />
      </section>

      {/* 4 Pestañas operativas */}
      <Tabs defaultValue="cobertura" className="gap-6">
        <TabsList aria-label="Secciones de demanda y SLA">
          <TabsTrigger value="cobertura">
            Cobertura y Waitlist
            {waitlistPendientes > 0 && (
              <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-warning-light px-1.5 py-0.5 text-[11px] font-semibold text-warning-deep tabular-nums">
                {formatNumeroVE(waitlistPendientes, 0)}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="sla">SLA y Operadores</TabsTrigger>
          <TabsTrigger value="monitoreo">404 y Experimentos</TabsTrigger>
          <TabsTrigger value="soporte">
            Soporte y Bajas
            {colaSoporteYBajas > 0 && (
              <span className="ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-warning-light px-1.5 py-0.5 text-[11px] font-semibold text-warning-deep tabular-nums">
                {formatNumeroVE(colaSoporteYBajas, 0)}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ─── TAB 1: COBERTURA Y WAITLIST ─────────────────────────────────── */}
        <TabsContent value="cobertura" className="flex flex-col gap-6">
          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Ranking de rutas sin cobertura</CardTitle>
              <CardDescription>
                Demanda acumulada de búsquedas vacías y solicitudes de lista de espera en los últimos {datos.dias} días.
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ruta / Destino</TableHead>
                  <TableHead>Vertical</TableHead>
                  <TableHead className="text-right">Búsquedas vacías</TableHead>
                  <TableHead className="text-right">Waitlist</TableHead>
                  <TableHead className="text-right">Demanda total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {datos.metricas.rutas_sin_cobertura.length === 0 ? (
                  <FilaVacia
                    colSpan={5}
                    icon={MapPinLine}
                    titulo="Sin rutas sin cobertura registradas en este período"
                  />
                ) : (
                  datos.metricas.rutas_sin_cobertura.map((ruta, idx) => (
                    <TableRow key={`${ruta.origen ?? ""}-${ruta.destino ?? ""}-${ruta.vertical}-${idx}`}>
                      <TableCell className="font-medium text-foreground">
                        {formatRutaDemanda(ruta.origen, ruta.destino)}
                      </TableCell>
                      <TableCell>
                        <TonoBadge tono="info">{etiquetaVertical(ruta.vertical)}</TonoBadge>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumeroVE(ruta.busquedas_vacias, 0)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatNumeroVE(ruta.waitlist_count, 0)}
                      </TableCell>
                      <TableCell className="text-right font-semibold text-foreground tabular-nums">
                        {formatNumeroVE(ruta.total_demanda, 0)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>

          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Lista de espera accionable</CardTitle>
              <CardDescription>
                Contacta directamente por WhatsApp o correo y actualiza el estado en un clic.
              </CardDescription>
              <div className="mt-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por vertical">
                  <FiltroPill activo={filtroVertical === "TODAS"} onClick={() => setFiltroVertical("TODAS")}>
                    Todas ({formatNumeroVE(demandaList.length, 0)})
                  </FiltroPill>
                  {VERTICALES_DEMANDA.map((v) => {
                    const cantidad = demandaList.filter((item) => item.vertical === v).length;
                    return (
                      <FiltroPill key={v} activo={filtroVertical === v} onClick={() => setFiltroVertical(v)}>
                        {ETIQUETA_VERTICAL[v]} ({formatNumeroVE(cantidad, 0)})
                      </FiltroPill>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por estado">
                  <FiltroPill
                    activo={filtroEstadoDemanda === "TODOS"}
                    onClick={() => setFiltroEstadoDemanda("TODOS")}
                  >
                    Todos los estados
                  </FiltroPill>
                  {ESTADOS_DEMANDA.map((est) => (
                    <FiltroPill
                      key={est}
                      activo={filtroEstadoDemanda === est}
                      onClick={() => setFiltroEstadoDemanda(est)}
                    >
                      {ETIQUETA_ESTADO_DEMANDA[est]}
                    </FiltroPill>
                  ))}
                </div>
              </div>
            </CardHeader>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Solicitud</TableHead>
                  <TableHead>Contacto</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {demandaFiltrada.length === 0 ? (
                  <FilaVacia
                    colSpan={5}
                    icon={BellRinging}
                    titulo={
                      demandaList.length === 0
                        ? "Aún no hay solicitudes en la lista de espera"
                        : "No hay solicitudes con estos filtros"
                    }
                  />
                ) : (
                  demandaFiltrada.map((row) => {
                    const wa = telefonoWhatsApp(row.contacto_whatsapp);
                    const rutaTexto = formatRutaDemanda(row.origen, row.destino);
                    const ocupado = procesandoId === `demanda:${row.id}`;
                    const mensajeWa = encodeURIComponent(
                      `Hola${row.nombre ? ` ${row.nombre}` : ""}, te escribimos de EnBus por tu solicitud de ${etiquetaVertical(row.vertical).toLowerCase()} (${row.referencia_item || rutaTexto}).`
                    );

                    return (
                      <TableRow key={row.id}>
                        <TableCell className="max-w-xs whitespace-normal">
                          <div className="flex flex-col items-start gap-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <TonoBadge tono="neutro">{etiquetaVertical(row.vertical)}</TonoBadge>
                              <span className="font-medium text-foreground">
                                {row.origen || row.destino ? rutaTexto : row.referencia_item || "Solicitud general"}
                              </span>
                            </div>
                            {row.referencia_item && (row.origen || row.destino) && (
                              <p className="text-xs text-muted-foreground">{row.referencia_item}</p>
                            )}
                            {row.fecha_deseada && (
                              <p className="text-xs text-muted-foreground tabular-nums">
                                Fecha deseada: {formatFechaCalendario(row.fecha_deseada)}
                              </p>
                            )}
                            {row.nota && (
                              <p className="line-clamp-2 text-xs text-muted-foreground break-words" title={row.nota}>
                                {row.nota}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex flex-col items-start gap-1 text-sm">
                            {row.nombre && <span className="font-medium text-foreground">{row.nombre}</span>}
                            {row.contacto_whatsapp &&
                              (wa ? (
                                <a
                                  href={`https://wa.me/${wa}?text=${mensajeWa}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-success-text underline-offset-4 hover:underline"
                                >
                                  <WhatsappLogo className="size-3.5 shrink-0" weight="fill" aria-hidden />
                                  {row.contacto_whatsapp}
                                </a>
                              ) : (
                                <span className="text-xs text-muted-foreground">{row.contacto_whatsapp}</span>
                              ))}
                            {row.contacto_email && (
                              <a
                                href={`mailto:${row.contacto_email}`}
                                className="inline-flex items-center gap-1 text-xs font-medium text-info-text underline-offset-4 hover:underline"
                              >
                                <EnvelopeSimple className="size-3.5 shrink-0" aria-hidden />
                                {row.contacto_email}
                              </a>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground tabular-nums">
                          {formatFechaHoraCortaVE(row.created_at)}
                        </TableCell>
                        <TableCell>
                          <TonoBadge tono={TONO_ESTADO_DEMANDA[row.estado]}>
                            {ETIQUETA_ESTADO_DEMANDA[row.estado]}
                          </TonoBadge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {row.estado !== "NOTIFICADA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoDemanda(row.id, "NOTIFICADA")}
                              >
                                Notificada
                              </Button>
                            )}
                            {row.estado !== "ATENDIDA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoDemanda(row.id, "ATENDIDA")}
                              >
                                Atendida
                              </Button>
                            )}
                            {row.estado !== "DESCARTADA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoDemanda(row.id, "DESCARTADA")}
                              >
                                Descartada
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* ─── TAB 2: SLA Y OPERADORES ─────────────────────────────────────── */}
        <TabsContent value="sla">
          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Scorecard de SLA por operador</CardTitle>
              <CardDescription>
                Tiempos de verificación de pagos digitales, aprobaciones y satisfacción en los últimos {datos.dias} días
                (óptimo ≤ 15 min, atención ≤ 45 min, crítico &gt; 45 min).
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Operador</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Mediana verif.</TableHead>
                  <TableHead className="text-right">Promedio</TableHead>
                  <TableHead className="text-right">Pendientes</TableHead>
                  <TableHead className="text-right">Aprobación</TableHead>
                  <TableHead className="text-right">Calificación</TableHead>
                  <TableHead className="text-right">Opiniones +</TableHead>
                  <TableHead>SLA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {datos.slaOperadores.length === 0 ? (
                  <FilaVacia colSpan={9} icon={Buildings} titulo="No hay operadores activos para evaluar" />
                ) : (
                  datos.slaOperadores.map((op) => (
                    <TableRow key={op.cooperativa_id}>
                      <TableCell className="font-medium text-foreground">
                        <Link
                          href={`/admin/cooperativas/${op.cooperativa_id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {op.nombre}
                        </Link>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {ETIQUETA_TIPO_ALIADO_CORTO[normalizarTipoAliado(op.tipo_aliado)]}
                      </TableCell>
                      <TableCell className="text-right font-medium text-foreground tabular-nums">
                        {op.minutos_mediana_verificacion !== null
                          ? `${formatNumeroVE(op.minutos_mediana_verificacion, 1)} min`
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {op.minutos_promedio_verificacion !== null
                          ? `${formatNumeroVE(op.minutos_promedio_verificacion, 1)} min`
                          : "—"}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          op.pagos_pendientes > 0 ? "font-semibold text-warning-text" : "text-muted-foreground"
                        )}
                      >
                        {formatNumeroVE(op.pagos_pendientes, 0)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {op.tasa_aprobacion !== null ? (
                          <div className="flex flex-col items-end">
                            <span className="font-medium text-foreground">
                              {formatNumeroVE(op.tasa_aprobacion, 1)} %
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {formatNumeroVE(op.pagos_verificados, 0)} ok · {formatNumeroVE(op.pagos_rechazados, 0)}{" "}
                              rech.
                            </span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {op.calificacion_promedio !== null ? (
                          <span className="inline-flex items-center justify-end gap-1 font-medium text-foreground">
                            <Star className="size-3.5 text-warning" weight="fill" aria-hidden />
                            {formatNumeroVE(op.calificacion_promedio, 1)}
                            {op.total_calificaciones > 0 && (
                              <span className="text-xs font-normal text-muted-foreground">
                                ({formatNumeroVE(op.total_calificaciones, 0)})
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {op.opiniones_positivas_pct !== null ? (
                          <span className="font-medium text-foreground">
                            {formatNumeroVE(op.opiniones_positivas_pct, 0)} %{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              ({formatNumeroVE(op.total_opiniones, 0)})
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <TonoBadge tono={TONO_SLA[op.nivel_sla]}>{ETIQUETA_SLA[op.nivel_sla]}</TonoBadge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* ─── TAB 3: MONITOREO 404 Y EXPERIMENTOS ─────────────────────────── */}
        <TabsContent value="monitoreo" className="flex flex-col gap-6">
          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Monitoreo 404</CardTitle>
              <CardDescription>
                Rutas inexistentes más visitadas en los últimos {datos.dias} días para detectar enlaces rotos o
                redirecciones faltantes.
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ruta</TableHead>
                  <TableHead className="text-right">Hits</TableHead>
                  <TableHead>Última vez</TableHead>
                  <TableHead>Referrer</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {datos.metricas.top_404.length === 0 ? (
                  <FilaVacia colSpan={4} icon={LinkBreak} titulo="Sin errores 404 registrados en este período" />
                ) : (
                  datos.metricas.top_404.map((item) => (
                    <TableRow key={item.ruta_path}>
                      <TableCell className="max-w-sm whitespace-normal">
                        <code className="rounded-sm bg-surface px-1.5 py-0.5 font-mono text-xs text-foreground break-all">
                          {item.ruta_path}
                        </code>
                      </TableCell>
                      <TableCell className="text-right font-semibold text-foreground tabular-nums">
                        {formatNumeroVE(item.hits, 0)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground tabular-nums">
                        {formatFechaHoraCortaVE(item.ultimo_visto)}
                      </TableCell>
                      <TableCell className="max-w-xs truncate text-xs text-muted-foreground" title={item.referrer ?? undefined}>
                        {item.referrer ?? "Directo / sin referrer"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Card>

          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Experimentación de conversión</CardTitle>
              <CardDescription>
                Rendimiento por variante de experimentos activos (por ejemplo{" "}
                <code className="font-mono text-xs text-foreground">hero_rutas_rapidas_v1</code>) en los últimos{" "}
                {datos.dias} días.
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Experimento</TableHead>
                  <TableHead>Variante</TableHead>
                  <TableHead className="text-right">Exposiciones</TableHead>
                  <TableHead className="text-right">Conversiones</TableHead>
                  <TableHead className="text-right">Tasa de conversión</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {datos.metricas.experimentos.length === 0 ? (
                  <FilaVacia
                    colSpan={5}
                    icon={Flask}
                    titulo="Aún no hay muestras registradas para experimentos (hero_rutas_rapidas_v1 u otros). Las métricas aparecerán conforme los visitantes interactúen con cada variante."
                  />
                ) : (
                  datos.metricas.experimentos.map((exp) => {
                    const tasa = exp.exposiciones > 0 ? (exp.conversiones / exp.exposiciones) * 100 : null;
                    return (
                      <TableRow key={`${exp.experimento}:${exp.variante}`}>
                        <TableCell>
                          <code className="font-mono text-xs font-medium text-foreground">{exp.experimento}</code>
                        </TableCell>
                        <TableCell>
                          <TonoBadge tono="neutro">{exp.variante}</TonoBadge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatNumeroVE(exp.exposiciones, 0)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatNumeroVE(exp.conversiones, 0)}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-foreground tabular-nums">
                          {tasa !== null ? `${formatNumeroVE(tasa, 1)} %` : "—"}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        {/* ─── TAB 4: SOPORTE WEB Y BAJAS ──────────────────────────────────── */}
        <TabsContent value="soporte" className="flex flex-col gap-6">
          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Tickets de soporte web</CardTitle>
              <CardDescription>
                Consultas recibidas desde /ayuda y los flujos públicos de pasajeros ({formatNumeroVE(soporteAbiertoActual, 0)}{" "}
                abiertos o en revisión).
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Folio</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Nombre / Contacto</TableHead>
                  <TableHead>Referencia</TableHead>
                  <TableHead>Mensaje</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {soporteList.length === 0 ? (
                  <FilaVacia colSpan={7} icon={Lifebuoy} titulo="No hay tickets de soporte web registrados" />
                ) : (
                  soporteList.map((row) => {
                    const enlace = enlaceContactoLibre(row.contacto);
                    const ocupado = procesandoId === `soporte:${row.id}`;
                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono text-xs font-semibold text-foreground">{row.folio}</span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {formatFechaHoraCortaVE(row.created_at)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <TonoBadge tono="info">
                            {ETIQUETA_CATEGORIA_SOPORTE[row.categoria] ?? row.categoria}
                          </TonoBadge>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="font-medium text-foreground">{row.nombre}</span>
                            {enlace ? (
                              <a
                                href={enlace.href}
                                target={enlace.tipo === "whatsapp" ? "_blank" : undefined}
                                rel={enlace.tipo === "whatsapp" ? "noopener noreferrer" : undefined}
                                className={cn(
                                  "inline-flex items-center gap-1 text-xs font-medium underline-offset-4 hover:underline",
                                  enlace.tipo === "whatsapp" ? "text-success-text" : "text-info-text"
                                )}
                              >
                                {enlace.tipo === "whatsapp" ? (
                                  <WhatsappLogo className="size-3.5 shrink-0" weight="fill" aria-hidden />
                                ) : (
                                  <EnvelopeSimple className="size-3.5 shrink-0" aria-hidden />
                                )}
                                {row.contacto}
                              </a>
                            ) : (
                              <span className="text-xs text-muted-foreground">{row.contacto}</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex flex-col gap-0.5">
                            {row.referencia_codigo ? (
                              <code className="font-mono text-xs text-foreground">{row.referencia_codigo}</code>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                            {row.ruta_origen && (
                              <span className="text-[11px] text-muted-foreground">{row.ruta_origen}</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-sm whitespace-normal">
                          <p className="line-clamp-3 text-sm text-foreground break-words" title={row.mensaje}>
                            {row.mensaje}
                          </p>
                        </TableCell>
                        <TableCell>
                          <TonoBadge tono={TONO_ESTADO_SOPORTE[row.estado]}>
                            {ETIQUETA_ESTADO_SOPORTE[row.estado]}
                          </TonoBadge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {row.estado !== "EN_REVISION" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoSoporte(row.id, "EN_REVISION")}
                              >
                                En revisión
                              </Button>
                            )}
                            {row.estado !== "RESUELTA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoSoporte(row.id, "RESUELTA")}
                              >
                                Resuelta
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>

          <Card className="gap-0 p-0">
            <CardHeader className="border-b border-border py-5">
              <CardTitle>Solicitudes web de eliminación de cuenta</CardTitle>
              <CardDescription>
                Compromiso SLA de 5 días corridos desde su recepción ({formatNumeroVE(bajasPendientesActual, 0)}{" "}
                pendientes).
              </CardDescription>
            </CardHeader>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Folio</TableHead>
                  <TableHead>Correo / Teléfono</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Límite SLA (5d)</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bajaList.length === 0 ? (
                  <FilaVacia colSpan={6} icon={UserMinus} titulo="No hay solicitudes web de baja registradas" />
                ) : (
                  bajaList.map((row) => {
                    const wa = telefonoWhatsApp(row.telefono);
                    const urgencia = evaluarUrgenciaSlaBaja(row.estado, row.sla_fecha_limite, ahoraMs);
                    const ocupado = procesandoId === `baja:${row.id}`;

                    return (
                      <TableRow key={row.id}>
                        <TableCell>
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono text-xs font-semibold text-foreground">{row.folio}</span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {formatFechaHoraCortaVE(row.created_at)}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <div className="flex flex-col items-start gap-0.5">
                            <a
                              href={`mailto:${row.email}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-info-text underline-offset-4 hover:underline"
                            >
                              <EnvelopeSimple className="size-3.5 shrink-0" aria-hidden />
                              {row.email}
                            </a>
                            {row.telefono &&
                              (wa ? (
                                <a
                                  href={`https://wa.me/${wa}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-medium text-success-text underline-offset-4 hover:underline"
                                >
                                  <WhatsappLogo className="size-3.5 shrink-0" weight="fill" aria-hidden />
                                  {row.telefono}
                                </a>
                              ) : (
                                <span className="text-xs text-muted-foreground">{row.telefono}</span>
                              ))}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-sm whitespace-normal">
                          <p className="line-clamp-3 text-sm text-foreground break-words" title={row.motivo ?? undefined}>
                            {row.motivo || "Sin motivo indicado"}
                          </p>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={cn(
                                "text-xs tabular-nums",
                                urgencia === "vencida"
                                  ? "font-semibold text-destructive-text"
                                  : urgencia === "proxima"
                                    ? "font-semibold text-warning-text"
                                    : "text-muted-foreground"
                              )}
                            >
                              {formatFechaHoraCortaVE(row.sla_fecha_limite)}
                            </span>
                            {urgencia === "vencida" && <TonoBadge tono="peligro">SLA vencido</TonoBadge>}
                            {urgencia === "proxima" && <TonoBadge tono="pendiente">Próxima a vencer</TonoBadge>}
                          </div>
                        </TableCell>
                        <TableCell>
                          <TonoBadge tono={TONO_ESTADO_BAJA[row.estado]}>
                            {ETIQUETA_ESTADO_BAJA[row.estado]}
                          </TonoBadge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            {row.estado !== "EN_REVISION" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoBaja(row.id, "EN_REVISION")}
                              >
                                En revisión
                              </Button>
                            )}
                            {row.estado !== "COMPLETADA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="secondary"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoBaja(row.id, "COMPLETADA")}
                              >
                                Completada
                              </Button>
                            )}
                            {row.estado !== "RECHAZADA" && (
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                disabled={ocupado}
                                onClick={() => cambiarEstadoBaja(row.id, "RECHAZADA")}
                              >
                                Rechazada
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
