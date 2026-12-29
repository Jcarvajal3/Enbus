"use client";

// ─── Checkout web de paquetes turísticos (3 pasos sobre FlujoPagina) ─────────
// 1. Viajeros (personas, titular, acompañantes opcionales, notas) → `reservarPaqueteWeb` (aparta 30 min)
// 2. Pago (`CuentaRegresiva` + `PagoPasajero` sin taquilla) → `checkoutPaqueteWeb` (idempotente)
// 3. Listo (código PAQ-XXXXXXXX, "Pago en verificación", link a `/cuenta/paquetes/[id]`, `PopupOpinion`)

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon, EyeIcon } from "@phosphor-icons/react";
import { BarraFlujo, FlujoPagina, usePasoEnUrl, useSalidaProtegida, type AccionBarraFlujo } from "@/components/flujo";
import { formatDestinoPaquete } from "@/components/paquetes/helpers";
import { CuentaRegresiva } from "@/components/pasajero/compra-boleto/cuenta-regresiva";
import { totalEnVivo, totalParaBarra } from "@/components/pasajero/compra-boleto/resumen-viaje";
import { ArmazonFlujoSitio } from "@/components/pasajero/flujo-sitio";
import { PopupOpinion } from "@/components/pasajero/opinion/popup-opinion";
import { ID_FORM_PAGO_PASAJERO, PagoPasajero, type EstadoBarraPago } from "@/components/pasajero/pago";
import { buttonVariants } from "@/components/ui/button";
import {
  checkoutPaqueteWeb,
  liberarReservaPaqueteWeb,
  reservarPaqueteWeb,
} from "@/app/(sitio)/comprar/paquete/acciones";
import type { TasaRef } from "@/lib/dinero";
import { humanizeError } from "@/lib/errores";
import { formatFechaCalendario, hoyVE } from "@/lib/fechas";
import type { PasajeroFrecuente } from "@/lib/pasajero/frecuentes";
import type { SalidaPublicaParaCompra } from "@/lib/pasajero/paquetes";
import type { DatosPagoPasajero } from "@/lib/pasajero/pagos-comun";
import {
  RUTAS_PASAJERO,
  urlComprarPaquete,
  urlIngresar,
  urlPaquete,
  urlReservaPaquete,
} from "@/lib/pasajero/rutas";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import { normalizarCedula } from "@/lib/ve";
import { PasoListoPaquete } from "./paso-listo";
import {
  ID_FORM_VIAJEROS_PAQUETE,
  PasoViajeros,
  validarAcompanantes,
  validarTitular,
  type DatosTitular,
} from "./paso-viajeros";
import { SalidaNoDisponiblePaquete } from "./salida-no-disponible";
import {
  ETIQUETAS_PASOS_PAQUETE,
  PASOS_COMPRA_PAQUETE,
  PASOS_VISIBLES_PAQUETE,
  TITULOS_PASO_PAQUETE,
  nuevoIdOperacion,
  type AcompananteEntrada,
  type CompradorPaquete,
  type PasoCompraPaquete,
  type ResultadoAccion,
  type ResultadoCheckoutPaquete,
  type ResumenReservaPaquete,
} from "./tipos";

const ESTADO_BARRA_INICIAL: EstadoBarraPago = {
  modo: "ninguno",
  etiqueta: "Elige cómo pagar",
  subiendo: false,
  deshabilitado: true,
};

type Fallo = Extract<ResultadoAccion<unknown>, { success: false }>;

function ajustarAcompanantes(prev: AcompananteEntrada[], cantidadPersonas: number): AcompananteEntrada[] {
  const deseados = Math.max(0, cantidadPersonas - 1);
  if (prev.length === deseados) return prev;
  if (prev.length > deseados) return prev.slice(0, deseados);
  const extra = Array.from({ length: deseados - prev.length }, () => ({ nombre: "", cedula: "" }));
  return [...prev, ...extra];
}

export interface ModoVistaPreviaPaquete {
  correo: string | null;
  destinoPanel: string;
}

export function CompraPaquete({
  info,
  personasIniciales,
  tasa,
  comprador,
  frecuentes = [],
  modoVistaPrevia = null,
}: {
  info: SalidaPublicaParaCompra;
  personasIniciales: number;
  tasa: TasaRef | null;
  comprador: CompradorPaquete;
  frecuentes?: PasajeroFrecuente[];
  modoVistaPrevia?: ModoVistaPreviaPaquete | null;
}) {
  const router = useRouter();
  const esVistaPrevia = modoVistaPrevia !== null;
  const maxPersonas = Math.max(
    1,
    Math.min(info.salida.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA)
  );

  // ── Estado del flujo ───────────────────────────────────────────────────────
  const [frecuentesLista, setFrecuentesLista] = useState<PasajeroFrecuente[]>(frecuentes);
  const [personas, setPersonas] = useState<number>(() =>
    Math.min(Math.max(1, personasIniciales), maxPersonas)
  );
  const [titular, setTitular] = useState<DatosTitular>(() => ({
    nombre: comprador.nombre.trim(),
    cedula: comprador.cedula?.trim() ?? "",
    telefono: comprador.telefono?.trim() ?? "",
  }));
  const [acompanantes, setAcompanantes] = useState<AcompananteEntrada[]>(() =>
    ajustarAcompanantes([], Math.min(Math.max(1, personasIniciales), maxPersonas))
  );
  const [notas, setNotas] = useState("");
  const [intentadoViajeros, setIntentadoViajeros] = useState(false);
  const [errorViajeros, setErrorViajeros] = useState<string | null>(null);

  const [perfilOk, setPerfilOk] = useState(comprador.perfilCompleto);
  const [pidiendoPerfil, setPidiendoPerfil] = useState(false);

  const [reserva, setReserva] = useState<ResumenReservaPaquete | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [claveIdempotencia, setClaveIdempotencia] = useState(() => nuevoIdOperacion());
  const [checkout, setCheckout] = useState<ResultadoCheckoutPaquete | null>(null);
  const [errorPago, setErrorPago] = useState<string | null>(null);
  const [barraPago, setBarraPago] = useState<EstadoBarraPago>(ESTADO_BARRA_INICIAL);

  const [noDisponible, setNoDisponible] = useState(false);
  const [enCurso, setEnCurso] = useState(false);
  const enCursoRef = useRef(false);

  // ── Paso en la URL ─────────────────────────────────────────────────────────
  const esAccesible = useCallback(
    (p: PasoCompraPaquete) => {
      if (checkout) return p === "listo";
      if (p === "viajeros") return true;
      if (p === "pago") return reserva !== null;
      return false;
    },
    [checkout, reserva]
  );

  const url = usePasoEnUrl(PASOS_COMPRA_PAQUETE, { esAccesible });
  const paso = url.paso;
  const irAPaso = url.ir;

  const salidaProtegida = useSalidaProtegida({
    activo: reserva !== null && checkout === null,
    bloqueado: enCurso,
  });

  // ── Liberar reserva al desmontar sin pagar ─────────────────────────────────
  const estadoVivo = useRef({ reserva, checkout });
  const liberadaRef = useRef(false);
  useEffect(() => {
    estadoVivo.current = { reserva, checkout };
  });

  useEffect(
    () => () => {
      const v = estadoVivo.current;
      if (v.reserva && !v.checkout && !liberadaRef.current) {
        liberadaRef.current = true;
        void liberarReservaPaqueteWeb(v.reserva.reservaId).catch(() => undefined);
      }
    },
    []
  );

  // ── Helpers ────────────────────────────────────────────────────────────────
  const ejecutar = useCallback(async (fn: () => Promise<void>) => {
    if (enCursoRef.current) return;
    enCursoRef.current = true;
    setEnCurso(true);
    try {
      await fn();
    } finally {
      enCursoRef.current = false;
      setEnCurso(false);
    }
  }, []);

  const actualizarOffset = useCallback((serverNow: string | null | undefined) => {
    const t = serverNow ? Date.parse(serverNow) : NaN;
    if (!Number.isNaN(t)) setOffsetMs(t - Date.now());
  }, []);

  const manejarErrorComun = useCallback(
    (r: Fallo): boolean => {
      if (r.codigo === "EB_NO_AUTENTICADO") {
        window.location.assign(urlIngresar(urlComprarPaquete(info.salida.id, personas)));
        return true;
      }
      if (r.codigo === "EB_SALIDA_NO_DISPONIBLE" || r.codigo === "EB_PAQUETE_NO_DISPONIBLE") {
        setNoDisponible(true);
        return true;
      }
      return false;
    },
    [info.salida.id, personas]
  );

  const soltarReservaActual = useCallback(async (mensaje?: string) => {
    const actual = estadoVivo.current.reserva;
    if (actual && !liberadaRef.current) {
      liberadaRef.current = true;
      try {
        await liberarReservaPaqueteWeb(actual.reservaId);
      } catch {
        // Si falla, el cron libera los cupos al vencer.
      }
    }
    setReserva(null);
    setErrorPago(null);
    setClaveIdempotencia(nuevoIdOperacion());
    if (mensaje) setErrorViajeros(mensaje);
    irAPaso("viajeros", { reemplazar: true });
  }, [irAPaso]);

  // ── Cambios de formulario (Paso 1) ─────────────────────────────────────────
  const cambiarPersonas = (n: number) => {
    const limpio = Math.min(Math.max(1, n), maxPersonas);
    setPersonas(limpio);
    setAcompanantes((prev) => ajustarAcompanantes(prev, limpio));
  };

  const cambiarTitular = (campo: keyof DatosTitular, valor: string) => {
    setTitular((prev) => ({ ...prev, [campo]: valor }));
  };

  const cambiarAcompanante = (indice: number, campo: keyof AcompananteEntrada, valor: string) => {
    setAcompanantes((prev) =>
      prev.map((item, i) => (i === indice ? { ...item, [campo]: valor } : item))
    );
  };

  const agregarFrecuente = useCallback((nuevo: PasajeroFrecuente) => {
    const norm = normalizarCedula(nuevo.cedula);
    setFrecuentesLista((prev) => [
      nuevo,
      ...prev.filter((x) => x.id !== nuevo.id && (!norm || normalizarCedula(x.cedula) !== norm)),
    ]);
  }, []);

  // ── Paso 1 → Paso 2: Reservar cupos ────────────────────────────────────────
  const realizarReserva = useCallback(
    () =>
      ejecutar(async () => {
        if (esVistaPrevia) return;
        setErrorViajeros(null);
        try {
          const r = await reservarPaqueteWeb({
            salidaId: info.salida.id,
            cantidadPersonas: personas,
            titularNombre: titular.nombre,
            titularCedula: titular.cedula,
            titularTelefono: titular.telefono,
            acompanantes,
            notas: notas.trim() || null,
          });
          if (!r.success) {
            if (manejarErrorComun(r)) return;
            setErrorViajeros(r.error);
            return;
          }
          liberadaRef.current = false;
          actualizarOffset(r.data.serverNow);
          setClaveIdempotencia(nuevoIdOperacion());
          setErrorPago(null);
          flushSync(() => {
            setReserva(r.data);
          });
          irAPaso("pago");
        } catch (err) {
          setErrorViajeros(humanizeError(err, "apartar tus cupos"));
        }
      }),
    [
      acompanantes,
      actualizarOffset,
      ejecutar,
      esVistaPrevia,
      info.salida.id,
      irAPaso,
      manejarErrorComun,
      notas,
      personas,
      titular,
    ]
  );

  const enviarViajeros = () => {
    if (enCursoRef.current || esVistaPrevia) return;
    setIntentadoViajeros(true);
    setErrorViajeros(null);

    const errTitular = validarTitular(titular);
    const errAcomp = validarAcompanantes(acompanantes);
    if (Object.keys(errTitular).length > 0 || Object.keys(errAcomp).length > 0) {
      return;
    }

    if (!perfilOk) {
      setPidiendoPerfil(true);
      return;
    }

    void realizarReserva();
  };

  const alCompletarPerfil = () => {
    setPerfilOk(true);
    setPidiendoPerfil(false);
    void realizarReserva();
  };

  // ── Paso 2 → Paso 3: Reportar pago digital ─────────────────────────────────
  const enviarPago = (datos: DatosPagoPasajero) =>
    ejecutar(async () => {
      if (!reserva) {
        await soltarReservaActual("Tu reserva ya no está activa. Vuelve a apartar tus cupos.");
        return;
      }
      setErrorPago(null);
      try {
        const r = await checkoutPaqueteWeb({
          reservaId: reserva.reservaId,
          metodoPagoId: datos.metodoPagoId,
          numeroReferencia: datos.numeroReferencia,
          fechaTransaccion: datos.fechaTransaccion,
          bancoEmisor: datos.bancoEmisor,
          montoDeclarado: datos.montoDeclarado,
          comprobantePath: datos.comprobantePath ?? null,
          idempotencyKey: claveIdempotencia,
        });

        if (r.success) {
          liberadaRef.current = true;
          salidaProtegida.permitirSalida();
          flushSync(() => {
            setCheckout(r.data);
          });
          irAPaso("listo", { reemplazar: true });
          return;
        }

        if (manejarErrorComun(r)) return;
        if (r.codigo === "EB_RESERVA_VENCIDA" || r.codigo === "EB_ESTADO_CAMBIO") {
          liberadaRef.current = true;
          setReserva(null);
          setErrorViajeros(r.error);
          irAPaso("viajeros", { reemplazar: true });
          return;
        }
        setErrorPago(r.error);
      } catch (err) {
        setErrorPago(humanizeError(err, "reportar tu pago"));
      }
    });

  // ── Cuenta regresiva vencida ───────────────────────────────────────────────
  const alVencerRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    alVencerRef.current = () => {
      if (enCursoRef.current) {
        window.setTimeout(() => alVencerRef.current(), 2000);
        return;
      }
      if (estadoVivo.current.checkout) return;
      liberadaRef.current = true;
      setReserva(null);
      setErrorViajeros("Tu reserva venció y los cupos se liberaron. Vuelve a reservar tus cupos.");
      irAPaso("viajeros", { reemplazar: true });
    };
  });
  const alVencer = useCallback(() => alVencerRef.current(), []);

  // ── Botón Atrás ────────────────────────────────────────────────────────────
  const urlVolverCatalogo = info.paquete.slug ? urlPaquete(info.paquete.slug) : RUTAS_PASAJERO.paquetes;

  const atras = () => {
    if (enCurso) return;
    if (paso === "pago") {
      void ejecutar(async () => {
        await soltarReservaActual();
      });
      return;
    }
    router.push(urlVolverCatalogo);
  };

  // ── Derivados para la barra ────────────────────────────────────────────────
  const tasaActiva: TasaRef | null =
    reserva && reserva.tasaBcv > 0
      ? { tasa: reserva.tasaBcv, fecha: reserva.tasaBcvFecha || tasa?.fecha || hoyVE() }
      : tasa;
  const totalUsd = reserva ? reserva.totalUsd : personas * info.precio_efectivo_usd;
  const totalBs = reserva ? reserva.totalBs : null;
  const total = totalEnVivo(totalUsd, totalBs, tasaActiva);
  const personasResumen = reserva ? reserva.cantidadPersonas : personas;
  const destinoTexto = formatDestinoPaquete(info.paquete.ciudad_destino, info.paquete.estado_destino);
  const resumenBarra = `${personasResumen} ${personasResumen === 1 ? "persona" : "personas"} · ${destinoTexto}`;
  const totalBarra = totalParaBarra(total);

  let principal: AccionBarraFlujo;
  let secundaria: { etiqueta: string; onClick: () => void } | undefined;

  if (paso === "listo" && checkout && reserva) {
    principal = {
      etiqueta: "Ver mi reserva",
      onClick: () => router.push(urlReservaPaquete(checkout.reservaId || reserva.reservaId)),
    };
    secundaria = {
      etiqueta: "Explorar más paquetes",
      onClick: () => router.push(RUTAS_PASAJERO.paquetes),
    };
  } else if (paso === "viajeros") {
    if (modoVistaPrevia) {
      principal = {
        etiqueta: "Vista previa (solo lectura)",
        deshabilitado: true,
      };
      secundaria = {
        etiqueta: "Volver al panel",
        onClick: () => router.push(modoVistaPrevia.destinoPanel),
      };
    } else {
      principal = {
        etiqueta: "Continuar al pago",
        flecha: true,
        etiquetaCargando: "Apartando cupos…",
        type: "submit",
        form: ID_FORM_VIAJEROS_PAQUETE,
        deshabilitado: pidiendoPerfil,
        cargando: enCurso,
      };
    }
  } else if (barraPago.modo === "reportar") {
    principal = {
      etiqueta: barraPago.etiqueta,
      etiquetaCargando: barraPago.subiendo ? "Subiendo capture…" : "Enviando…",
      type: "submit",
      form: ID_FORM_PAGO_PASAJERO,
      cargando: enCurso || barraPago.subiendo,
      deshabilitado: barraPago.deshabilitado,
    };
  } else {
    principal = { etiqueta: barraPago.etiqueta, deshabilitado: true };
  }

  const indicePaso = PASOS_VISIBLES_PAQUETE.indexOf(
    paso as (typeof PASOS_VISIBLES_PAQUETE)[number]
  );

  if (noDisponible) {
    return (
      <>
        {salidaProtegida.dialogo}
        <SalidaNoDisponiblePaquete titulo={info.paquete.titulo} slug={info.paquete.slug} />
      </>
    );
  }

  const descripcion = (
    <>
      <span className="font-semibold text-foreground">{info.paquete.titulo}</span>
      <span className="tabular-nums"> · {formatFechaCalendario(info.salida.fecha_inicio)}</span>
    </>
  );

  return (
    <ArmazonFlujoSitio>
      {salidaProtegida.dialogo}
      <FlujoPagina
        titulo={TITULOS_PASO_PAQUETE[paso]}
        paso={indicePaso >= 0 ? indicePaso + 1 : undefined}
        total={indicePaso >= 0 ? PASOS_VISIBLES_PAQUETE.length : undefined}
        etiquetas={ETIQUETAS_PASOS_PAQUETE}
        onAtras={paso === "listo" ? undefined : atras}
        atrasEtiqueta={paso === "pago" ? "Volver a editar viajeros" : "Volver al paquete"}
        descripcion={descripcion}
        tituloOculto={paso === "listo"}
        barra={
          <BarraFlujo
            resumen={resumenBarra}
            total={totalBarra}
            principal={principal}
            secundaria={secundaria}
          />
        }
      >
        {modoVistaPrevia && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning-light px-4 py-3.5 text-warning-deep sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <EyeIcon aria-hidden weight="bold" className="mt-0.5 size-5 shrink-0 text-warning-text" />
              <div className="min-w-0 text-[14px] leading-snug">
                <p className="font-semibold">
                  Modo vista previa · Estás viendo la experiencia del pasajero con tu cuenta de panel
                </p>
                <p className="mt-0.5 text-[13px] opacity-90">
                  {modoVistaPrevia.correo
                    ? `Sesión actual: ${modoVistaPrevia.correo}. Las reservas están deshabilitadas en vista previa.`
                    : "Las reservas están deshabilitadas en vista previa."}
                </p>
              </div>
            </div>
            <Link
              href={modoVistaPrevia.destinoPanel}
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "shrink-0 bg-card text-foreground",
              })}
            >
              <ArrowLeftIcon aria-hidden weight="bold" />
              Volver al panel
            </Link>
          </div>
        )}

        {reserva && paso === "pago" && reserva.reservaExpiraAt && (
          <CuentaRegresiva
            expiraAt={reserva.reservaExpiraAt}
            offsetMs={offsetMs}
            onVence={alVencer}
          />
        )}

        {paso === "viajeros" && (
          <PasoViajeros
            info={info}
            personas={personas}
            maxPersonas={maxPersonas}
            onCambiarPersonas={cambiarPersonas}
            titular={titular}
            onCambiarTitular={cambiarTitular}
            acompanantes={acompanantes}
            onCambiarAcompanante={cambiarAcompanante}
            notas={notas}
            onCambiarNotas={setNotas}
            intentado={intentadoViajeros}
            errorGeneral={errorViajeros}
            bloqueado={enCurso || esVistaPrevia}
            pidiendoPerfil={pidiendoPerfil && !perfilOk && !esVistaPrevia}
            cedulaInicial={comprador.cedula}
            telefonoInicial={comprador.telefono}
            onPerfilListo={alCompletarPerfil}
            onSubmit={enviarViajeros}
            frecuentes={frecuentesLista}
            onFrecuenteGuardado={agregarFrecuente}
            deshabilitarGuardarFrecuente={esVistaPrevia}
          />
        )}

        {paso === "pago" && reserva && (
          <PagoPasajero
            metodos={info.metodos_pago}
            totalUsd={reserva.totalUsd}
            tasa={tasaActiva}
            totalBs={reserva.totalBs}
            permitirTaquilla={false}
            enviando={enCurso}
            error={errorPago}
            onEnviar={enviarPago}
            onBarra={setBarraPago}
          />
        )}

        {paso === "listo" && reserva && checkout && (
          <>
            <PasoListoPaquete info={info} reserva={reserva} checkout={checkout} />
            <PopupOpinion tipo="paquete" referenciaId={checkout.reservaId || reserva.reservaId} activo />
          </>
        )}
      </FlujoPagina>
    </ArmazonFlujoSitio>
  );
}
