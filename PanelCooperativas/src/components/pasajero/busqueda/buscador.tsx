"use client";

// ─── Buscador: pestañas "Pasajes", "Encomiendas" y "Paquetes" ───────────────
// Pasajes: origen ⇄ destino + fecha → /viajes. Encomiendas: origen ⇄ destino + peso → cotiza
// en línea (acción pública) y lleva a /enviar. Paquetes: destino + fecha opcional → /paquetes.
// El mismo componente sirve de hero en la portada y, en modo compacto (solo pasajes), de barra
// editable sobre los resultados. Sin JS el formulario de pasajes también funciona: es un GET a
// /viajes con los mismos nombres de parámetros.

import { useId, useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowsDownUp,
  ArrowsLeftRight,
  Bus,
  CaretDown,
  Flag,
  MagnifyingGlass,
  MapPin,
  Package,
  Scales,
  SuitcaseRolling,
  X,
} from "@phosphor-icons/react";

import { cotizarEnvio, type EstadoCotizacion } from "@/app/(sitio)/acciones";
import { agruparDestinosPorEstado, etiquetaDestinoPaquete } from "@/components/paquetes/helpers";
import type { RutasEnvio } from "@/components/pasajero/encomienda/tipos";
import type { DestinoPaquete } from "@/lib/pasajero/paquetes";
import type { CiudadesConSalidas } from "@/lib/pasajero/viajes";
import { RUTAS_PASAJERO, urlPaquetes, urlViajes } from "@/lib/pasajero/rutas";
import { hoyVE } from "@/lib/ve.generated";
import { ComboCiudad } from "./combo-ciudad";
import { ResultadoEnvio } from "./resultado-envio";
import { SelectorFecha } from "./selector-fecha";
import s from "./buscador.module.css";

type Pestana = "pasajes" | "encomiendas" | "paquetes";
const ORDEN_PESTANAS: readonly Pestana[] = ["pasajes", "encomiendas", "paquetes"];

export interface BuscadorProps {
  ciudades: CiudadesConSalidas;
  /** Cobertura real de encomiendas (si se omite, cae a `ciudades`). */
  rutasEnvio?: RutasEnvio;
  /** Destinos con paquetes turísticos publicados (opcional para no romper /viajes). */
  destinosPaquetes?: DestinoPaquete[];
  /** "hero" (portada, con pestañas) o "compacto" (barra de /viajes, solo pasajes). */
  modo?: "hero" | "compacto";
  inicial?: { origen?: string; destino?: string; fecha?: string };
}

export function Buscador({
  ciudades,
  rutasEnvio,
  destinosPaquetes = [],
  modo = "hero",
  inicial,
}: BuscadorProps) {
  const router = useRouter();
  const uid = useId();
  const [pestana, setPestana] = useState<Pestana>("pasajes");
  const [origen, setOrigen] = useState(inicial?.origen ?? "");
  const [destino, setDestino] = useState(inicial?.destino ?? "");
  const [origenEnvio, setOrigenEnvio] = useState("");
  const [destinoEnvio, setDestinoEnvio] = useState("");
  const [fecha, setFecha] = useState(() => inicial?.fecha || hoyVE());
  const [destinoPaquete, setDestinoPaquete] = useState("");
  const [fechaPaquete, setFechaPaquete] = useState("");
  const [peso, setPeso] = useState("");
  const [errores, setErrores] = useState<{ origen?: string; destino?: string; peso?: string }>({});
  const [buscando, iniciarBusqueda] = useTransition();
  const [cotizando, iniciarCotizacion] = useTransition();
  const [explorandoPaquetes, iniciarExploracion] = useTransition();
  const [cotizacion, setCotizacion] = useState<{ estado: EstadoCotizacion; origen: string; destino: string } | null>(
    null
  );

  const compacto = modo === "compacto";
  const hayPestanas = !compacto;
  const enEncomiendas = hayPestanas && pestana === "encomiendas";
  const enPaquetes = hayPestanas && pestana === "paquetes";

  const ciudadesEncomienda = useMemo<CiudadesConSalidas>(() => {
    if (!rutasEnvio) return ciudades;
    const origenesEnvio = rutasEnvio.origenes.map((c) => c.ciudad);
    const destinosPorOrigenEnvio: Record<string, string[]> = {};
    const todosDestinos = new Set<string>();
    for (const [orig, lista] of Object.entries(rutasEnvio.destinosPorOrigen)) {
      const claves = lista.map((c) => c.ciudad);
      destinosPorOrigenEnvio[orig] = claves;
      for (const cl of claves) todosDestinos.add(cl);
    }
    return {
      origenes: origenesEnvio,
      destinos: [...todosDestinos].sort((a, b) => a.localeCompare(b, "es")),
      destinosPorOrigen: destinosPorOrigenEnvio,
    };
  }, [rutasEnvio, ciudades]);

  const gruposDestinosPaquetes = useMemo(
    () => agruparDestinosPorEstado(destinosPaquetes),
    [destinosPaquetes]
  );
  const agruparPaquetesPorEstado = gruposDestinosPaquetes.length >= 2;
  const destinosPaquetesOrdenados = useMemo(
    () => gruposDestinosPaquetes.flatMap((g) => g.destinos),
    [gruposDestinosPaquetes]
  );

  const ciudadesActivas = enEncomiendas ? ciudadesEncomienda : ciudades;
  const origenActivo = enEncomiendas ? origenEnvio : origen;
  const destinoActivo = enEncomiendas ? destinoEnvio : destino;

  const origenes = ciudadesActivas.origenes;
  // Destinos según el origen elegido; sin origen (o sin pares conocidos), todos.
  const destinos = useMemo(
    () => (origenActivo && ciudadesActivas.destinosPorOrigen[origenActivo]) || ciudadesActivas.destinos,
    [origenActivo, ciudadesActivas]
  );

  const elegirOrigen = (clave: string) => {
    const posibles = ciudadesActivas.destinosPorOrigen[clave];
    const limpiarDestino = Boolean(destinoActivo && (destinoActivo === clave || (posibles && !posibles.includes(destinoActivo))));
    if (enEncomiendas) {
      setOrigenEnvio(clave);
      if (limpiarDestino) setDestinoEnvio("");
    } else {
      setOrigen(clave);
      if (limpiarDestino) setDestino("");
    }
    setErrores((e) => ({ ...e, origen: undefined }));
    setCotizacion(null);
  };

  const elegirDestino = (clave: string) => {
    if (enEncomiendas) setDestinoEnvio(clave);
    else setDestino(clave);
    setErrores((e) => ({ ...e, destino: undefined }));
    setCotizacion(null);
  };

  const intercambiar = () => {
    if (enEncomiendas) {
      setOrigenEnvio(destinoEnvio);
      setDestinoEnvio(origenEnvio);
    } else {
      setOrigen(destino);
      setDestino(origen);
    }
    setErrores({});
    setCotizacion(null);
  };

  const validarRuta = (orig: string, dest: string) => {
    const nuevos: typeof errores = {};
    if (!orig) nuevos.origen = enEncomiendas ? "Elige desde dónde envías." : "Elige de dónde sales.";
    if (!dest) nuevos.destino = enEncomiendas ? "Elige hacia dónde envías." : "Elige a dónde vas.";
    else if (dest === orig) nuevos.destino = "El destino debe ser distinto del origen.";
    return nuevos;
  };

  const buscarPasajes = (e: FormEvent<HTMLFormElement>) => {
    const nuevos = validarRuta(origen, destino);
    setErrores(nuevos);
    // Con errores no se envía; sin JS el GET sigue funcionando y /viajes pide completar.
    e.preventDefault();
    if (Object.keys(nuevos).length > 0) return;
    iniciarBusqueda(() => router.push(urlViajes({ origen, destino, fecha })));
  };

  const cotizar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nuevos = validarRuta(origenEnvio, destinoEnvio);
    if (!peso.trim()) nuevos.peso = "Escribe el peso en kilos.";
    setErrores(nuevos);
    if (Object.keys(nuevos).length > 0) return;
    iniciarCotizacion(async () => {
      const estado = await cotizarEnvio(origenEnvio, destinoEnvio, peso);
      if (estado.tipo === "invalido") setErrores((x) => ({ ...x, [estado.campo]: estado.mensaje }));
      else setCotizacion({ estado, origen: origenEnvio, destino: destinoEnvio });
    });
  };

  const explorarPaquetes = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    iniciarExploracion(() =>
      router.push(
        urlPaquetes({
          destino: destinoPaquete.trim() || null,
          fecha: fechaPaquete || null,
        })
      )
    );
  };

  const cambiarPestana = (siguiente: Pestana) => {
    setPestana(siguiente);
    setErrores({});
  };

  const moverPestana = (actual: Pestana, direccion: 1 | -1) => {
    const idx = ORDEN_PESTANAS.indexOf(actual);
    const siguiente = ORDEN_PESTANAS[(idx + direccion + ORDEN_PESTANAS.length) % ORDEN_PESTANAS.length];
    cambiarPestana(siguiente);
    document.getElementById(`${uid}-tab-${siguiente}`)?.focus();
  };

  const ruta = (
    <div className={s.ruta}>
      <ComboCiudad
        id={`${uid}-origen`}
        label="Origen"
        value={origenActivo}
        onChange={elegirOrigen}
        opciones={origenes}
        placeholder={enEncomiendas ? "¿Desde dónde envías?" : "¿Desde dónde sales?"}
        icono={<MapPin />}
        error={errores.origen}
        sinResultados={
          enEncomiendas
            ? "Todavía no hay envíos desde esa ciudad."
            : "Todavía no hay salidas desde esa ciudad."
        }
      />
      <button
        type="button"
        className={s.intercambiar}
        onClick={intercambiar}
        aria-label="Intercambiar origen y destino"
        disabled={!origenActivo && !destinoActivo}
      >
        <ArrowsLeftRight className={s.iconoH} aria-hidden />
        <ArrowsDownUp className={s.iconoV} aria-hidden />
      </button>
      <ComboCiudad
        id={`${uid}-destino`}
        label="Destino"
        value={destinoActivo}
        onChange={elegirDestino}
        opciones={destinos}
        placeholder={enEncomiendas ? "¿A dónde envías?" : "¿A dónde vas?"}
        icono={<Flag />}
        error={errores.destino}
        sinResultados={
          enEncomiendas
            ? "No hay envíos hacia esa ciudad desde el origen elegido."
            : "No hay salidas hacia esa ciudad desde el origen elegido."
        }
      />
    </div>
  );

  return (
    <div className={`${s.buscador} ${compacto ? s.compacto : s.hero}`}>
      {hayPestanas && (
        <div className={s.pestanas} role="tablist" aria-label="¿Qué necesitas?">
          <button
            type="button"
            role="tab"
            id={`${uid}-tab-pasajes`}
            aria-selected={pestana === "pasajes"}
            aria-controls={`${uid}-panel`}
            tabIndex={pestana === "pasajes" ? 0 : -1}
            className={s.pestana}
            onClick={() => cambiarPestana("pasajes")}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                moverPestana("pasajes", 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                moverPestana("pasajes", -1);
              }
            }}
          >
            <Bus aria-hidden />
            <span>Pasajes</span>
          </button>
          <button
            type="button"
            role="tab"
            id={`${uid}-tab-encomiendas`}
            aria-selected={pestana === "encomiendas"}
            aria-controls={`${uid}-panel`}
            tabIndex={pestana === "encomiendas" ? 0 : -1}
            data-tono="coral"
            className={s.pestana}
            onClick={() => cambiarPestana("encomiendas")}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                moverPestana("encomiendas", 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                moverPestana("encomiendas", -1);
              }
            }}
          >
            <Package aria-hidden />
            <span>Encomiendas</span>
          </button>
          <button
            type="button"
            role="tab"
            id={`${uid}-tab-paquetes`}
            aria-selected={pestana === "paquetes"}
            aria-controls={`${uid}-panel`}
            tabIndex={pestana === "paquetes" ? 0 : -1}
            data-tono="sol"
            className={s.pestana}
            onClick={() => cambiarPestana("paquetes")}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                moverPestana("paquetes", 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                moverPestana("paquetes", -1);
              }
            }}
          >
            <SuitcaseRolling aria-hidden />
            <span>Paquetes</span>
          </button>
        </div>
      )}

      <div
        id={`${uid}-panel`}
        role={hayPestanas ? "tabpanel" : undefined}
        aria-labelledby={hayPestanas ? `${uid}-tab-${pestana}` : undefined}
      >
        {!enEncomiendas && !enPaquetes ? (
          <form action={RUTAS_PASAJERO.viajes} method="get" className={s.formulario} onSubmit={buscarPasajes} noValidate>
            <input type="hidden" name="origen" value={origen} />
            <input type="hidden" name="destino" value={destino} />
            <input type="hidden" name="fecha" value={fecha} />
            {ruta}
            <div className={s.celdaFecha}>
              <SelectorFecha
                id={`${uid}-fecha`}
                value={fecha}
                onChange={setFecha}
                variante={compacto ? "campo" : "pills"}
              />
            </div>
            <div className={s.accion}>
              <button
                type="submit"
                className="s-boton s-boton--sol s-boton--lg"
                aria-busy={buscando || undefined}
                disabled={buscando}
              >
                <MagnifyingGlass aria-hidden weight="bold" />
                {buscando
                  ? "Buscando…"
                  : compacto
                    ? "Buscar"
                    : "Buscar salidas disponibles"}
              </button>
            </div>
          </form>
        ) : enPaquetes ? (
          <form action={RUTAS_PASAJERO.paquetes} method="get" className={s.formulario} onSubmit={explorarPaquetes} noValidate>
            <div className={s.campo}>
              <label htmlFor={`${uid}-paq-destino`} className={s.etiqueta}>
                Destino turístico
              </label>
              <div className={s.entrada}>
                <span className={s.icono} aria-hidden>
                  <MapPin />
                </span>
                {destinosPaquetes.length > 0 ? (
                  <>
                    <select
                      id={`${uid}-paq-destino`}
                      name="destino"
                      className={`${s.input} ${s.selectNativo}`}
                      value={destinoPaquete}
                      onChange={(e) => setDestinoPaquete(e.target.value)}
                    >
                      <option value="">Todos los destinos</option>
                      {agruparPaquetesPorEstado
                        ? gruposDestinosPaquetes.map((grupo) => (
                            <optgroup key={grupo.estadoNombre} label={grupo.estadoNombre}>
                              {grupo.destinos.map((d) => (
                                <option key={`${d.ciudad}|${d.estado}`} value={d.ciudad}>
                                  {etiquetaDestinoPaquete(d)}
                                </option>
                              ))}
                            </optgroup>
                          ))
                        : destinosPaquetesOrdenados.map((d) => (
                            <option key={`${d.ciudad}|${d.estado}`} value={d.ciudad}>
                              {etiquetaDestinoPaquete(d)}
                            </option>
                          ))}
                    </select>
                    <span className={s.caretSelect} aria-hidden>
                      <CaretDown weight="bold" />
                    </span>
                  </>
                ) : (
                  <input
                    id={`${uid}-paq-destino`}
                    name="destino"
                    type="text"
                    className={s.input}
                    placeholder="Ej. Morrocoy, Mérida, Choroní…"
                    autoComplete="off"
                    value={destinoPaquete}
                    onChange={(e) => setDestinoPaquete(e.target.value)}
                  />
                )}
              </div>
            </div>

            <div className={s.celdaFecha}>
              <input type="hidden" name="fecha" value={fechaPaquete} />
              <div className={s.fechaOpcionalWrap}>
                <SelectorFecha
                  id={`${uid}-paq-fecha`}
                  value={fechaPaquete}
                  onChange={setFechaPaquete}
                  variante="campo"
                />
                {fechaPaquete && (
                  <button
                    type="button"
                    className={s.limpiarFecha}
                    onClick={() => setFechaPaquete("")}
                    aria-label="Quitar filtro de fecha"
                  >
                    <X weight="bold" aria-hidden />
                    <span>Cualquier fecha</span>
                  </button>
                )}
              </div>
            </div>

            <div className={s.accion}>
              <button
                type="submit"
                className="s-boton s-boton--sol s-boton--lg"
                aria-busy={explorandoPaquetes || undefined}
                disabled={explorandoPaquetes}
              >
                <SuitcaseRolling aria-hidden weight="bold" />
                {explorandoPaquetes ? "Abriendo…" : "Explorar paquetes"}
              </button>
            </div>
          </form>
        ) : (
          <>
            <form className={s.formulario} onSubmit={cotizar} noValidate>
              {ruta}
              <div className={s.celdaFecha}>
                <div className={s.campo} data-invalido={errores.peso ? "true" : undefined}>
                  <label htmlFor={`${uid}-peso`} className={s.etiqueta}>
                    Peso del paquete
                  </label>
                  <div className={s.entrada}>
                    <span className={s.icono} aria-hidden>
                      <Scales />
                    </span>
                    <input
                      id={`${uid}-peso`}
                      className={s.input}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="Ej. 2,5"
                      maxLength={8}
                      value={peso}
                      aria-invalid={errores.peso ? true : undefined}
                      aria-describedby={errores.peso ? `${uid}-peso-error` : undefined}
                      onChange={(e) => {
                        setPeso(e.target.value.replace(/[^\d.,]/g, ""));
                        setErrores((x) => ({ ...x, peso: undefined }));
                        setCotizacion(null);
                      }}
                    />
                    <span className={s.sufijo} aria-hidden>
                      kg
                    </span>
                  </div>
                  {errores.peso && (
                    <p id={`${uid}-peso-error`} role="alert" className={s.error}>
                      {errores.peso}
                    </p>
                  )}
                </div>
              </div>
              <div className={s.accion}>
                <button
                  type="submit"
                  className="s-boton s-boton--sol s-boton--lg"
                  aria-busy={cotizando || undefined}
                  disabled={cotizando}
                >
                  <Scales aria-hidden weight="bold" />
                  {cotizando ? "Cotizando…" : "Cotizar envío"}
                </button>
              </div>
            </form>
            <div aria-live="polite" className={s.resultados}>
              {cotizacion && (
                <ResultadoEnvio estado={cotizacion.estado} origen={cotizacion.origen} destino={cotizacion.destino} />
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
