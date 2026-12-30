"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AvisoError } from "@/components/aviso-error";
import {
  CobroTaquillaForm,
  ID_FORM_COBRO,
  errorDeCobro,
  type ErrorCampoCobro,
} from "@/components/boletos/venta/cobro-taquilla-form";
import { TotalCorto } from "@/components/boletos/venta/total-corto";
import { requireOnline } from "@/components/connectivity-banner";
import {
  BarraFlujo,
  FlujoPagina,
  usePasoEnUrl,
  useSalidaProtegida,
} from "@/components/flujo";
import {
  formatDestinoPaquete,
  formatRangoFechasSalida,
} from "@/components/paquetes/helpers";
import { useTasaBCV } from "@/components/tasa-bcv-provider";
import type { MonedaPago } from "@/lib/dinero";
import type { DatosPagoTaquilla } from "@/lib/pagos-taquilla";
import {
  LIMITES_PAQUETE,
  precioEfectivoSalida,
  type AcompanantePaquete,
} from "@/lib/types/paquetes";
import { venderPaquetePanel } from "@/app/cooperativas/(panel)/reservas-paquetes/actions";
import { ID_FORM_CLIENTE_PAQUETE, PasoClientePaquete } from "./paso-cliente";
import { PasoPaqueteCupos } from "./paso-paquete-cupos";
import { ReservaConfirmada } from "./reserva-confirmada";
import {
  ETIQUETAS_PASO_PAQUETE,
  PASOS_VENTA_PAQUETE,
  RUTA_RESERVAS_PAQUETES,
  TITULAR_VACIO,
  TITULOS_PASO_PAQUETE,
  erroresNotasPaquete,
  mensajeExcepcionPaquete,
  nuevaClaveIdempotencia,
  textoPersonas,
  titularPaqueteValido,
  type DatosTitularPaquete,
  type PaqueteParaVenta,
  type PasoVentaPaquete,
  type VentaPaqueteResultado,
} from "./tipos";

function fijarSeleccionEnUrl(paqueteId: string, salidaId: string) {
  const url = new URL(window.location.href);
  if (paqueteId) url.searchParams.set("paquete", paqueteId);
  else url.searchParams.delete("paquete");
  if (salidaId) url.searchParams.set("salida", salidaId);
  else url.searchParams.delete("salida");
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`
  );
}

function seleccionInicial(
  paquetes: PaqueteParaVenta[],
  paqueteParam: string | null,
  salidaParam: string | null
): { paqueteId: string; salidaId: string } {
  const disponibles = paquetes.filter((p) => p.salidas.length > 0);
  if (disponibles.length === 0) return { paqueteId: "", salidaId: "" };

  const porParam = paqueteParam
    ? disponibles.find((p) => p.id === paqueteParam)
    : undefined;
  const paquete = porParam ?? (disponibles.length === 1 ? disponibles[0] : undefined);
  if (!paquete) {
    // Si solo vino ?salida=, buscar qué paquete la contiene.
    if (salidaParam) {
      const dueño = disponibles.find((p) =>
        p.salidas.some((s) => s.id === salidaParam)
      );
      if (dueño) return { paqueteId: dueño.id, salidaId: salidaParam };
    }
    return { paqueteId: "", salidaId: "" };
  }

  const salidaPorParam = salidaParam
    ? paquete.salidas.find((s) => s.id === salidaParam)
    : undefined;
  const salida =
    salidaPorParam ?? (paquete.salidas.length === 1 ? paquete.salidas[0] : undefined);
  return {
    paqueteId: paquete.id,
    salidaId: salida?.id ?? "",
  };
}

export function VentaPaquetePagina({
  paquetes,
  paqueteIdInicial,
  salidaIdInicial,
}: {
  paquetes: PaqueteParaVenta[];
  paqueteIdInicial: string | null;
  salidaIdInicial: string | null;
}) {
  const router = useRouter();
  const tasa = useTasaBCV();

  const inicial = useMemo(
    () => seleccionInicial(paquetes, paqueteIdInicial, salidaIdInicial),
    [paquetes, paqueteIdInicial, salidaIdInicial]
  );

  const [paqueteId, setPaqueteId] = useState(inicial.paqueteId);
  const [salidaId, setSalidaId] = useState(inicial.salidaId);
  const [cantidadPersonas, setCantidadPersonas] = useState(1);
  const [titular, setTitular] = useState<DatosTitularPaquete>(TITULAR_VACIO);
  const [acompanantes, setAcompanantes] = useState<AcompanantePaquete[]>([]);
  const [notas, setNotas] = useState("");
  const [intentoCliente, setIntentoCliente] = useState(false);
  const [focoCliente, setFocoCliente] = useState(0);
  const [aviso, setAviso] = useState<{ texto: string; paso: PasoVentaPaquete } | null>(null);
  const [errorCobro, setErrorCobro] = useState<ErrorCampoCobro | null>(null);
  const [etiquetaCobro, setEtiquetaCobro] = useState("Cobrar");
  const [monedaCobro, setMonedaCobro] = useState<MonedaPago>("VES");
  const [subiendoComprobante, setSubiendoComprobante] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<VentaPaqueteResultado | null>(null);
  const [idemKey, setIdemKey] = useState(() => nuevaClaveIdempotencia());

  const enviandoRef = useRef(false);

  const paquete = useMemo(
    () => paquetes.find((p) => p.id === paqueteId) ?? null,
    [paquetes, paqueteId]
  );
  const salida = useMemo(
    () => paquete?.salidas.find((s) => s.id === salidaId) ?? null,
    [paquete, salidaId]
  );

  const maxPersonas = salida
    ? Math.min(salida.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA)
    : LIMITES_PAQUETE.MAX_PERSONAS_RESERVA;
  const personasEfectivas = Math.max(1, Math.min(cantidadPersonas, maxPersonas));

  const precioUnitario =
    paquete && salida ? precioEfectivoSalida(salida, paquete) : 0;
  const totalUsd = Math.round(precioUnitario * personasEfectivas * 100) / 100;

  const clienteValido = titularPaqueteValido(titular) && !erroresNotasPaquete(notas);
  const hayDatos = Boolean(
    titular.nombre.trim() ||
      titular.cedula.trim() ||
      titular.telefono.trim() ||
      notas.trim() ||
      acompanantes.some((a) => a.nombre.trim() || (a.cedula ?? "").trim()) ||
      personasEfectivas > 1
  );

  const url = usePasoEnUrl<PasoVentaPaquete>(PASOS_VENTA_PAQUETE, {
    esAccesible: (p) => {
      if (p === "paquete") return true;
      if (p === "cliente") return paquete !== null && salida !== null;
      return paquete !== null && salida !== null && clienteValido;
    },
  });
  const paso = url.paso;

  const { dialogo, confirmarSalida, permitirSalida } = useSalidaProtegida({
    activo: hayDatos && !resultado,
    bloqueado: enviando,
  });

  const salir = () =>
    confirmarSalida(() => router.push(RUTA_RESERVAS_PAQUETES));

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const elegirPaquete = (nuevoId: string) => {
    const pq = paquetes.find((p) => p.id === nuevoId);
    const nuevaSalida = pq && pq.salidas.length === 1 ? pq.salidas[0].id : "";
    setPaqueteId(nuevoId);
    setSalidaId(nuevaSalida);
    setCantidadPersonas(1);
    setAviso(null);
    fijarSeleccionEnUrl(nuevoId, nuevaSalida);
  };

  const elegirSalida = (nuevaId: string) => {
    setSalidaId(nuevaId);
    const sal = paquete?.salidas.find((s) => s.id === nuevaId);
    if (sal) {
      const limite = Math.min(sal.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA);
      if (cantidadPersonas > limite) setCantidadPersonas(Math.max(1, limite));
    }
    setAviso(null);
    fijarSeleccionEnUrl(paqueteId, nuevaId);
  };

  const editarTitular = (campo: keyof DatosTitularPaquete, valor: string) => {
    setTitular((prev) => ({ ...prev, [campo]: valor }));
  };

  const editarAcompanante = (
    indice: number,
    campo: "nombre" | "cedula",
    valor: string
  ) => {
    setAcompanantes((prev) => {
      const copia = [...prev];
      while (copia.length <= indice) {
        copia.push({ nombre: "", cedula: "" });
      }
      copia[indice] = { ...copia[indice], [campo]: valor };
      return copia;
    });
  };

  const continuarPaquete = () => {
    if (!paquete || !salida) return;
    setAviso(null);
    url.siguiente();
  };

  const continuarCliente = () => {
    if (!clienteValido) {
      setIntentoCliente(true);
      setFocoCliente((n) => n + 1);
      return;
    }
    setAviso(null);
    setErrorCobro(null);
    url.siguiente();
  };

  const cobrar = async (datosPago: DatosPagoTaquilla) => {
    if (!paquete || !salida || enviandoRef.current) return;
    enviandoRef.current = true;
    setEnviando(true);
    setErrorCobro(null);

    try {
      const res = await requireOnline(() =>
        venderPaquetePanel({
          salidaId: salida.id,
          cantidadPersonas: personasEfectivas,
          titularNombre: titular.nombre,
          titularCedula: titular.cedula,
          titularTelefono: titular.telefono,
          acompanantes,
          notas,
          ...datosPago,
          idemKey,
        })
      )();

      if (res.success) {
        setResultado(res.data);
        router.refresh();
        return;
      }

      if (
        res.codigo === "EB_SIN_CUPOS" ||
        res.codigo === "EB_SALIDA_NO_DISPONIBLE" ||
        res.codigo === "EB_PAQUETE_NO_DISPONIBLE"
      ) {
        setAviso({ texto: res.error, paso: "paquete" });
        url.ir("paquete", { reemplazar: true });
        router.refresh();
      } else if (
        res.detalle?.campo === "titular_nombre" ||
        res.detalle?.campo === "titular_cedula" ||
        res.detalle?.campo === "titular_telefono" ||
        res.detalle?.campo === "notas"
      ) {
        setIntentoCliente(true);
        setFocoCliente((n) => n + 1);
        setAviso({ texto: res.error, paso: "cliente" });
        url.ir("cliente", { reemplazar: true });
      } else {
        setErrorCobro(errorDeCobro(res) ?? { campo: null, mensaje: res.error });
      }
    } catch (err) {
      setErrorCobro({
        campo: null,
        mensaje: mensajeExcepcionPaquete(err, "registrar la venta del paquete"),
      });
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };

  const venderOtro = () => {
    setResultado(null);
    setCantidadPersonas(1);
    setTitular(TITULAR_VACIO);
    setAcompanantes([]);
    setNotas("");
    setIntentoCliente(false);
    setFocoCliente(0);
    setAviso(null);
    setErrorCobro(null);
    setIdemKey(nuevaClaveIdempotencia());
    url.ir("paquete", { reemplazar: true });
    router.refresh();
  };

  const verReservas = () => {
    permitirSalida();
    router.replace(RUTA_RESERVAS_PAQUETES);
  };

  // ─── Fase final ────────────────────────────────────────────────────────────

  if (resultado) {
    return (
      <>
        {dialogo}
        <ReservaConfirmada
          venta={resultado}
          destino={
            paquete
              ? formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino)
              : null
          }
          puntoEncuentro={paquete?.punto_encuentro}
          notas={notas}
          onVerReservas={verReservas}
          onVenderOtro={venderOtro}
        />
      </>
    );
  }

  // ─── Barra inferior según el paso ──────────────────────────────────────────

  const haySalidasDisponibles = paquetes.some((p) => p.salidas.length > 0);
  const resumenSeleccion =
    paquete && salida
      ? `${textoPersonas(personasEfectivas)} · ${formatRangoFechasSalida(salida.fecha_inicio, salida.fecha_fin)}`
      : undefined;

  let barra: React.ReactNode = null;
  if (paso === "paquete" && haySalidasDisponibles) {
    barra = (
      <BarraFlujo
        resumen={resumenSeleccion ?? "Elige un paquete y una fecha de salida."}
        total={
          paquete && salida
            ? {
                valor: <TotalCorto usd={totalUsd} className="font-[inherit]" />,
              }
            : undefined
        }
        principal={{
          etiqueta: "Continuar",
          flecha: true,
          onClick: continuarPaquete,
          deshabilitado: !paquete || !salida,
        }}
      />
    );
  } else if (paso === "cliente" && paquete && salida) {
    barra = (
      <BarraFlujo
        resumen={resumenSeleccion}
        total={{
          valor: <TotalCorto usd={totalUsd} className="font-[inherit]" />,
        }}
        principal={{
          etiqueta: "Continuar",
          flecha: true,
          type: "submit",
          form: ID_FORM_CLIENTE_PAQUETE,
        }}
      />
    );
  } else if (paso === "cobro" && paquete && salida) {
    barra = (
      <BarraFlujo
        resumen={`${textoPersonas(personasEfectivas)} · ${paquete.titulo}`}
        total={{
          valor: <TotalCorto usd={totalUsd} moneda={monedaCobro} className="font-[inherit]" />,
        }}
        principal={{
          etiqueta: etiquetaCobro,
          type: "submit",
          form: ID_FORM_COBRO,
          cargando: enviando || subiendoComprobante,
          etiquetaCargando: subiendoComprobante ? "Subiendo comprobante…" : "Registrando venta…",
          deshabilitado: !tasa,
        }}
      />
    );
  }

  return (
    <>
      {dialogo}
      <FlujoPagina
        titulo={TITULOS_PASO_PAQUETE[paso]}
        paso={url.numero}
        total={url.total}
        etiquetas={ETIQUETAS_PASO_PAQUETE}
        onAtras={() => {
          if (enviando) return;
          if (url.indice > 0) url.anterior();
          else salir();
        }}
        atrasEtiqueta={url.indice > 0 ? "Volver al paso anterior" : "Salir de la venta"}
        descripcion={
          paquete && salida && paso !== "paquete"
            ? `${paquete.titulo} · ${formatRangoFechasSalida(salida.fecha_inicio, salida.fecha_fin)} · ${textoPersonas(personasEfectivas)}`
            : undefined
        }
        barra={barra}
      >
        {aviso && aviso.paso === paso && <AvisoError>{aviso.texto}</AvisoError>}

        {paso === "paquete" && (
          <PasoPaqueteCupos
            paquetes={paquetes}
            paqueteId={paqueteId}
            salidaId={salidaId}
            cantidadPersonas={personasEfectivas}
            onElegirPaquete={elegirPaquete}
            onElegirSalida={elegirSalida}
            onCambiarPersonas={setCantidadPersonas}
            bloqueado={enviando}
          />
        )}

        {paso === "cliente" && paquete && salida && (
          <PasoClientePaquete
            cantidadPersonas={personasEfectivas}
            titular={titular}
            acompanantes={acompanantes}
            notas={notas}
            intento={intentoCliente}
            focoToken={focoCliente}
            bloqueado={enviando}
            onEditarTitular={editarTitular}
            onEditarAcompanante={editarAcompanante}
            onEditarNotas={setNotas}
            onEnviar={continuarCliente}
          />
        )}

        {paso === "cobro" && paquete && salida && (
          <CobroTaquillaForm
            totalUsd={totalUsd}
            enviando={enviando}
            errorCampo={errorCobro}
            onCobrar={(datos) => void cobrar(datos)}
            onEtiqueta={setEtiquetaCobro}
            onMoneda={setMonedaCobro}
            onSubiendo={setSubiendoComprobante}
          />
        )}
      </FlujoPagina>
    </>
  );
}
