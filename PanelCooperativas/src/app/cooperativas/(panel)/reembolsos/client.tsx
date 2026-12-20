"use client";

// ─── Reembolsos ──────────────────────────────────────────────────────────────
// Bandeja de boletos cancelados con dinero por devolver (cancelados por el
// pasajero, 95 %, o por la cooperativa, 100 %). La cooperativa devuelve el
// dinero por el mismo medio con que pagó el pasajero y lo registra aquí; el
// servidor marca el reembolso como hecho y le avisa al pasajero.

import Link from "next/link";
import { useCallback, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowClockwise,
  Bank,
  CheckCircle,
  CurrencyDollar,
  DeviceMobile,
  Money,
  WarningCircle,
  WhatsappLogo,
  type Icon,
} from "@phosphor-icons/react";
import { PageHeader } from "@/components/page-header";
import { TabsUrl } from "@/components/barra-filtros";
import { TonoBadge } from "@/components/status-badge";
import { AvisoError } from "@/components/aviso-error";
import { GrupoOpciones, OpcionTile } from "@/components/opcion-tile";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useParamUrl } from "@/hooks/use-param-url";
import { avisarExito, avisarInfo } from "@/lib/avisos";
import { ICONO_SECCION } from "@/lib/navigation";
import { EmptyState } from "@/components/empty-state";
import { ErrorState } from "@/components/error-state";
import { Monto } from "@/components/monto";
import { requireOnline } from "@/components/connectivity-banner";
import { useTasaBCV } from "@/components/tasa-bcv-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { IconTile } from "@/components/icon-tile";
import { EntityCard } from "@/components/entity-card";
import { ListaResponsive } from "@/components/lista-responsive";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Campo } from "@/components/campos";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { useUser } from "@/hooks/use-user";
import { buscarBanco } from "@/lib/bancos";
import { formatBs, formatUsd, usdABs } from "@/lib/dinero";
import { humanizeError } from "@/lib/errores";
import { etiquetaMetodoPago, METODO_PAGO } from "@/lib/estados";
import { formatFechaHoraCortaVE, formatFechaVE } from "@/lib/fechas";
import { formatCedula, formatTelefono, telefonoWhatsApp } from "@/lib/ve";
import type { CanceladoPor, MetodoReembolso, Reembolso, ReembolsoPaquete } from "@/lib/types/reembolsos";
import {
  listarReembolsos,
  listarReembolsosPaquetes,
  registrarReembolso,
  registrarReembolsoPaquete,
  type ResultadoAccion,
} from "./actions";
import { formatCodigoBoleto } from "@/lib/artefactos.generated";
import { formatRuta } from "@/lib/ciudades";

type Pestana = "pendientes" | "devueltos";
type TipoReembolsoVista = "boletos" | "paquetes";

const METODOS_DEVOLUCION: MetodoReembolso[] = ["PAGO_MOVIL", "TRANSFERENCIA_BANCARIA", "ZELLE", "EFECTIVO"];

/** Icono de cada método (§2.3), igual que en la app. */
const ICONO_METODO: Record<MetodoReembolso, Icon> = {
  PAGO_MOVIL: DeviceMobile,
  TRANSFERENCIA_BANCARIA: Bank,
  ZELLE: CurrencyDollar,
  EFECTIVO: Money,
};

/** Boletos de una misma compra: se devuelven y se registran juntos. */
type Grupo = {
  clave: string;
  filas: Reembolso[];
  canceladoAt: string;
  canceladoPor: CanceladoPor;
  motivo: string | null;
  contactoNombre: string;
  contactoTelefono: string | null;
  ruta: string;
  salida: string;
  totalUsd: number;
  procesado: boolean;
  pagoMetodo: Reembolso["pago_metodo"];
  pagoBanco: string | null;
  pagoReferencia: string | null;
  pagoMoneda: Reembolso["pago_moneda"];
  pagoEstado: Reembolso["pago_estado"];
  procesadoAt: string | null;
  reembolsoMetodo: MetodoReembolso | null;
  reembolsoReferencia: string | null;
  reembolsoNota: string | null;
};

function fechaCorta(iso: string | null | undefined) {
  return iso ? formatFechaVE(iso) : "";
}

function agrupar(filas: Reembolso[]): Grupo[] {
  const mapa = new Map<string, Reembolso[]>();
  for (const f of filas) {
    // Una compra puede tener boletos pendientes y otros ya devueltos: se separan.
    const clave = `${f.compra_id ?? f.boleto_id}:${f.procesado ? "p" : "n"}`;
    const lista = mapa.get(clave);
    if (lista) lista.push(f);
    else mapa.set(clave, [f]);
  }
  return Array.from(mapa.entries()).map(([clave, lista]) => {
    const ordenadas = [...lista].sort((a, b) =>
      a.asiento.length - b.asiento.length || a.asiento.localeCompare(b.asiento)
    );
    const primera = ordenadas[0];
    const conPago = ordenadas.find((f) => f.pago_id) ?? primera;
    const canceladoAt = ordenadas.reduce(
      (max, f) => (f.cancelado_at > max ? f.cancelado_at : max),
      primera.cancelado_at
    );
    return {
      clave,
      filas: ordenadas,
      canceladoAt,
      canceladoPor: ordenadas.some((f) => f.cancelado_por === "COOPERATIVA") ? "COOPERATIVA" : "PASAJERO",
      motivo: primera.motivo_cancelacion,
      contactoNombre: primera.contacto_nombre || primera.pasajero_nombre || "Pasajero",
      contactoTelefono: primera.contacto_telefono,
      ruta: formatRuta(primera.ruta),
      salida: primera.viaje_salida,
      totalUsd: Math.round(ordenadas.reduce((s, f) => s + Number(f.monto_usd ?? 0), 0) * 100) / 100,
      procesado: ordenadas.every((f) => f.procesado),
      pagoMetodo: conPago.pago_metodo,
      pagoBanco: conPago.pago_banco_emisor,
      pagoReferencia: conPago.pago_referencia,
      pagoMoneda: conPago.pago_moneda,
      pagoEstado: conPago.pago_estado,
      procesadoAt: primera.procesado_at,
      reembolsoMetodo: primera.reembolso_metodo,
      reembolsoReferencia: primera.reembolso_referencia,
      reembolsoNota: primera.reembolso_nota,
    } satisfies Grupo;
  });
}

/** "Pago Móvil · 0102 · ref. 123456" */
function comoPagoDatos(
  metodo: Reembolso["pago_metodo"],
  banco: string | null,
  referencia: string | null
) {
  if (!metodo) return "Sin pago registrado";
  const partes = [etiquetaMetodoPago(metodo)];
  if (banco && metodo !== "ZELLE" && metodo !== "EFECTIVO") {
    partes.push(buscarBanco(banco)?.codigo ?? banco);
  }
  if (referencia) partes.push(`ref. ${referencia}`);
  return partes.join(" · ");
}

function comoPago(g: Grupo) {
  return comoPagoDatos(g.pagoMetodo, g.pagoBanco, g.pagoReferencia);
}

function esCanceladoPorAgencia(r: ReembolsoPaquete): boolean {
  return r.cancelado_por === "AGENCIA" || r.cancelado_por === "COOPERATIVA";
}

function personasTexto(n: number): string {
  return n === 1 ? "1 persona" : `${n} personas`;
}

function enlaceWhatsAppPaquete(r: ReembolsoPaquete, agencia: string | null | undefined) {
  const numero = telefonoWhatsApp(r.titular_telefono);
  if (!numero) return null;
  const texto =
    `Hola ${r.titular_nombre}, te escribimos de ${agencia || "la agencia"} por el reembolso ` +
    `de tu reserva ${r.codigo} (${r.paquete_titulo}, ${fechaCorta(r.fecha_inicio)}).`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

function asientosTexto(g: Grupo) {
  const asientos = g.filas.map((f) => f.asiento);
  if (asientos.length === 1) return `Asiento ${asientos[0]}`;
  return `Asientos ${asientos.slice(0, -1).join(", ")} y ${asientos[asientos.length - 1]}`;
}

function enlaceWhatsApp(g: Grupo, cooperativa: string | null | undefined) {
  const numero = telefonoWhatsApp(g.contactoTelefono);
  if (!numero) return null;
  const codigos = g.filas.map((f) => formatCodigoBoleto(f.codigo_boleto)).join(", ");
  const texto =
    `Hola ${g.contactoNombre}, te escribimos de ${cooperativa || "la cooperativa"} por el reembolso ` +
    `${g.filas.length === 1 ? "de tu boleto" : "de tus boletos"} ${codigos} (${g.ruta}, ${fechaCorta(g.salida)}).`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export function ReembolsosClient({
  inicial,
  inicialPaquetes = { success: true, data: [] },
  tieneBoletos = true,
  tienePaquetes = false,
}: {
  inicial: ResultadoAccion<Reembolso[]>;
  inicialPaquetes?: ResultadoAccion<ReembolsoPaquete[]>;
  tieneBoletos?: boolean;
  tienePaquetes?: boolean;
}) {
  const { user } = useUser();
  const ambosModulos = tieneBoletos && tienePaquetes;
  const soloPaquetes = tienePaquetes && !tieneBoletos;
  const [tipoUrl] = useParamUrl("tipo", soloPaquetes ? "paquetes" : "boletos");
  const tipoVista: TipoReembolsoVista = soloPaquetes
    ? "paquetes"
    : ambosModulos && tipoUrl === "paquetes"
      ? "paquetes"
      : "boletos";

  const [estado] = useParamUrl("estado", "pendientes");
  const pestana: Pestana = estado === "devueltos" ? "devueltos" : "pendientes";

  // Estado boletos
  const [filas, setFilas] = useState<Reembolso[]>(inicial.success ? inicial.data : []);
  const [cargandoBoletos, setCargandoBoletos] = useState(false);
  const [errorCargaBoletos, setErrorCargaBoletos] = useState<string | null>(inicial.success ? null : inicial.error);
  const [grupoAbierto, setGrupoAbierto] = useState<Grupo | null>(null);
  const [dialogoAbierto, setDialogoAbierto] = useState(false);
  const peticionBoletosRef = useRef(0);

  // Estado paquetes
  const [filasPaquetes, setFilasPaquetes] = useState<ReembolsoPaquete[]>(
    inicialPaquetes.success ? inicialPaquetes.data : []
  );
  const [cargandoPaquetes, setCargandoPaquetes] = useState(false);
  const [errorCargaPaquetes, setErrorCargaPaquetes] = useState<string | null>(
    inicialPaquetes.success ? null : inicialPaquetes.error
  );
  const [paqueteAbierto, setPaqueteAbierto] = useState<ReembolsoPaquete | null>(null);
  const [dialogoPaqueteAbierto, setDialogoPaqueteAbierto] = useState(false);
  const peticionPaquetesRef = useRef(0);

  const cargarBoletos = useCallback(async () => {
    const n = ++peticionBoletosRef.current;
    setCargandoBoletos(true);
    try {
      const res = await listarReembolsos("TODOS");
      if (n !== peticionBoletosRef.current) return;
      if (res.success) {
        setFilas(res.data);
        setErrorCargaBoletos(null);
      } else {
        setErrorCargaBoletos(res.error);
      }
    } catch (err) {
      if (n !== peticionBoletosRef.current) return;
      setErrorCargaBoletos(humanizeError(err, "cargar los reembolsos"));
    } finally {
      if (n === peticionBoletosRef.current) setCargandoBoletos(false);
    }
  }, []);

  const cargarPaquetes = useCallback(async () => {
    const n = ++peticionPaquetesRef.current;
    setCargandoPaquetes(true);
    try {
      const res = await listarReembolsosPaquetes("TODOS");
      if (n !== peticionPaquetesRef.current) return;
      if (res.success) {
        setFilasPaquetes(res.data);
        setErrorCargaPaquetes(null);
      } else {
        setErrorCargaPaquetes(res.error);
      }
    } catch (err) {
      if (n !== peticionPaquetesRef.current) return;
      setErrorCargaPaquetes(humanizeError(err, "cargar los reembolsos de paquetes"));
    } finally {
      if (n === peticionPaquetesRef.current) setCargandoPaquetes(false);
    }
  }, []);

  const cargarActual = useCallback(async () => {
    if (tipoVista === "paquetes") {
      await cargarPaquetes();
    } else {
      await cargarBoletos();
    }
  }, [tipoVista, cargarBoletos, cargarPaquetes]);

  // Agrupación boletos
  const grupos = useMemo(() => agrupar(filas), [filas]);
  const pendientes = useMemo(
    () => grupos.filter((g) => !g.procesado).sort((a, b) => b.canceladoAt.localeCompare(a.canceladoAt)),
    [grupos]
  );
  const devueltos = useMemo(
    () =>
      grupos
        .filter((g) => g.procesado)
        .sort((a, b) => (b.procesadoAt ?? "").localeCompare(a.procesadoAt ?? "")),
    [grupos]
  );
  const visibles = pestana === "pendientes" ? pendientes : devueltos;

  // Filtrado paquetes
  const pendientesPaquetes = useMemo(
    () => filasPaquetes.filter((r) => !r.procesado).sort((a, b) => b.cancelada_at.localeCompare(a.cancelada_at)),
    [filasPaquetes]
  );
  const devueltosPaquetes = useMemo(
    () =>
      filasPaquetes
        .filter((r) => r.procesado)
        .sort((a, b) => (b.procesado_at ?? "").localeCompare(a.procesado_at ?? "")),
    [filasPaquetes]
  );
  const visiblesPaquetes = pestana === "pendientes" ? pendientesPaquetes : devueltosPaquetes;

  const abrirRegistro = (g: Grupo) => {
    setGrupoAbierto(g);
    setDialogoAbierto(true);
  };
  const abrirRegistroPaquete = (r: ReembolsoPaquete) => {
    setPaqueteAbierto(r);
    setDialogoPaqueteAbierto(true);
  };

  const cargando = tipoVista === "paquetes" ? cargandoPaquetes : cargandoBoletos;
  const errorCarga = tipoVista === "paquetes" ? errorCargaPaquetes : errorCargaBoletos;
  const hayFilas = tipoVista === "paquetes" ? filasPaquetes.length > 0 : filas.length > 0;
  const conteoPendientes = tipoVista === "paquetes" ? pendientesPaquetes.length : pendientes.length;
  const hrefPendientes = ambosModulos
    ? `/cooperativas/reembolsos?tipo=${tipoVista}&estado=pendientes`
    : "/cooperativas/reembolsos?estado=pendientes";

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8">
      <PageHeader
        title="Reembolsos"
        description="Devuelve por el mismo medio y regístralo."
        secundarias={[{ etiqueta: "Actualizar", icono: ArrowClockwise, onClick: () => void cargarActual(), cargando }]}
      />

      <div className="flex flex-wrap items-center gap-3">
        {ambosModulos && (
          <TabsUrl
            param="tipo"
            defecto="boletos"
            opciones={[
              { valor: "boletos", etiqueta: "Boletos", conteo: pendientes.length || undefined },
              { valor: "paquetes", etiqueta: "Paquetes", conteo: pendientesPaquetes.length || undefined },
            ]}
          />
        )}
        <TabsUrl
          param="estado"
          defecto="pendientes"
          opciones={[
            // Sin datos (cargando o con error) no se muestra un conteo engañoso.
            { valor: "pendientes", etiqueta: "Por devolver", conteo: hayFilas || !errorCarga ? conteoPendientes : undefined },
            { valor: "devueltos", etiqueta: "Devueltos" },
          ]}
        />
      </div>

      {cargando && !hayFilas ? (
        <div role="status" aria-label="Cargando" className="flex flex-col gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i} className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-4" aria-hidden>
              {Array.from({ length: 4 }).map((__, j) => (
                <div key={j} className="flex flex-col gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-4 w-32" />
                </div>
              ))}
            </Card>
          ))}
        </div>
      ) : errorCarga && !hayFilas ? (
        <Card className="p-0">
          <ErrorState titulo="No pudimos cargar los reembolsos" descripcion={errorCarga} onReintentar={cargarActual} />
        </Card>
      ) : tipoVista === "paquetes" ? (
        visiblesPaquetes.length === 0 ? (
          <Card className="p-0">
            {pestana === "pendientes" ? (
              <EmptyState
                icon={ICONO_SECCION.reembolsos}
                tono="mint"
                title="Todo al día"
                description="Aquí llegan las reservas pagadas que se cancelan."
                action={
                  <Link href="/cooperativas/dashboard" className={buttonVariants({ variant: "outline", size: "lg" })}>
                    Ir al resumen
                  </Link>
                }
              />
            ) : (
              <EmptyState
                icon={CheckCircle}
                title="Sin devoluciones registradas"
                description="Aquí verás cada devolución con su método y referencia."
                action={
                  <Link href={hrefPendientes} className={buttonVariants({ variant: "outline", size: "lg" })}>
                    Ver las por devolver
                  </Link>
                }
              />
            )}
          </Card>
        ) : (
          <>
            {errorCarga && (
              <ErrorState
                compacto
                titulo="No pudimos actualizar la lista"
                descripcion={`${errorCarga} Lo que ves puede no estar al día.`}
                onReintentar={cargarPaquetes}
              />
            )}
            <ListaResponsive
              items={visiblesPaquetes}
              clave={(r) => r.reserva_id}
              etiqueta={pestana === "pendientes" ? "Reembolsos de paquetes por devolver" : "Reembolsos de paquetes devueltos"}
              tabla={(items) => (
                <ul
                  className="flex flex-col gap-4"
                  aria-label={pestana === "pendientes" ? "Reembolsos de paquetes por devolver" : "Reembolsos de paquetes devueltos"}
                >
                  {items.map((r) => (
                    <li key={r.reserva_id}>
                      <TarjetaReembolsoPaquete
                        reembolso={r}
                        agencia={user.cooperativa_nombre}
                        onRegistrar={() => abrirRegistroPaquete(r)}
                      />
                    </li>
                  ))}
                </ul>
              )}
              tarjeta={(r) => <ResumenReembolsoPaquete reembolso={r} onRegistrar={() => abrirRegistroPaquete(r)} />}
            />
          </>
        )
      ) : visibles.length === 0 ? (
        <Card className="p-0">
          {pestana === "pendientes" ? (
            <EmptyState
              icon={ICONO_SECCION.reembolsos}
              tono="mint"
              title="Todo al día"
              description="Aquí llegan los boletos pagados que se cancelan."
              action={
                <Link href="/cooperativas/dashboard" className={buttonVariants({ variant: "outline", size: "lg" })}>
                  Ir al resumen
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={CheckCircle}
              title="Sin devoluciones registradas"
              description="Aquí verás cada devolución con su método y referencia."
              action={
                <Link href={hrefPendientes} className={buttonVariants({ variant: "outline", size: "lg" })}>
                  Ver las por devolver
                </Link>
              }
            />
          )}
        </Card>
      ) : (
        <>
          {errorCarga && (
            <ErrorState
              compacto
              titulo="No pudimos actualizar la lista"
              descripcion={`${errorCarga} Lo que ves puede no estar al día.`}
              onReintentar={cargarBoletos}
            />
          )}
          <ListaResponsive
            items={visibles}
            clave={(g) => g.clave}
            etiqueta={pestana === "pendientes" ? "Reembolsos por devolver" : "Reembolsos devueltos"}
            tabla={(items) => (
              <ul className="flex flex-col gap-4" aria-label={pestana === "pendientes" ? "Reembolsos por devolver" : "Reembolsos devueltos"}>
                {items.map((g) => (
                  <li key={g.clave}>
                    <TarjetaReembolso grupo={g} cooperativa={user.cooperativa_nombre} onRegistrar={() => abrirRegistro(g)} />
                  </li>
                ))}
              </ul>
            )}
            tarjeta={(g) => <ResumenReembolso grupo={g} onRegistrar={() => abrirRegistro(g)} />}
          />
        </>
      )}

      {grupoAbierto && (
        <RegistrarDevolucionDialog
          grupo={grupoAbierto}
          whatsapp={enlaceWhatsApp(grupoAbierto, user.cooperativa_nombre)}
          open={dialogoAbierto}
          onOpenChange={setDialogoAbierto}
          onRegistrado={() => {
            const ids = new Set(grupoAbierto.filas.map((f) => f.boleto_id));
            // Se marca al instante; la recarga confirma el estado real.
            setFilas((prev) =>
              prev.map((f) => (ids.has(f.boleto_id) ? { ...f, procesado: true, procesado_at: new Date().toISOString() } : f))
            );
            void cargarBoletos();
          }}
        />
      )}

      {paqueteAbierto && (
        <RegistrarDevolucionPaqueteDialog
          reembolso={paqueteAbierto}
          whatsapp={enlaceWhatsAppPaquete(paqueteAbierto, user.cooperativa_nombre)}
          open={dialogoPaqueteAbierto}
          onOpenChange={setDialogoPaqueteAbierto}
          onRegistrado={() => {
            const id = paqueteAbierto.reserva_id;
            setFilasPaquetes((prev) =>
              prev.map((r) => (r.reserva_id === id ? { ...r, procesado: true, procesado_at: new Date().toISOString() } : r))
            );
            void cargarPaquetes();
          }}
        />
      )}
    </div>
  );
}

/** Móvil: el resumen de un reembolso como EntityCard. Pendiente: abre el registro; devuelto: solo lectura. */
function ResumenReembolso({ grupo: g, onRegistrar }: { grupo: Grupo; onRegistrar(): void }) {
  const detalleDevuelto = [
    g.procesadoAt ? `Devuelto el ${fechaCorta(g.procesadoAt)}` : "Devuelto",
    g.reembolsoMetodo ? etiquetaMetodoPago(g.reembolsoMetodo) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <EntityCard
      onClick={g.procesado ? undefined : onRegistrar}
      etiqueta={g.procesado ? undefined : `Registrar la devolución a ${g.contactoNombre}`}
      leading={<IconTile icon={ICONO_SECCION.reembolsos} tone={g.procesado ? "success" : "warning"} />}
      title={g.contactoNombre}
      subtitle={g.procesado ? `${detalleDevuelto}${g.reembolsoReferencia ? ` · ref. ${g.reembolsoReferencia}` : ""}` : `${g.ruta} · ${comoPago(g)}`}
      lineasSubtitulo={2}
      adorno={<Monto usd={g.totalUsd} moneda={g.pagoMoneda === "USD" ? "USD" : undefined} size="sm" align="right" />}
      badge={
        g.procesado ? (
          <TonoBadge tono="exito">Devuelto</TonoBadge>
        ) : (
          <TonoBadge tono="pendiente">{g.canceladoPor === "COOPERATIVA" ? "Cancelado por la cooperativa" : "Por devolver"}</TonoBadge>
        )
      }
      meta={asientosTexto(g)}
    />
  );
}

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[13px] text-muted-foreground">{etiqueta}</dt>
      <dd className="text-[15px] text-foreground">{children}</dd>
    </div>
  );
}

function TarjetaReembolso({
  grupo: g,
  cooperativa,
  onRegistrar,
}: {
  grupo: Grupo;
  cooperativa: string | null | undefined;
  onRegistrar(): void;
}) {
  const whatsapp = enlaceWhatsApp(g, cooperativa);
  const pagoSinVerificar = Boolean(g.pagoMetodo) && g.pagoEstado !== "APROBADO";
  const moneda = g.pagoMoneda === "USD" ? "USD" : undefined;

  return (
    <article className="rounded-xl bg-card p-5 shadow-card">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <IconTile icon={ICONO_SECCION.reembolsos} tone={g.procesado ? "success" : "warning"} className="hidden lg:inline-flex" />
        <dl className="grid flex-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Dato etiqueta="Cancelado">
            <span className="block">{fechaCorta(g.canceladoAt)}</span>
            <span className="block text-[13px] text-muted-foreground">
              {g.canceladoPor === "COOPERATIVA" ? "por la cooperativa (100 %)" : "por el pasajero (95 %)"}
            </span>
          </Dato>
          <Dato etiqueta={g.filas.length === 1 ? "Boleto" : `${g.filas.length} boletos`}>
            <span className="block">{asientosTexto(g)}</span>
            <span className="block font-mono text-[13px] text-foreground">
              {g.filas.map((f) => formatCodigoBoleto(f.codigo_boleto)).join(", ")}
            </span>
          </Dato>
          <Dato etiqueta="Pasajero y contacto">
            <span className="block font-medium">{g.contactoNombre}</span>
            {g.filas.some((f) => f.pasajero_nombre && f.pasajero_nombre !== g.contactoNombre) && (
              <span className="block text-[13px] text-muted-foreground">
                Viaja: {g.filas.map((f) => f.pasajero_nombre || "Sin nombre").join(", ")}
              </span>
            )}
            {g.filas[0].pasajero_cedula && (
              <span className="block text-[13px] text-muted-foreground">C.I. {formatCedula(g.filas[0].pasajero_cedula)}</span>
            )}
            {g.contactoTelefono ? (
              whatsapp ? (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-medium text-info-text underline-offset-4 hover:underline focus-visible:underline"
                  aria-label={`Escribir por WhatsApp a ${g.contactoNombre} (${formatTelefono(g.contactoTelefono)})`}
                >
                  <WhatsappLogo className="size-3.5" aria-hidden />
                  {formatTelefono(g.contactoTelefono)}
                </a>
              ) : (
                <span className="block text-[13px] text-muted-foreground">{g.contactoTelefono}</span>
              )
            ) : (
              <span className="block text-[13px] text-muted-foreground">Sin teléfono</span>
            )}
          </Dato>
          <Dato etiqueta="Viaje">
            <span className="block">{g.ruta}</span>
            <span className="block text-[13px] text-muted-foreground tabular-nums">{formatFechaHoraCortaVE(g.salida)}</span>
          </Dato>
          <Dato etiqueta={g.procesado ? "Devuelto" : "Monto a devolver"}>
            <Monto usd={g.totalUsd} moneda={moneda} size="sm" />
          </Dato>
          <Dato etiqueta="Cómo pagó">
            <span className="block">{comoPago(g)}</span>
            {pagoSinVerificar && (
              <TonoBadge tono="pendiente" className="mt-1">
                Pago sin verificar
              </TonoBadge>
            )}
          </Dato>
          {g.motivo && (
            <div className="md:col-span-2">
              <Dato etiqueta="Motivo">
                <span className="block text-muted-foreground">{g.motivo}</span>
              </Dato>
            </div>
          )}
          {g.procesado && (
            <div className="md:col-span-2">
              <Dato etiqueta="Devolución">
                <span className="block">
                  {g.procesadoAt ? `El ${fechaCorta(g.procesadoAt)} por ` : "Por "}
                  {g.reembolsoMetodo ? etiquetaMetodoPago(g.reembolsoMetodo) : "método sin registrar"}
                  {g.reembolsoReferencia ? ` (ref. ${g.reembolsoReferencia})` : ""}
                </span>
                {g.reembolsoNota && <span className="block text-[13px] text-muted-foreground">{g.reembolsoNota}</span>}
              </Dato>
            </div>
          )}
        </dl>
        {!g.procesado && (
          <Button variant="outline" size="lg" className="shrink-0 self-start" onClick={onRegistrar}>
            Registrar devolución
          </Button>
        )}
      </div>
    </article>
  );
}

function RegistrarDevolucionDialog({
  grupo: g,
  whatsapp,
  open,
  onOpenChange,
  onRegistrado,
}: {
  grupo: Grupo;
  whatsapp: string | null;
  open: boolean;
  onOpenChange(open: boolean): void;
  onRegistrado(): void;
}) {
  const [enviando, setEnviando] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(abierto) => !enviando && onOpenChange(abierto)}>
      {open && (
        <FormularioDevolucion
          // Se monta al abrir: el formulario empieza limpio cada vez.
          key={g.clave}
          grupo={g}
          whatsapp={whatsapp}
          enviando={enviando}
          setEnviando={setEnviando}
          onCancelar={() => onOpenChange(false)}
          onHecho={() => {
            onOpenChange(false);
            onRegistrado();
          }}
        />
      )}
    </Dialog>
  );
}

function FormularioDevolucion({
  grupo: g,
  whatsapp,
  enviando,
  setEnviando,
  onCancelar,
  onHecho,
}: {
  grupo: Grupo;
  whatsapp: string | null;
  enviando: boolean;
  setEnviando(v: boolean): void;
  onCancelar(): void;
  onHecho(): void;
}) {
  const uid = useId();
  const tasa = useTasaBCV();
  const enviandoRef = useRef(false);
  const metodoInicial: MetodoReembolso =
    g.pagoMetodo && (METODOS_DEVOLUCION as string[]).includes(g.pagoMetodo)
      ? (g.pagoMetodo as MetodoReembolso)
      : "PAGO_MOVIL";
  const [metodo, setMetodo] = useState<MetodoReembolso>(metodoInicial);
  const [referencia, setReferencia] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorReferencia, setErrorReferencia] = useState<string | null>(null);

  const enDolares = g.pagoMoneda === "USD" || metodo === "ZELLE";
  const montoTexto = enDolares
    ? formatUsd(g.totalUsd)
    : tasa
      ? `${formatBs(usdABs(g.totalUsd, tasa.tasa))} (${formatUsd(g.totalUsd)} a la tasa BCV de hoy)`
      : `${formatUsd(g.totalUsd)} en bolívares a la tasa BCV de hoy`;
  const pagoSinVerificar = Boolean(g.pagoMetodo) && g.pagoEstado !== "APROBADO";

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    // El ref evita un segundo envío antes de que el botón se deshabilite (doble Enter o doble clic).
    if (enviando || enviandoRef.current) return;
    setError(null);
    setErrorReferencia(null);
    if (metodo !== "EFECTIVO" && referencia.replace(/[^A-Za-z0-9]/g, "").length < 4) {
      setErrorReferencia("Escribe la referencia de la devolución (mínimo 4 caracteres).");
      document.getElementById(`${uid}-referencia`)?.focus();
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const res = await requireOnline(() =>
        registrarReembolso({
          boletoIds: g.filas.map((f) => f.boleto_id),
          metodo,
          referencia,
          nota,
        })
      )();
      if (!res.success) {
        if (res.campo === "referencia") {
          setErrorReferencia(res.error);
          document.getElementById(`${uid}-referencia`)?.focus();
        } else {
          setError(res.error);
        }
        return;
      }
      if (res.data.procesados === 0 && res.data.ya_procesados > 0) {
        avisarInfo("Esta devolución ya estaba registrada.");
      } else {
        avisarExito("Devolución registrada. Le avisamos al pasajero.");
      }
      setEnviando(false);
      onHecho();
    } catch (err) {
      setError(humanizeError(err, "registrar la devolución"));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <DialogContent showCloseButton={!enviando}>
      <form onSubmit={enviar} noValidate className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Registrar devolución</DialogTitle>
          <DialogDescription>
            Devuelve <strong className="font-semibold text-foreground">{montoTexto}</strong> a {g.contactoNombre}.
          </DialogDescription>
        </DialogHeader>

        <dl className="grid gap-1 rounded-md bg-surface p-4 text-[15px]">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Pagó con</dt>
            <dd className="text-foreground">{comoPago(g)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">{g.filas.length === 1 ? "Boleto" : "Boletos"}</dt>
            <dd className="text-foreground">
              {asientosTexto(g)} · {g.ruta}
            </dd>
          </div>
          {g.contactoTelefono && (
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Teléfono</dt>
              <dd className="text-foreground tabular-nums">
                {whatsapp ? (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 font-medium text-info-text underline-offset-4 hover:underline focus-visible:underline"
                    aria-label={`Escribir por WhatsApp a ${g.contactoNombre} (${formatTelefono(g.contactoTelefono)})`}
                  >
                    <WhatsappLogo className="size-4" aria-hidden />
                    {formatTelefono(g.contactoTelefono)}
                  </a>
                ) : (
                  formatTelefono(g.contactoTelefono)
                )}
              </dd>
            </div>
          )}
        </dl>

        {pagoSinVerificar && (
          <Alert variant="warning">
            <WarningCircle weight="fill" aria-hidden />
            <AlertDescription>Este pago no está verificado. Confirma en tu banco que el dinero llegó.</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-2">
          <p className="text-[13px] font-medium text-foreground" id={`${uid}-metodo`}>
            ¿Cómo lo devolviste?
          </p>
          <GrupoOpciones etiqueta="¿Cómo lo devolviste?" className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {METODOS_DEVOLUCION.map((m) => (
              <OpcionTile
                key={m}
                seleccionado={metodo === m}
                disabled={enviando}
                icono={ICONO_METODO[m]}
                titulo={METODO_PAGO[m]}
                className="p-3"
                onSelect={() => {
                  setMetodo(m);
                  setErrorReferencia(null);
                }}
              />
            ))}
          </GrupoOpciones>
        </div>

        <Campo
          id={`${uid}-referencia`}
          label="Referencia de la devolución"
          opcional={metodo === "EFECTIVO"}
          value={referencia}
          enterKeyHint="next"
          inputMode={metodo === "ZELLE" ? "text" : "numeric"}
          placeholder={metodo === "EFECTIVO" ? "Ej. recibo 0012" : "Ej. 98765432"}
          disabled={enviando}
          maxLength={60}
          error={errorReferencia}
          onChange={(v) => {
            setReferencia(v);
            if (errorReferencia) setErrorReferencia(null);
          }}
        />

        <div className="grid content-start gap-2">
          <Label htmlFor={`${uid}-nota`}>Nota (opcional)</Label>
          <Textarea
            id={`${uid}-nota`}
            value={nota}
            rows={2}
            maxLength={500}
            disabled={enviando}
            placeholder="Ej. Se devolvió a la cuenta del titular del pago."
            onChange={(e) => setNota(e.target.value)}
          />
        </div>

        {error && <AvisoError>{error}</AvisoError>}

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={onCancelar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" size="lg" disabled={enviando} aria-busy={enviando || undefined}>
            {enviando && <Spinner size="sm" aria-hidden />}
            {enviando ? "Registrando…" : "Registrar devolución"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

// ─── Reembolsos de reservas de paquetes turísticos ──────────────────────────

function ResumenReembolsoPaquete({ reembolso: r, onRegistrar }: { reembolso: ReembolsoPaquete; onRegistrar(): void }) {
  const detalleDevuelto = [
    r.procesado_at ? `Devuelto el ${fechaCorta(r.procesado_at)}` : "Devuelto",
    r.reembolso_metodo ? etiquetaMetodoPago(r.reembolso_metodo) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pagoResumen = comoPagoDatos(r.pago_metodo, r.pago_banco_emisor, r.pago_referencia);
  return (
    <EntityCard
      onClick={r.procesado ? undefined : onRegistrar}
      etiqueta={r.procesado ? undefined : `Registrar la devolución a ${r.titular_nombre}`}
      leading={<IconTile icon={ICONO_SECCION.reembolsos} tone={r.procesado ? "success" : "warning"} />}
      title={r.titular_nombre}
      subtitle={
        r.procesado
          ? `${detalleDevuelto}${r.reembolso_referencia ? ` · ref. ${r.reembolso_referencia}` : ""}`
          : `${r.paquete_titulo} · ${pagoResumen}`
      }
      lineasSubtitulo={2}
      adorno={<Monto usd={r.monto_usd} moneda={r.pago_moneda === "USD" ? "USD" : undefined} size="sm" align="right" />}
      badge={
        r.procesado ? (
          <TonoBadge tono="exito">Devuelto</TonoBadge>
        ) : (
          <TonoBadge tono="pendiente">
            {esCanceladoPorAgencia(r) ? "Cancelado por la agencia" : "Por devolver"}
          </TonoBadge>
        )
      }
      meta={`${r.codigo} · ${personasTexto(r.cantidad_personas)}`}
    />
  );
}

function TarjetaReembolsoPaquete({
  reembolso: r,
  agencia,
  onRegistrar,
}: {
  reembolso: ReembolsoPaquete;
  agencia: string | null | undefined;
  onRegistrar(): void;
}) {
  const whatsapp = enlaceWhatsAppPaquete(r, agencia);
  const pagoSinVerificar = Boolean(r.pago_metodo) && r.pago_estado !== "APROBADO";
  const moneda = r.pago_moneda === "USD" ? "USD" : undefined;
  const pagoResumen = comoPagoDatos(r.pago_metodo, r.pago_banco_emisor, r.pago_referencia);

  return (
    <article className="rounded-xl bg-card p-5 shadow-card">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <IconTile icon={ICONO_SECCION.reembolsos} tone={r.procesado ? "success" : "warning"} className="hidden lg:inline-flex" />
        <dl className="grid flex-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Dato etiqueta="Cancelada">
            <span className="block">{fechaCorta(r.cancelada_at)}</span>
            <span className="block text-[13px] text-muted-foreground">
              {esCanceladoPorAgencia(r) ? "por la agencia (100 %)" : "por el cliente (95 %)"}
            </span>
          </Dato>
          <Dato etiqueta="Reserva">
            <span className="block font-mono text-[13px] text-foreground">{r.codigo}</span>
            <span className="block text-[13px] text-muted-foreground">{personasTexto(r.cantidad_personas)}</span>
          </Dato>
          <Dato etiqueta="Titular">
            <span className="block font-medium">{r.titular_nombre}</span>
            {r.titular_cedula && (
              <span className="block text-[13px] text-muted-foreground">C.I. {formatCedula(r.titular_cedula)}</span>
            )}
            {r.titular_telefono ? (
              whatsapp ? (
                <a
                  href={whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-0.5 inline-flex items-center gap-1 text-[13px] font-medium text-info-text underline-offset-4 hover:underline focus-visible:underline"
                  aria-label={`Escribir por WhatsApp a ${r.titular_nombre} (${formatTelefono(r.titular_telefono)})`}
                >
                  <WhatsappLogo className="size-3.5" aria-hidden />
                  {formatTelefono(r.titular_telefono)}
                </a>
              ) : (
                <span className="block text-[13px] text-muted-foreground">{r.titular_telefono}</span>
              )
            ) : (
              <span className="block text-[13px] text-muted-foreground">Sin teléfono</span>
            )}
          </Dato>
          <Dato etiqueta="Paquete y salida">
            <span className="block">{r.paquete_titulo}</span>
            <span className="block text-[13px] text-muted-foreground tabular-nums">{fechaCorta(r.fecha_inicio)}</span>
          </Dato>
          <Dato etiqueta={r.procesado ? "Devuelto" : "Monto a devolver"}>
            <Monto usd={r.monto_usd} moneda={moneda} size="sm" />
          </Dato>
          <Dato etiqueta="Cómo pagó">
            <span className="block">{pagoResumen}</span>
            {pagoSinVerificar && (
              <TonoBadge tono="pendiente" className="mt-1">
                Pago sin verificar
              </TonoBadge>
            )}
          </Dato>
          {r.motivo_cancelacion && (
            <div className="md:col-span-2">
              <Dato etiqueta="Motivo">
                <span className="block text-muted-foreground">{r.motivo_cancelacion}</span>
              </Dato>
            </div>
          )}
          {r.procesado && (
            <div className="md:col-span-2">
              <Dato etiqueta="Devolución">
                <span className="block">
                  {r.procesado_at ? `El ${fechaCorta(r.procesado_at)} por ` : "Por "}
                  {r.reembolso_metodo ? etiquetaMetodoPago(r.reembolso_metodo) : "método sin registrar"}
                  {r.reembolso_referencia ? ` (ref. ${r.reembolso_referencia})` : ""}
                </span>
                {r.reembolso_nota && <span className="block text-[13px] text-muted-foreground">{r.reembolso_nota}</span>}
              </Dato>
            </div>
          )}
        </dl>
        {!r.procesado && (
          <Button variant="outline" size="lg" className="shrink-0 self-start" onClick={onRegistrar}>
            Registrar devolución
          </Button>
        )}
      </div>
    </article>
  );
}

function RegistrarDevolucionPaqueteDialog({
  reembolso: r,
  whatsapp,
  open,
  onOpenChange,
  onRegistrado,
}: {
  reembolso: ReembolsoPaquete;
  whatsapp: string | null;
  open: boolean;
  onOpenChange(open: boolean): void;
  onRegistrado(): void;
}) {
  const [enviando, setEnviando] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(abierto) => !enviando && onOpenChange(abierto)}>
      {open && (
        <FormularioDevolucionPaquete
          key={r.reserva_id}
          reembolso={r}
          whatsapp={whatsapp}
          enviando={enviando}
          setEnviando={setEnviando}
          onCancelar={() => onOpenChange(false)}
          onHecho={() => {
            onOpenChange(false);
            onRegistrado();
          }}
        />
      )}
    </Dialog>
  );
}

function FormularioDevolucionPaquete({
  reembolso: r,
  whatsapp,
  enviando,
  setEnviando,
  onCancelar,
  onHecho,
}: {
  reembolso: ReembolsoPaquete;
  whatsapp: string | null;
  enviando: boolean;
  setEnviando(v: boolean): void;
  onCancelar(): void;
  onHecho(): void;
}) {
  const uid = useId();
  const tasa = useTasaBCV();
  const enviandoRef = useRef(false);
  const metodoInicial: MetodoReembolso =
    r.pago_metodo && (METODOS_DEVOLUCION as string[]).includes(r.pago_metodo)
      ? (r.pago_metodo as MetodoReembolso)
      : "PAGO_MOVIL";
  const [metodo, setMetodo] = useState<MetodoReembolso>(metodoInicial);
  const [referencia, setReferencia] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [errorReferencia, setErrorReferencia] = useState<string | null>(null);

  const enDolares = r.pago_moneda === "USD" || metodo === "ZELLE";
  const montoTexto = enDolares
    ? formatUsd(r.monto_usd)
    : tasa
      ? `${formatBs(usdABs(r.monto_usd, tasa.tasa))} (${formatUsd(r.monto_usd)} a la tasa BCV de hoy)`
      : `${formatUsd(r.monto_usd)} en bolívares a la tasa BCV de hoy`;
  const pagoSinVerificar = Boolean(r.pago_metodo) && r.pago_estado !== "APROBADO";
  const pagoResumen = comoPagoDatos(r.pago_metodo, r.pago_banco_emisor, r.pago_referencia);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando || enviandoRef.current) return;
    setError(null);
    setErrorReferencia(null);
    if (metodo !== "EFECTIVO" && referencia.replace(/[^A-Za-z0-9]/g, "").length < 4) {
      setErrorReferencia("Escribe la referencia de la devolución (mínimo 4 caracteres).");
      document.getElementById(`${uid}-referencia`)?.focus();
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    try {
      const res = await requireOnline(() =>
        registrarReembolsoPaquete({
          reservaId: r.reserva_id,
          metodo,
          referencia,
          nota,
        })
      )();
      if (!res.success) {
        if (res.campo === "referencia") {
          setErrorReferencia(res.error);
          document.getElementById(`${uid}-referencia`)?.focus();
        } else {
          setError(res.error);
        }
        return;
      }
      if (res.data.ya_procesado) {
        avisarInfo("Esta devolución ya estaba registrada.");
      } else {
        avisarExito("Devolución registrada. Le avisamos al cliente.");
      }
      setEnviando(false);
      onHecho();
    } catch (err) {
      setError(humanizeError(err, "registrar la devolución"));
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  return (
    <DialogContent showCloseButton={!enviando}>
      <form onSubmit={enviar} noValidate className="grid gap-5">
        <DialogHeader>
          <DialogTitle>Registrar devolución</DialogTitle>
          <DialogDescription>
            Devuelve <strong className="font-semibold text-foreground">{montoTexto}</strong> a {r.titular_nombre}.
          </DialogDescription>
        </DialogHeader>

        <dl className="grid gap-1 rounded-md bg-surface p-4 text-[15px]">
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Pagó con</dt>
            <dd className="text-foreground">{pagoResumen}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-muted-foreground">Reserva</dt>
            <dd className="text-foreground">
              {r.codigo} · {r.paquete_titulo} ({personasTexto(r.cantidad_personas)})
            </dd>
          </div>
          {r.titular_telefono && (
            <div className="flex gap-2">
              <dt className="text-muted-foreground">Teléfono</dt>
              <dd className="text-foreground tabular-nums">
                {whatsapp ? (
                  <a
                    href={whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1 font-medium text-info-text underline-offset-4 hover:underline focus-visible:underline"
                    aria-label={`Escribir por WhatsApp a ${r.titular_nombre} (${formatTelefono(r.titular_telefono)})`}
                  >
                    <WhatsappLogo className="size-4" aria-hidden />
                    {formatTelefono(r.titular_telefono)}
                  </a>
                ) : (
                  formatTelefono(r.titular_telefono)
                )}
              </dd>
            </div>
          )}
        </dl>

        {pagoSinVerificar && (
          <Alert variant="warning">
            <WarningCircle weight="fill" aria-hidden />
            <AlertDescription>Este pago no está verificado. Confirma en tu banco que el dinero llegó.</AlertDescription>
          </Alert>
        )}

        <div className="grid gap-2">
          <p className="text-[13px] font-medium text-foreground" id={`${uid}-metodo`}>
            ¿Cómo lo devolviste?
          </p>
          <GrupoOpciones etiqueta="¿Cómo lo devolviste?" className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {METODOS_DEVOLUCION.map((m) => (
              <OpcionTile
                key={m}
                seleccionado={metodo === m}
                disabled={enviando}
                icono={ICONO_METODO[m]}
                titulo={METODO_PAGO[m]}
                className="p-3"
                onSelect={() => {
                  setMetodo(m);
                  setErrorReferencia(null);
                }}
              />
            ))}
          </GrupoOpciones>
        </div>

        <Campo
          id={`${uid}-referencia`}
          label="Referencia de la devolución"
          opcional={metodo === "EFECTIVO"}
          value={referencia}
          enterKeyHint="next"
          inputMode={metodo === "ZELLE" ? "text" : "numeric"}
          placeholder={metodo === "EFECTIVO" ? "Ej. recibo 0012" : "Ej. 98765432"}
          disabled={enviando}
          maxLength={60}
          error={errorReferencia}
          onChange={(v) => {
            setReferencia(v);
            if (errorReferencia) setErrorReferencia(null);
          }}
        />

        <div className="grid content-start gap-2">
          <Label htmlFor={`${uid}-nota`}>Nota (opcional)</Label>
          <Textarea
            id={`${uid}-nota`}
            value={nota}
            rows={2}
            maxLength={500}
            disabled={enviando}
            placeholder="Ej. Se devolvió a la cuenta del titular del pago."
            onChange={(e) => setNota(e.target.value)}
          />
        </div>

        {error && <AvisoError>{error}</AvisoError>}

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={onCancelar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" size="lg" disabled={enviando} aria-busy={enviando || undefined}>
            {enviando && <Spinner size="sm" aria-hidden />}
            {enviando ? "Registrando…" : "Registrar devolución"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
