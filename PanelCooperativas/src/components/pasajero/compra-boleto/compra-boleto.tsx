"use client";

// ─── Compra de boletos (versión web de la app del pasajero) ──────────────────
// Con sesión: Asientos → Pasajeros → Pago → Listo.
// Sin sesión: Asientos → Pasajeros → Cuenta (registro/ingreso) → Pago → Listo.
// El paso vive en `?paso=` (atrás del navegador = paso anterior). Quien entra sin cuenta elige
// sus asientos e indica quién viaja primero; al llegar a "Cuenta" se crea la cuenta (o ingresa)
// con nombre y cédula ya prellenados, se apartan los asientos 30 min, se guardan los pasajeros y
// pasa directo a pagar.
//
// Las reglas viven en la base de datos; aquí se orquestan las RPC (por server actions):
//   1. `fn_reservar_asientos`  aparta 30 min con un `compra_id` por intento (guardado por viaje en
//      sessionStorage: recargar o volver de Google no pierde la compra ni duplica la reserva).
//   2. `fn_asignar_pasajeros`  nombre y cédula de quien viaja en cada asiento.
//   3. `fn_checkout_boletos`   reporta el pago, atómico e idempotente (clave estable por intento).
//   4. `fn_liberar_reserva`    al abandonar sin pagar (mejor esfuerzo; si falla, el cron la libera).
// Equivalente de EnBusApp/src/hooks/useCheckoutBoletos.ts y app/boletos/buscar.tsx.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EyeIcon } from "@phosphor-icons/react";
import {
  PASAJERO_VACIO,
  etiquetaAsientos,
  mensajeAsientosTomados,
  pasajeroParaGuardar,
  pasajeroValido,
  type DatosPasajero,
} from "@/components/boletos/venta/tipos";
import { BarraFlujo, FlujoPagina, usePasoEnUrl, useSalidaProtegida, type AccionBarraFlujo } from "@/components/flujo";
import { IconTile } from "@/components/icon-tile";
import { ArmazonFlujoSitio } from "@/components/pasajero/flujo-sitio";
import { PopupOpinion } from "@/components/pasajero/opinion/popup-opinion";
import { ID_FORM_PAGO_PASAJERO, type EstadoBarraPago } from "@/components/pasajero/pago";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { formatCiudad } from "@/lib/ciudades";
import { humanizeError } from "@/lib/errores";
import { telefonoValido } from "@/lib/ve";
import { fechaVE, hoyVE } from "@/lib/fechas";
import type { TasaRef } from "@/lib/dinero";
import type { DatosPagoPasajero, MetodoPagoPasajero } from "@/lib/pasajero/pagos-comun";
import { RUTAS_PASAJERO, urlComprarBoleto, urlIngresar, urlViajes } from "@/lib/pasajero/rutas";
import type { ViajePublico } from "@/lib/pasajero/viajes";
import { createClient } from "@/lib/supabase/client";
import {
  asignarPasajeros,
  liberarReserva,
  prepararCompraAutenticada,
  reportarPago,
  reservarAsientos,
  sugerenciasPasajeros,
} from "@/app/(sitio)/comprar/boleto/acciones";
import {
  borrarCompra,
  borrarListo,
  guardarCompra,
  guardarListo,
  leerCompra,
  leerListo,
} from "./almacen";
import type { AvisoFlujo } from "./aviso-compra";
import { CuentaRegresiva } from "./cuenta-regresiva";
import { PasoAsientos } from "./paso-asientos";
import {
  ID_FORM_CREAR_CUENTA,
  PasoCuenta,
  type EstadoBarraCuenta,
  type ModoCuenta,
} from "./paso-cuenta";
import { PasoListo } from "./paso-listo";
import { ID_FORM_PASAJEROS, PasoPasajeros } from "./paso-pasajeros";
import { PasoPago, type TasaCambiada } from "./paso-pago";
import { descripcionViaje, totalEnVivo, totalParaBarra } from "./resumen-viaje";
import { SalidaNoDisponible } from "./salida-no-disponible";
import {
  ETIQUETAS_PASOS,
  ETIQUETAS_PASOS_INVITADO,
  MAX_ASIENTOS,
  PASOS_COMPRA,
  PASOS_VISIBLES,
  PASOS_VISIBLES_INVITADO,
  TITULOS_PASO,
  asientosDelError,
  nuevoId,
  ordenarAsientos,
  type PasoCompra,
  type ResultadoAccion,
  type ResultadoCompra,
  type ResumenCompra,
  type SugerenciaPasajero,
} from "./tipos";
import { useAsientosOcupados } from "./use-asientos-ocupados";
import s from "./compra.module.css";

/** Datos del perfil de quien compra (ya validados por el servidor). */
export interface Comprador {
  nombre: string;
  cedula: string | null;
  telefono: string | null;
  perfilCompleto: boolean;
}

type Fallo = Extract<ResultadoAccion<unknown>, { success: false }>;

const ASIENTO_URL_RE = /^[1-9][0-9]{0,2}$/;

function Esqueleto() {
  return (
    <div role="status" aria-live="polite" className={s.contenido}>
      <span className="sr-only">Preparando tu compra…</span>
      <div className={`${s.esqueleto} ${s.esqueletoTitulo}`} aria-hidden />
      <div className={`${s.esqueleto} ${s.esqueletoResumen}`} aria-hidden />
      <div className={`${s.esqueleto} ${s.esqueletoMapa}`} aria-hidden />
    </div>
  );
}

/** Estado inicial de la barra de pago: aún no hay método elegido. */
const ESTADO_BARRA_INICIAL: EstadoBarraPago = { modo: "ninguno", etiqueta: "Elige cómo pagar", subiendo: false, deshabilitado: true };

const ESTADO_BARRA_CUENTA_INICIAL: EstadoBarraCuenta = {
  modo: "submit",
  idForm: ID_FORM_CREAR_CUENTA,
  etiqueta: "Crear cuenta y continuar",
  etiquetaCargando: "Creando tu cuenta…",
  flecha: true,
  cargando: false,
  deshabilitado: false,
};

/** En la web no se pide el teléfono de cada pasajero: si el que trae el perfil no es válido, no se usa. */
function sinTelefonoInvalido(datos: DatosPasajero): DatosPasajero {
  return datos.telefono && !telefonoValido(datos.telefono) ? { ...datos, telefono: "" } : datos;
}

/** Lee `?asientos=14,15` (respaldo al confirmar correo en otra pestaña) y filtra valores válidos. */
function leerAsientosDeUrl(totalAsientos: number): string[] {
  try {
    const crudo = new URLSearchParams(window.location.search).get("asientos");
    if (!crudo) return [];
    const vistos = new Set<string>();
    for (const parte of crudo.split(",")) {
      const a = parte.trim();
      if (!ASIENTO_URL_RE.test(a) || Number(a) > totalAsientos) continue;
      vistos.add(a);
      if (vistos.size >= MAX_ASIENTOS) break;
    }
    return ordenarAsientos([...vistos]);
  } catch {
    return [];
  }
}

/** Quita `?asientos=` de la barra de direcciones una vez restaurados. */
function limpiarAsientosDeUrl() {
  try {
    const u = new URL(window.location.href);
    if (!u.searchParams.has("asientos")) return;
    u.searchParams.delete("asientos");
    window.history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
  } catch {
    /* nada */
  }
}

/** Datos de una cuenta del panel que inspecciona el flujo del pasajero en modo vista previa. */
export interface ModoVistaPrevia {
  correo: string | null;
  destinoPanel: string;
}

export function CompraBoleto({
  viaje,
  metodos,
  tasa,
  comprador,
  ocupadosIniciales = null,
  modoVistaPrevia = null,
}: {
  viaje: ViajePublico;
  metodos: MetodoPagoPasajero[];
  tasa: TasaRef | null;
  /** null si aún no ha iniciado sesión: se pide cuenta en el paso previo al pago. */
  comprador: Comprador | null;
  ocupadosIniciales?: string[] | null;
  modoVistaPrevia?: ModoVistaPrevia | null;
}) {
  const router = useRouter();
  const [cambiandoCuenta, setCambiandoCuenta] = useState(false);

  // ── Estado de la compra ────────────────────────────────────────────────────
  const [fase, setFase] = useState<"iniciando" | "lista">("iniciando");
  const [inicioSinSesion] = useState(() => comprador === null);
  const [compradorActual, setCompradorActual] = useState<Comprador | null>(comprador);
  const [metodosActuales, setMetodosActuales] = useState<MetodoPagoPasajero[]>(metodos);
  const [compraId, setCompraId] = useState<string | null>(null);
  /** Clave de idempotencia del intento de pago: se reutiliza en reintentos y se renueva con la compra. */
  const [clave, setClave] = useState("");
  const [reserva, setReserva] = useState<ResumenCompra | null>(null);
  const [offsetMs, setOffsetMs] = useState(0);
  const [seleccion, setSeleccion] = useState<string[]>([]);
  const [pasajeros, setPasajeros] = useState<Record<string, DatosPasajero>>({});
  const [pasajerosGuardados, setPasajerosGuardados] = useState(false);
  const [pendienteReservar, setPendienteReservar] = useState(false);
  const [resultado, setResultado] = useState<ResultadoCompra | null>(null);
  const [noDisponible, setNoDisponible] = useState(false);
  const [aviso, setAviso] = useState<AvisoFlujo | null>(null);
  const [perfilOk, setPerfilOk] = useState(comprador?.perfilCompleto ?? false);
  const [pidiendoPerfil, setPidiendoPerfil] = useState(false);
  const [modoCuenta, setModoCuenta] = useState<ModoCuenta>("crear");
  const [cuentaPanel, setCuentaPanel] = useState<{ correo: string | null } | null>(null);
  const [errorCuenta, setErrorCuenta] = useState<string | null>(null);
  const [intentoPasajeros, setIntentoPasajeros] = useState(false);
  const [focoToken, setFocoToken] = useState(0);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [errorPasajeros, setErrorPasajeros] = useState<string | null>(null);
  const [sugerencias, setSugerencias] = useState<SugerenciaPasajero[]>([]);
  const [tasaActual, setTasaActual] = useState<TasaRef | null>(tasa);
  const [totalBsServidor, setTotalBsServidor] = useState<number | null>(null);
  const [tasaCambio, setTasaCambio] = useState<{ aviso: TasaCambiada; datos: DatosPagoPasajero } | null>(null);
  const [errorPago, setErrorPago] = useState<string | null>(null);
  const [enCurso, setEnCurso] = useState(false);
  const enCursoRef = useRef(false);
  /** Qué botón debe dibujar la barra en el paso de pago (lo informa `PagoPasajero`). */
  const [barraPago, setBarraPago] = useState<EstadoBarraPago>(ESTADO_BARRA_INICIAL);
  /** Qué botón debe dibujar la barra en el paso de cuenta (lo informa `PasoCuenta`). */
  const [barraCuenta, setBarraCuenta] = useState<EstadoBarraCuenta>(ESTADO_BARRA_CUENTA_INICIAL);

  const reservados = useMemo(
    () =>
      reserva
        ? ordenarAsientos(reserva.boletos.filter((b) => b.estado === "RESERVADO").map((b) => b.asiento))
        : [],
    [reserva]
  );

  /** Asientos que se muestran en "¿Quién viaja?" (los apartados si hay reserva, o los elegidos si es invitado). */
  const asientosPasajeros = useMemo(
    () => (reserva ? reservados : ordenarAsientos(seleccion)),
    [reserva, reservados, seleccion]
  );

  // ── Paso en la URL ─────────────────────────────────────────────────────────
  const esAccesible = useCallback(
    (p: PasoCompra) => {
      if (fase === "iniciando") return true;
      // Con la compra terminada ningún paso se redirige solo: lo ordena `mostrarListo` / el reinicio.
      if (resultado) return true;
      if (p === "asientos") return true;
      if (p === "pasajeros") return reserva !== null || seleccion.length > 0;
      if (p === "cuenta") {
        if (reserva !== null && pasajerosGuardados) return false;
        return seleccion.length > 0 && seleccion.every((a) => pasajeroValido(pasajeros[a]));
      }
      if (p === "pago") return !modoVistaPrevia && compradorActual !== null && reserva !== null && pasajerosGuardados;
      return false;
    },
    [fase, resultado, reserva, seleccion, pasajeros, pasajerosGuardados, compradorActual, modoVistaPrevia]
  );
  const url = usePasoEnUrl(PASOS_COMPRA, { esAccesible });
  const paso = url.paso;
  const irAPaso = url.ir;

  const hayDatosPasajeros = useMemo(
    () => Object.values(pasajeros).some((p) => p.nombre.trim() !== "" || p.cedula.trim() !== ""),
    [pasajeros]
  );
  const salida = useSalidaProtegida({
    activo: !modoVistaPrevia && (reserva !== null || hayDatosPasajeros) && resultado === null,
    bloqueado: enCurso,
  });

  const asientosActivos = fase === "lista" && paso === "asientos" && !noDisponible && resultado === null;
  const lecturaOcupados = useAsientosOcupados(viaje.id, asientosActivos, ocupadosIniciales);
  const recargarOcupados = lecturaOcupados.recargar;
  // Los asientos que esta misma compra tiene apartados no cuentan como ocupados para quien compra.
  const ocupadosMapa = useMemo(() => {
    const ocupados = lecturaOcupados.ocupados;
    if (!ocupados) return null;
    return new Set([...ocupados].filter((a) => !reservados.includes(a)));
  }, [lecturaOcupados.ocupados, reservados]);

  // ── Refs para limpiar al salir ─────────────────────────────────────────────
  const vivo = useRef({ compraId, reserva, resultado, seleccion, pasajeros });
  const reservadosRef = useRef<string[]>([]);
  const liberadaRef = useRef(false);
  useEffect(() => {
    vivo.current = { compraId, reserva, resultado, seleccion, pasajeros };
    reservadosRef.current = reservados;
  });

  // Al desmontar (navegar a otra página) sin pagar ni apartar para taquilla: suelta los asientos.
  // Recargar la pestaña no pasa por aquí: la compra se retoma con lo guardado en sessionStorage.
  useEffect(
    () => () => {
      const v = vivo.current;
      if (v.compraId && v.reserva && !v.resultado && !liberadaRef.current) {
        void liberarReserva(v.compraId).catch(() => undefined);
      }
    },
    []
  );

  // ── Utilidades de estado ───────────────────────────────────────────────────
  const actualizarOffset = useCallback((serverNow: string | null | undefined) => {
    const t = serverNow ? Date.parse(serverNow) : NaN;
    if (!Number.isNaN(t)) setOffsetMs(t - Date.now());
  }, []);

  /** Guarda la respuesta de `fn_reservar_asientos` y deja listos los datos de cada asiento. */
  const aplicarReserva = useCallback(
    (r: ResumenCompra) => {
      const nuevos = ordenarAsientos(r.boletos.filter((b) => b.estado === "RESERVADO").map((b) => b.asiento));
      const previos = reservadosRef.current;
      const igual = previos.length === nuevos.length && previos.every((a, i) => a === nuevos[i]);
      setReserva(r);
      actualizarOffset(r.serverNow);
      setPasajerosGuardados((p) => p && igual);
      setPasajeros((prev) => Object.fromEntries(nuevos.map((a) => [a, prev[a] ?? PASAJERO_VACIO])));
      if (r.tasa) setTasaActual({ tasa: r.tasa, fecha: r.tasaFecha ?? tasa?.fecha ?? hoyVE() });
      setTotalBsServidor(r.totalBs);
      liberadaRef.current = false;
    },
    [actualizarOffset, tasa?.fecha]
  );

  /** Empieza una compra nueva (otro `compra_id` y otra clave) volviendo al mapa. */
  const reiniciarCompra = useCallback(
    (nuevoAviso: AvisoFlujo | null) => {
      setCompraId(nuevoId());
      setClave(nuevoId());
      setReserva(null);
      setPasajerosGuardados(false);
      setPendienteReservar(false);
      setTasaCambio(null);
      setErrorPago(null);
      setErrorPasajeros(null);
      setErrorCuenta(null);
      setMarcados([]);
      setIntentoPasajeros(false);
      setPidiendoPerfil(false);
      setAviso(nuevoAviso);
      irAPaso("asientos", { reemplazar: true });
      void recargarOcupados();
    },
    [irAPaso, recargarOcupados]
  );

  /** Vuelve a una compra en blanco (tras terminar, o al volver atrás desde la confirmación). */
  const reiniciarTodo = useCallback(() => {
    borrarListo(viaje.id);
    borrarCompra(viaje.id);
    setResultado(null);
    setSeleccion([]);
    setPasajeros({});
    liberadaRef.current = false;
    reiniciarCompra(null);
  }, [viaje.id, reiniciarCompra]);

  /**
   * Muestra la pantalla final. El resultado se confirma antes de cambiar el paso de la URL: con el
   * orden contrario, un primer pintado con "listo" y sin resultado haría volver al mapa.
   */
  const mostrarListo = useCallback(
    (res: ResultadoCompra) => {
      flushSync(() => {
        setResultado(res);
        setErrorPago(null);
        setTasaCambio(null);
      });
      irAPaso("listo", { reemplazar: true });
    },
    [irAPaso]
  );

  /** La compra terminó: guarda el resultado para la pantalla final y limpia la compra en curso. */
  const terminar = useCallback(
    (modo: ResultadoCompra["modo"], resumen: ResumenCompra | null) => {
      const res: ResultadoCompra = { modo, resumen, offsetMs };
      guardarListo(viaje.id, res);
      borrarCompra(viaje.id);
      salida.permitirSalida();
      mostrarListo(res);
    },
    [offsetMs, viaje.id, salida, mostrarListo]
  );

  /** Errores que valen para cualquier paso. true = ya manejado. */
  const errorComun = useCallback(
    (r: Fallo): boolean => {
      if (r.codigo === "EB_NO_AUTENTICADO") {
        const v = vivo.current;
        if (v.seleccion.length > 0 && v.seleccion.every((a) => pasajeroValido(v.pasajeros[a]))) {
          flushSync(() => {
            setCompradorActual(null);
            setPerfilOk(false);
            setCuentaPanel(null);
            setErrorCuenta(r.error);
          });
          irAPaso("cuenta", { reemplazar: true });
          return true;
        }
        window.location.assign(urlIngresar(urlComprarBoleto(viaje.id)));
        return true;
      }
      if (r.codigo === "EB_VIAJE_NO_DISPONIBLE") {
        setNoDisponible(true);
        return true;
      }
      return false;
    },
    [irAPaso, viaje.id]
  );

  /** La reserva venció o ya no existe: se suelta lo local y se vuelve al mapa. */
  const reservaPerdida = useCallback(
    (texto: string) => {
      liberadaRef.current = true;
      reiniciarCompra({ tono: "error", texto });
    },
    [reiniciarCompra]
  );

  /** Algún asiento lo tomó otra persona: vuelve al mapa marcándolo. */
  const asientosTomados = useCallback(
    (tomados: string[]) => {
      setSeleccion((prev) => prev.filter((a) => !tomados.includes(a)));
      setAviso({ tono: "error", texto: mensajeAsientosTomados(tomados) });
      irAPaso("asientos", { reemplazar: true });
      void recargarOcupados();
    },
    [irAPaso, recargarOcupados]
  );

  // Sin nada escrito todavía, el primer asiento ya trae los datos de quien compra (casi siempre viaja).
  // Se cambia con un toque en "Soy yo" o escribiendo encima.
  const autollenarYo = useCallback((asientos: string[], datosComprador: Comprador | null) => {
    if (!datosComprador || asientos.length === 0 || !datosComprador.cedula || datosComprador.nombre.trim().length < 3) {
      return;
    }
    const yoDatos = sinTelefonoInvalido({
      nombre: datosComprador.nombre.trim(),
      cedula: datosComprador.cedula,
      telefono: datosComprador.telefono ?? "",
    });
    setPasajeros((prev) => {
      const vacios = asientos.every((a) => !prev[a]?.nombre.trim() && !prev[a]?.cedula.trim());
      return vacios ? { ...prev, [asientos[0]]: yoDatos } : prev;
    });
  }, []);

  /**
   * Con la sesión de pasajero (y perfil completo) ya activa, aparta los asientos elegidos y
   * guarda los pasajeros que ya se habían escrito en el paso anterior, pasando directo a pagar.
   */
  const reservarYAsignar = useCallback(
    async (
      idCompra: string,
      asientosElegidos: string[],
      datosPasajeros: Record<string, DatosPasajero>,
      datosComprador: Comprador
    ) => {
      setAviso(null);
      setErrorCuenta(null);
      const r = await reservarAsientos({ compraId: idCompra, viajeId: viaje.id, asientos: asientosElegidos });
      if (!r.success) {
        if (errorComun(r)) return;
        if (r.codigo === "EB_ASIENTO_OCUPADO") {
          setPendienteReservar(false);
          asientosTomados(asientosDelError(r.detalle));
          return;
        }
        if (r.codigo === "EB_PAGO_YA_REGISTRADO") {
          terminar("verificacion", null);
          return;
        }
        setErrorCuenta(r.error);
        return;
      }

      const apartados = ordenarAsientos(r.data.boletos.filter((b) => b.estado === "RESERVADO").map((b) => b.asiento));
      flushSync(() => {
        aplicarReserva(r.data);
        setSeleccion(apartados);
      });

      if (apartados.length === 0 || apartados.some((a) => !pasajeroValido(datosPasajeros[a]))) {
        flushSync(() => {
          setPendienteReservar(false);
        });
        autollenarYo(apartados, datosComprador);
        irAPaso("pasajeros", { reemplazar: true });
        return;
      }

      const rp = await asignarPasajeros({
        compraId: idCompra,
        pasajeros: apartados.map((a) => pasajeroParaGuardar(a, datosPasajeros[a] ?? PASAJERO_VACIO)),
      });
      if (!rp.success) {
        if (errorComun(rp)) return;
        if (rp.codigo === "EB_DATOS_PASAJERO") {
          flushSync(() => {
            setMarcados(asientosDelError(rp.detalle));
            setIntentoPasajeros(true);
            setErrorPasajeros(rp.error);
            setFocoToken((t) => t + 1);
            setPendienteReservar(false);
          });
          irAPaso("pasajeros", { reemplazar: true });
          return;
        }
        if (rp.codigo === "EB_ESTADO_CAMBIO" || rp.codigo === "EB_SIN_PERMISO") {
          reservaPerdida("Tus asientos ya no están apartados. Elígelos de nuevo para continuar.");
          return;
        }
        setErrorCuenta(rp.error);
        return;
      }

      flushSync(() => {
        actualizarOffset(rp.data.serverNow);
        setMarcados([]);
        setPasajerosGuardados(true);
        setPendienteReservar(false);
      });
      irAPaso("pago", { reemplazar: true });
    },
    [
      viaje.id,
      errorComun,
      asientosTomados,
      terminar,
      aplicarReserva,
      autollenarYo,
      irAPaso,
      reservaPerdida,
      actualizarOffset,
    ]
  );

  // ── Restaurar al entrar (recarga, o volver de Google / confirmación) ───────
  useEffect(() => {
    let cancelado = false;
    async function restaurar() {
      // sessionStorage solo existe en el navegador: se lee después de montar.
      await Promise.resolve();
      if (cancelado) return;

      const enListo = new URLSearchParams(window.location.search).get("paso") === "listo";
      const listo = enListo ? leerListo(viaje.id) : null;
      if (listo) {
        setResultado(listo);
        setOffsetMs(listo.offsetMs ?? 0);
        setFase("lista");
        return;
      }
      borrarListo(viaje.id);

      const asientosUrl = leerAsientosDeUrl(viaje.asientosTotales);
      limpiarAsientosDeUrl();

      const guardada = leerCompra(viaje.id);

      // Invitado (sin sesión): solo restaura su borrador local (asientos + pasajeros).
      if (!comprador) {
        if (guardada) {
          setCompraId(guardada.compraId);
          setClave(guardada.clave);
          setSeleccion(guardada.seleccion.length > 0 ? guardada.seleccion : asientosUrl);
          setPasajeros(guardada.pasajeros);
          setPendienteReservar(guardada.pendienteReservar);
        } else {
          setCompraId(nuevoId());
          setClave(nuevoId());
          if (asientosUrl.length > 0) setSeleccion(asientosUrl);
        }
        setFase("lista");
        return;
      }

      // Con sesión: ¿volvía de autenticarse (Google o correo) con asientos y pasajeros pendientes?
      if (guardada && guardada.asientos.length === 0 && (guardada.pendienteReservar || asientosUrl.length > 0)) {
        const elegidos = guardada.seleccion.length > 0 ? guardada.seleccion : asientosUrl;
        setCompraId(guardada.compraId);
        setClave(guardada.clave);
        setSeleccion(elegidos);
        setPasajeros(guardada.pasajeros);

        if (elegidos.length > 0 && !comprador.perfilCompleto) {
          // Faltan cédula o teléfono (p. ej. alta nueva con Google): se piden en el paso de cuenta.
          setPendienteReservar(true);
          if (elegidos.every((a) => pasajeroValido(guardada.pasajeros[a]))) {
            irAPaso("cuenta", { reemplazar: true });
          } else {
            setPidiendoPerfil(true);
            irAPaso("asientos", { reemplazar: true });
          }
          setFase("lista");
          return;
        }

        if (elegidos.length > 0) {
          try {
            await reservarYAsignar(guardada.compraId, elegidos, guardada.pasajeros, comprador);
          } catch (err) {
            if (!cancelado) setErrorCuenta(humanizeError(err, "apartar tus asientos"));
          }
          if (!cancelado) setFase("lista");
          return;
        }
      }

      // Confirmación de correo abierta en otra pestaña (sin sessionStorage, pero con `?asientos=…`).
      if (!guardada && asientosUrl.length > 0) {
        const idNuevo = nuevoId();
        setCompraId(idNuevo);
        setClave(nuevoId());
        setSeleccion(asientosUrl);

        if (!comprador.perfilCompleto) {
          setPidiendoPerfil(true);
          irAPaso("asientos", { reemplazar: true });
          setFase("lista");
          return;
        }

        try {
          await reservarYAsignar(idNuevo, asientosUrl, {}, comprador);
        } catch (err) {
          if (!cancelado) setAviso({ tono: "error", texto: humanizeError(err, "apartar tus asientos") });
        }
        if (!cancelado) setFase("lista");
        return;
      }

      if (!guardada) {
        setCompraId(nuevoId());
        setClave(nuevoId());
        setFase("lista");
        return;
      }

      setCompraId(guardada.compraId);
      setClave(guardada.clave);
      setPasajeros(guardada.pasajeros);
      if (guardada.asientos.length === 0) {
        if (guardada.seleccion.length > 0) setSeleccion(guardada.seleccion);
        setFase("lista");
        return;
      }

      // Había asientos apartados: se confirman con el servidor (repetir la reserva es seguro).
      try {
        const r = await reservarAsientos({ compraId: guardada.compraId, viajeId: viaje.id, asientos: guardada.asientos });
        if (cancelado) return;
        if (r.success) {
          aplicarReserva(r.data);
          setSeleccion(guardada.asientos);
          setPasajerosGuardados(guardada.pasajerosGuardados);
        } else if (r.codigo === "EB_PAGO_YA_REGISTRADO") {
          const res: ResultadoCompra = { modo: "verificacion", resumen: null };
          guardarListo(viaje.id, res);
          borrarCompra(viaje.id);
          setFase("lista");
          mostrarListo(res);
          return;
        } else if (r.codigo === "EB_VIAJE_NO_DISPONIBLE") {
          setNoDisponible(true);
        } else if (r.codigo === "EB_NO_AUTENTICADO") {
          window.location.assign(urlIngresar(urlComprarBoleto(viaje.id)));
          return;
        } else {
          // Los asientos ya no están (vencieron o los tomaron): compra nueva con un aviso claro.
          const tomados = asientosDelError(r.detalle);
          setSeleccion(guardada.asientos.filter((a) => !tomados.includes(a)));
          setCompraId(nuevoId());
          setClave(nuevoId());
          setAviso({
            tono: "error",
            texto: tomados.length > 0 ? mensajeAsientosTomados(tomados) : "Tu reserva anterior ya no está vigente. Elige tus asientos de nuevo.",
          });
        }
      } catch (err) {
        if (cancelado) return;
        setAviso({ tono: "error", texto: humanizeError(err, "recuperar tu compra") });
      }
      setFase("lista");
    }
    void restaurar();
    return () => {
      cancelado = true;
    };
    // Solo al montar (o cambiar de viaje).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viaje.id]);

  // Guarda lo avanzado para sobrevivir a una recarga o al ir a Google.
  useEffect(() => {
    if (fase !== "lista" || !compraId || resultado) return;
    guardarCompra(viaje.id, {
      compraId,
      clave,
      asientos: reservados,
      seleccion,
      pasajeros,
      pasajerosGuardados,
      pendienteReservar,
    });
  }, [fase, compraId, clave, reservados, seleccion, pasajeros, pasajerosGuardados, pendienteReservar, resultado, viaje.id]);

  // Con la compra terminada, cualquier otro paso en la URL (atrás del navegador) empieza de cero.
  useEffect(() => {
    if (fase !== "lista" || !resultado || paso === "listo") return;
    const id = window.setTimeout(reiniciarTodo, 0);
    return () => window.clearTimeout(id);
  }, [fase, resultado, paso, reiniciarTodo]);

  // Las sugerencias de pasajeros anteriores se leen una vez, cuando ya hay sesión de pasajero.
  const sugerenciasPedidas = useRef(false);
  useEffect(() => {
    if (paso !== "pasajeros" || !compradorActual || sugerenciasPedidas.current) return;
    sugerenciasPedidas.current = true;
    sugerenciasPasajeros()
      .then((r) => {
        if (r.success) setSugerencias(r.data);
      })
      .catch(() => undefined);
  }, [paso, compradorActual]);

  // ── Acciones ───────────────────────────────────────────────────────────────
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

  const reservar = (asientos: string[], compradorParaAutollenar: Comprador | null = compradorActual) =>
    ejecutar(async () => {
      if (!compraId || modoVistaPrevia) return;
      setAviso(null);
      try {
        const r = await reservarAsientos({ compraId, viajeId: viaje.id, asientos });
        if (!r.success) {
          if (errorComun(r)) return;
          if (r.codigo === "EB_ASIENTO_OCUPADO") {
            asientosTomados(asientosDelError(r.detalle));
            return;
          }
          if (r.codigo === "EB_PAGO_YA_REGISTRADO") {
            terminar("verificacion", null);
            return;
          }
          setAviso({ tono: "error", texto: r.error });
          return;
        }
        const apartados = ordenarAsientos(r.data.boletos.filter((b) => b.estado === "RESERVADO").map((b) => b.asiento));
        flushSync(() => {
          aplicarReserva(r.data);
          setSeleccion(apartados);
        });
        autollenarYo(apartados, compradorParaAutollenar);
        irAPaso("pasajeros");
      } catch (err) {
        setAviso({ tono: "error", texto: humanizeError(err, "apartar tus asientos") });
      }
    });

  const continuarAsientos = () => {
    if (enCursoRef.current || seleccion.length === 0) return;
    // Sin sesión: no apartamos todavía, avanzamos directo a indicar quién viaja.
    if (!compradorActual) {
      const ordenados = ordenarAsientos(seleccion);
      setAviso(null);
      setErrorPasajeros(null);
      setIntentoPasajeros(false);
      flushSync(() => {
        setSeleccion(ordenados);
        setPasajeros((prev) => Object.fromEntries(ordenados.map((a) => [a, prev[a] ?? PASAJERO_VACIO])));
      });
      irAPaso("pasajeros");
      return;
    }
    // Con sesión pero sin cédula y teléfono en el perfil: se piden en línea antes de apartar.
    if (!perfilOk) {
      setPidiendoPerfil(true);
      return;
    }
    void reservar(seleccion);
  };

  const alCompletarPerfil = () => {
    setPerfilOk(true);
    setPidiendoPerfil(false);
    if (seleccion.length === 0) return;
    void (async () => {
      let compradorFresco = compradorActual;
      try {
        const ctx = await prepararCompraAutenticada(viaje.id);
        if (ctx.success && ctx.data.estado === "pasajero") {
          compradorFresco = ctx.data.comprador;
          setCompradorActual(ctx.data.comprador);
          setMetodosActuales(ctx.data.metodos);
          if (ctx.data.tasa) setTasaActual(ctx.data.tasa);
        }
      } catch {
        /* seguimos con la reserva usando la sesión ya actualizada */
      }
      void reservar(seleccion, compradorFresco);
    })();
  };

  const editarPasajero = (asiento: string, campo: keyof DatosPasajero, valor: string) => {
    setPasajeros((prev) => ({ ...prev, [asiento]: { ...(prev[asiento] ?? PASAJERO_VACIO), [campo]: valor } }));
    setMarcados((prev) => prev.filter((a) => a !== asiento));
  };
  const rellenarPasajero = (asiento: string, datos: DatosPasajero) => {
    setPasajeros((prev) => ({ ...prev, [asiento]: sinTelefonoInvalido(datos) }));
    setMarcados((prev) => prev.filter((a) => a !== asiento));
  };

  const enviarPasajeros = () =>
    ejecutar(async () => {
      if (!compraId) return;
      setIntentoPasajeros(true);
      setErrorPasajeros(null);
      if (asientosPasajeros.length === 0) {
        if (reserva) reservaPerdida("Tu reserva ya no tiene asientos apartados. Elígelos de nuevo.");
        else irAPaso("asientos", { reemplazar: true });
        return;
      }
      if (asientosPasajeros.some((a) => !pasajeroValido(pasajeros[a]))) {
        setFocoToken((t) => t + 1);
        return;
      }

      // Invitado (o sesión sin perfil completo): pasamos al registro / ingreso antes de apartar y pagar.
      if (!compradorActual || !perfilOk) {
        flushSync(() => {
          setPendienteReservar(true);
          setErrorCuenta(null);
        });
        irAPaso("cuenta");
        return;
      }

      // Con sesión y perfil completo pero aún sin reserva (p. ej. volvió atrás antes de apartar).
      if (!reserva) {
        try {
          await reservarYAsignar(compraId, asientosPasajeros, pasajeros, compradorActual);
        } catch (err) {
          setErrorPasajeros(humanizeError(err, "apartar tus asientos"));
        }
        return;
      }

      try {
        const r = await asignarPasajeros({
          compraId,
          pasajeros: reservados.map((a) => pasajeroParaGuardar(a, pasajeros[a] ?? PASAJERO_VACIO)),
        });
        if (!r.success) {
          if (errorComun(r)) return;
          if (r.codigo === "EB_DATOS_PASAJERO") {
            setMarcados(asientosDelError(r.detalle));
            setErrorPasajeros(r.error);
            setFocoToken((t) => t + 1);
            return;
          }
          if (r.codigo === "EB_ESTADO_CAMBIO" || r.codigo === "EB_SIN_PERMISO") {
            reservaPerdida("Tus asientos ya no están apartados. Elígelos de nuevo para continuar.");
            return;
          }
          setErrorPasajeros(r.error);
          return;
        }
        flushSync(() => {
          actualizarOffset(r.data.serverNow);
          setMarcados([]);
          setPasajerosGuardados(true);
        });
        irAPaso("pago");
      } catch (err) {
        setErrorPasajeros(humanizeError(err, "guardar los datos de los pasajeros"));
      }
    });

  /**
   * Tras crear cuenta, iniciar sesión o completar perfil en el paso "Cuenta":
   * valida el perfil en servidor, carga los métodos de pago de la cooperativa, aparta los asientos
   * y guarda los pasajeros para pasar directo al pago.
   */
  const continuarTrasAutenticar = () =>
    ejecutar(async () => {
      if (!compraId || modoVistaPrevia) return;
      setErrorCuenta(null);
      try {
        const ctx = await prepararCompraAutenticada(viaje.id);
        if (!ctx.success) {
          if (ctx.codigo === "EB_VIAJE_NO_DISPONIBLE") {
            setNoDisponible(true);
            return;
          }
          setErrorCuenta(ctx.error);
          return;
        }

        if (ctx.data.estado === "cuenta_panel") {
          setCuentaPanel({ correo: ctx.data.correo });
          setCompradorActual(null);
          setPerfilOk(false);
          return;
        }

        const { comprador: nuevoComprador, metodos: nuevosMetodos, tasa: nuevaTasa } = ctx.data;
        flushSync(() => {
          setCuentaPanel(null);
          setCompradorActual(nuevoComprador);
          setPerfilOk(nuevoComprador.perfilCompleto);
          setMetodosActuales(nuevosMetodos);
          if (nuevaTasa) setTasaActual(nuevaTasa);
        });

        // Si falta cédula o teléfono (p. ej. duplicado en el alta o cuenta previa sin completar),
        // nos quedamos en el paso de cuenta pidiendo solo esos datos.
        if (!nuevoComprador.perfilCompleto) return;

        await reservarYAsignar(compraId, ordenarAsientos(seleccion), pasajeros, nuevoComprador);
      } catch (err) {
        setErrorCuenta(humanizeError(err, "continuar con tu compra"));
      }
    });

  const salirCuentaPanel = async () => {
    try {
      await createClient().auth.signOut({ scope: "local" });
    } finally {
      setCuentaPanel(null);
      setCompradorActual(null);
      setPerfilOk(false);
      setMetodosActuales([]);
      setErrorCuenta(null);
    }
  };

  const cambiarACuentaPasajero = async () => {
    if (cambiandoCuenta) return;
    setCambiandoCuenta(true);
    salida.permitirSalida();
    try {
      await createClient().auth.signOut({ scope: "local" });
    } finally {
      window.location.reload();
    }
  };

  /** Guarda el borrador con `pendienteReservar` antes de salir hacia Google o mostrar aviso de correo. */
  const prepararSalidaAuth = () => {
    if (compraId) {
      guardarCompra(viaje.id, {
        compraId,
        clave,
        asientos: reservados,
        seleccion,
        pasajeros,
        pasajerosGuardados,
        pendienteReservar: true,
      });
    }
    setPendienteReservar(true);
    salida.permitirSalida();
  };

  const enviarPago = (datos: DatosPagoPasajero, tasaEsperada: number | null) =>
    ejecutar(async () => {
      if (!compraId) return;
      setErrorPago(null);
      if (reservados.length === 0) {
        reservaPerdida("Tu reserva ya no tiene asientos apartados. Elígelos de nuevo.");
        return;
      }
      try {
        const r = await reportarPago({
          compraId,
          viajeId: viaje.id,
          asientos: reservados,
          metodoPagoId: datos.metodoPagoId,
          numeroReferencia: datos.numeroReferencia,
          fechaTransaccion: datos.fechaTransaccion,
          bancoEmisor: datos.bancoEmisor,
          montoDeclarado: datos.montoDeclarado,
          comprobantePath: datos.comprobantePath ?? null,
          tasaEsperada,
          claveIdempotencia: clave,
        });
        if (r.success) {
          actualizarOffset(r.data.serverNow);
          terminar("verificacion", r.data);
          return;
        }
        if (errorComun(r)) return;
        switch (r.codigo) {
          case "EB_TASA_CAMBIO": {
            const nueva = Number(r.detalle?.tasa);
            const totalBs = Number(r.detalle?.total_bs);
            if (!(nueva > 0) || !(totalBs > 0)) {
              setErrorPago(r.error);
              return;
            }
            const totalUsd = Number(r.detalle?.total_usd);
            const fecha = typeof r.detalle?.tasa_fecha === "string" ? r.detalle.tasa_fecha : (tasaActual?.fecha ?? hoyVE());
            setTasaActual({ tasa: nueva, fecha });
            setTotalBsServidor(totalBs);
            setTasaCambio({
              aviso: { totalBs, totalUsd: totalUsd > 0 ? totalUsd : null, tasa: nueva, tasaFecha: fecha },
              datos,
            });
            return;
          }
          case "EB_ASIENTO_OCUPADO":
            asientosTomados(asientosDelError(r.detalle));
            return;
          case "EB_DATOS_PASAJERO":
            setMarcados(asientosDelError(r.detalle));
            setIntentoPasajeros(true);
            setErrorPasajeros(r.error);
            setFocoToken((t) => t + 1);
            irAPaso("pasajeros", { reemplazar: true });
            return;
          case "EB_PAGO_YA_REGISTRADO":
            terminar("verificacion", null);
            return;
          case "EB_ESTADO_CAMBIO":
            reservaPerdida("Tus asientos ya no están apartados. Elígelos de nuevo para continuar.");
            return;
          default:
            setErrorPago(r.error);
        }
      } catch (err) {
        // La clave de idempotencia se conserva: reintentar no duplica el pago.
        setErrorPago(humanizeError(err, "reportar tu pago"));
      }
    });

  const apartarEnTaquilla = () => {
    if (enCursoRef.current || !reserva) return;
    terminar("taquilla", reserva);
  };

  /** Suelta la reserva en el servidor y borra lo guardado; no lanza. */
  const soltarReserva = useCallback(async () => {
    const id = compraId;
    if (reserva && id) {
      liberadaRef.current = true;
      try {
        await liberarReserva(id);
      } catch {
        /* si falla, el cron la libera al vencer */
      }
    }
    borrarCompra(viaje.id);
  }, [compraId, reserva, viaje.id]);

  const urlBusqueda = urlViajes({ origen: viaje.origen, destino: viaje.destino, fecha: fechaVE(viaje.salida) });

  const cancelarCompra = () =>
    salida.confirmarSalida(() => {
      void (async () => {
        enCursoRef.current = true;
        setEnCurso(true);
        await soltarReserva();
        salida.permitirSalida();
        router.push(urlBusqueda);
      })();
    });

  const alVencerRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    alVencerRef.current = () => {
      // Si hay una petición en curso (p. ej. reportando el pago) se espera su respuesta.
      if (enCursoRef.current) {
        window.setTimeout(() => alVencerRef.current(), 2000);
        return;
      }
      if (vivo.current.resultado) return;
      reservaPerdida("Tu reserva venció y soltamos los asientos. Elígelos de nuevo para continuar.");
    };
  });
  const alVencer = useCallback(() => alVencerRef.current(), []);

  const atras = () => {
    if (enCurso) return;
    if (paso === "asientos") salida.confirmarSalida(() => router.push(urlBusqueda));
    else if (paso === "pago") irAPaso("pasajeros", { reemplazar: true });
    else url.anterior();
  };

  // ── Derivados para mostrar ─────────────────────────────────────────────────
  const asientosResumen = ordenarAsientos(paso === "asientos" || !reserva ? seleccion : reservados);
  const totalUsd =
    paso === "asientos" || !reserva ? seleccion.length * viaje.precioUsd : (reserva.totalUsd ?? reservados.length * viaje.precioUsd);
  const totalBs = paso !== "asientos" && reserva ? totalBsServidor : null;
  const total = asientosResumen.length > 0 ? totalEnVivo(totalUsd, totalBs, tasaActual) : null;
  const expiraAt = reserva && !resultado ? reserva.reservaExpiraAt : null;

  const yo: DatosPasajero | null =
    compradorActual?.cedula && compradorActual.nombre.trim().length >= 3
      ? { nombre: compradorActual.nombre.trim(), cedula: compradorActual.cedula, telefono: compradorActual.telefono ?? "" }
      : null;

  const primerPasajero: DatosPasajero | null =
    asientosResumen.length > 0 ? (pasajeros[asientosResumen[0]] ?? null) : null;

  // ── Barra: "ASIENTO 20 · MÉRIDA → BARINAS" + total destacado + la acción del paso ──
  const resumenBarra: ReactNode =
    total && asientosResumen.length > 0
      ? `${etiquetaAsientos(asientosResumen)} · ${formatCiudad(viaje.origen)} → ${formatCiudad(viaje.destino)}`
      : paso === "asientos"
        ? "Toca un asiento libre"
        : undefined;
  const totalBarra = total && asientosResumen.length > 0 ? totalParaBarra(total) : undefined;

  let principal: AccionBarraFlujo;
  let secundaria: { etiqueta: string; onClick: () => void } | undefined;
  if (paso === "listo") {
    principal = {
      etiqueta: "Ver mis boletos",
      onClick: () => {
        borrarListo(viaje.id);
        router.push(RUTAS_PASAJERO.misBoletos);
      },
    };
    secundaria = { etiqueta: "Otra compra", onClick: reiniciarTodo };
  } else if (paso === "asientos") {
    principal = {
      etiqueta: "Continuar",
      flecha: true,
      etiquetaCargando: "Apartando asientos…",
      onClick: continuarAsientos,
      deshabilitado: seleccion.length === 0 || pidiendoPerfil,
      cargando: enCurso,
    };
  } else if (paso === "pasajeros") {
    principal = {
      etiqueta: "Continuar",
      flecha: true,
      etiquetaCargando: "Guardando…",
      type: "submit",
      form: ID_FORM_PASAJEROS,
      cargando: enCurso,
    };
  } else if (paso === "cuenta") {
    if (modoVistaPrevia) {
      principal = {
        etiqueta: "Cambiar a cuenta de pasajero",
        etiquetaCargando: "Cerrando sesión…",
        onClick: () => void cambiarACuentaPasajero(),
        cargando: cambiandoCuenta,
        deshabilitado: cambiandoCuenta,
      };
    } else {
      principal = {
        etiqueta: barraCuenta.etiqueta,
        etiquetaCargando: barraCuenta.etiquetaCargando,
        flecha: barraCuenta.flecha,
        type: barraCuenta.modo === "submit" ? "submit" : "button",
        form: barraCuenta.modo === "submit" ? barraCuenta.idForm : undefined,
        onClick: barraCuenta.modo === "accion" ? barraCuenta.onClick : undefined,
        cargando: barraCuenta.cargando || enCurso,
        deshabilitado: barraCuenta.deshabilitado || enCurso,
      };
    }
  } else if (barraPago.modo === "taquilla") {
    principal = {
      etiqueta: barraPago.etiqueta,
      etiquetaCargando: "Apartando…",
      onClick: apartarEnTaquilla,
      cargando: enCurso,
    };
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

  const tituloCuenta = modoVistaPrevia
    ? "Modo vista previa"
    : cuentaPanel
      ? "Usa una cuenta de pasajero"
      : compradorActual && !perfilOk
        ? "Completa tus datos"
        : modoCuenta === "ingresar"
          ? "Ingresa a tu cuenta"
          : TITULOS_PASO.cuenta;

  const titulo =
    paso === "listo"
      ? resultado?.modo === "taquilla"
        ? "Asiento apartado"
        : "Pago enviado"
      : paso === "cuenta"
        ? tituloCuenta
        : TITULOS_PASO[paso];

  const mostrarPasoCuenta = inicioSinSesion || paso === "cuenta";
  const pasosVisibles = mostrarPasoCuenta ? PASOS_VISIBLES_INVITADO : PASOS_VISIBLES;
  const etiquetasPasos = mostrarPasoCuenta ? ETIQUETAS_PASOS_INVITADO : ETIQUETAS_PASOS;
  const indicePaso = (pasosVisibles as readonly string[]).indexOf(paso);

  if (fase === "iniciando") {
    return (
      <ArmazonFlujoSitio>
        <Esqueleto />
      </ArmazonFlujoSitio>
    );
  }

  if (noDisponible) {
    return (
      <>
        {salida.dialogo}
        <SalidaNoDisponible origen={viaje.origen} destino={viaje.destino} fecha={fechaVE(viaje.salida)} />
      </>
    );
  }

  return (
    <ArmazonFlujoSitio>
      {salida.dialogo}
      <FlujoPagina
        titulo={titulo}
        paso={indicePaso >= 0 ? indicePaso + 1 : undefined}
        total={indicePaso >= 0 ? pasosVisibles.length : undefined}
        etiquetas={etiquetasPasos}
        onAtras={paso === "listo" ? undefined : atras}
        atrasEtiqueta={paso === "asientos" ? "Volver a otras salidas" : "Volver al paso anterior"}
        descripcion={descripcionViaje(viaje)}
        tituloOculto={paso === "listo"}
        barra={<BarraFlujo resumen={resumenBarra} total={totalBarra} principal={principal} secundaria={secundaria} />}
      >
        {modoVistaPrevia && (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <EyeIcon aria-hidden weight="bold" className="mt-0.5 size-5 shrink-0 text-accent-strong" />
              <div className="min-w-0">
                <p className="text-[14px] leading-snug font-semibold text-foreground">
                  Modo vista previa · Estás viendo la experiencia del pasajero con tu cuenta de panel
                </p>
                {modoVistaPrevia.correo && (
                  <p className="truncate text-[13px] text-muted-foreground">{modoVistaPrevia.correo}</p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={modoVistaPrevia.destinoPanel}
                onClick={salida.permitirSalida}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Volver al panel
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={cambiandoCuenta}
                onClick={() => void cambiarACuentaPasajero()}
              >
                {cambiandoCuenta && <Spinner size="sm" aria-hidden />}
                Cambiar a cuenta de pasajero
              </Button>
            </div>
          </div>
        )}

        {expiraAt && paso !== "listo" && (
          <CuentaRegresiva expiraAt={expiraAt} offsetMs={offsetMs} onVence={alVencer} />
        )}

        {paso === "asientos" && (
          <PasoAsientos
            totalAsientos={viaje.asientosTotales}
            ocupados={ocupadosMapa}
            errorOcupados={lecturaOcupados.error}
            onReintentar={recargarOcupados}
            seleccion={seleccion}
            onChange={setSeleccion}
            bloqueado={enCurso}
            aviso={aviso}
            pidiendoPerfil={compradorActual !== null && pidiendoPerfil && !perfilOk}
            cedulaInicial={compradorActual?.cedula ?? null}
            telefonoInicial={compradorActual?.telefono ?? null}
            onPerfilListo={alCompletarPerfil}
          />
        )}

        {paso === "pasajeros" && asientosPasajeros.length > 0 && (
          <PasoPasajeros
            asientos={asientosPasajeros}
            pasajeros={pasajeros}
            yo={yo}
            sugerencias={sugerencias.filter((g) => g.cedula !== yo?.cedula)}
            intento={intentoPasajeros}
            focoToken={focoToken}
            marcados={marcados}
            error={errorPasajeros}
            onEditar={editarPasajero}
            onRellenar={rellenarPasajero}
            onEnviar={() => void enviarPasajeros()}
            bloqueado={enCurso}
          />
        )}

        {paso === "cuenta" && asientosResumen.length > 0 && modoVistaPrevia && (
          <Card className="items-center gap-4 p-6 text-center">
            <IconTile icon={EyeIcon} tone="warning" size="lg" />
            <div className="flex flex-col gap-1.5">
              <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
                No puedes apartar asientos en modo vista previa
              </h2>
              <p className="max-w-md text-[15px] text-muted-foreground">
                {modoVistaPrevia.correo ? (
                  <>
                    Estás viendo el flujo del pasajero con{" "}
                    <strong className="font-semibold text-foreground">{modoVistaPrevia.correo}</strong>. Para
                    continuar con la reserva, cambia a una cuenta de pasajero o vuelve a tu panel.
                  </>
                ) : (
                  "Estás viendo el flujo del pasajero con una cuenta del panel. Para continuar con la reserva, cambia a una cuenta de pasajero o vuelve a tu panel."
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Link
                href={modoVistaPrevia.destinoPanel}
                onClick={salida.permitirSalida}
                className={buttonVariants({ variant: "outline", size: "lg" })}
              >
                Volver al panel
              </Link>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={cambiandoCuenta}
                onClick={() => void cambiarACuentaPasajero()}
              >
                {cambiandoCuenta && <Spinner size="sm" aria-hidden />}
                Cambiar a cuenta de pasajero
              </Button>
            </div>
          </Card>
        )}

        {paso === "cuenta" && asientosResumen.length > 0 && !modoVistaPrevia && (
          <PasoCuenta
            viajeId={viaje.id}
            asientos={asientosResumen}
            primerPasajero={primerPasajero}
            comprador={compradorActual}
            cuentaPanel={cuentaPanel}
            modo={modoCuenta}
            onModoChange={setModoCuenta}
            bloqueado={enCurso}
            errorExterno={errorCuenta}
            onAutenticado={continuarTrasAutenticar}
            onPerfilListo={() => void continuarTrasAutenticar()}
            onSalirCuentaPanel={salirCuentaPanel}
            onAntesGoogle={prepararSalidaAuth}
            onPermitirSalida={salida.permitirSalida}
            onBarra={setBarraCuenta}
          />
        )}

        {paso === "pago" && reserva && (
          <PasoPago
            metodos={metodosActuales}
            totalUsd={totalUsd}
            totalBs={totalBs}
            tasa={tasaActual}
            enviando={enCurso}
            error={errorPago}
            tasaCambiada={tasaCambio?.aviso ?? null}
            onEnviar={(datos) => {
              setTasaCambio(null);
              void enviarPago(datos, tasaActual?.tasa ?? null);
            }}
            onTaquilla={apartarEnTaquilla}
            onConfirmarTasa={() => {
              if (tasaCambio) void enviarPago(tasaCambio.datos, tasaCambio.aviso.tasa);
            }}
            onDescartarTasa={() => setTasaCambio(null)}
            onBarra={setBarraPago}
          />
        )}

        {paso === "listo" && resultado && (
          <PasoListo
            viaje={viaje}
            resultado={resultado}
            offsetMs={resultado.offsetMs ?? offsetMs}
            pasajeros={pasajeros}
            compraIdFallback={compraId}
            onSalir={() => borrarListo(viaje.id)}
          />
        )}
        {paso === "listo" && resultado && (
          <PopupOpinion tipo="boleto" referenciaId={resultado.resumen?.compraId ?? compraId} />
        )}

        {reserva && !resultado && paso !== "listo" && (
          <button type="button" className={s.cancelar} onClick={cancelarCompra} disabled={enCurso}>
            Cancelar compra
          </button>
        )}
      </FlujoPagina>
    </ArmazonFlujoSitio>
  );
}
