"use client";

import { useId, useMemo, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { CalendarBlank, CaretDown, CaretUp, MapPin, Plus, Sparkle, Trash } from "@phosphor-icons/react";
import {
  cambiarEstadoPaquete,
  guardarPaquete,
  guardarSalidaPaquete,
} from "@/app/cooperativas/(panel)/paquetes/actions";
import { AvisoError } from "@/components/aviso-error";
import { BarraAccionFija } from "@/components/barra-accion-fija";
import {
  CIUDAD_VACIA,
  CiudadField,
  FechaField,
  HoraField,
  MontoField,
  type ValorCiudad,
} from "@/components/campos";
import { SegmentedControl } from "@/components/segmented-control";
import { TonoBadge } from "@/components/status-badge";
import { useTasaBCV } from "@/components/tasa-bcv-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { avisarError, avisarExito } from "@/lib/avisos";
import { ciudadVE, normalizarCiudad } from "@/lib/ciudades";
import { CIUDADES_POR_ESTADO, ESTADOS_VENEZUELA } from "@/lib/data/venezuela";
import { fechaTasaCorta, formatBs, formatNumeroVE, leerMonto, usdABs } from "@/lib/dinero";
import { hoyVE, sumarDiasVE } from "@/lib/fechas";
import {
  DESTINOS_RAPIDOS_VE,
  type DatosPaqueteExtraidos,
} from "@/lib/paquetes/extraer-flyer";
import { subirFotoPaquete } from "@/lib/paquetes/fotos";
import {
  calcularFechaFin,
  limpiarListaTextos,
  validarPaqueteInput,
  validarSalidaInput,
} from "@/lib/paquetes/validacion";
import {
  ETIQUETA_TIPO_DURACION,
  LIMITES_PAQUETE,
  type GuardarPaqueteInput,
  type ItemItinerario,
  type Paquete,
  type TipoDuracionPaquete,
} from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import {
  MSG_SIN_CONEXION,
  estaSinConexion,
  resolverCiudadDestinoClave,
  resolverEstadoDestinoClave,
} from "./helpers";
import { ImportarFlyerCard } from "./importar-flyer-card";

const OPCIONES_TIPO_DURACION: { valor: TipoDuracionPaquete; etiqueta: string }[] = [
  { valor: "FULL_DAY", etiqueta: ETIQUETA_TIPO_DURACION.FULL_DAY },
  { valor: "MULTI_DIA", etiqueta: ETIQUETA_TIPO_DURACION.MULTI_DIA },
];

const ITEMS_ESTADOS = Object.fromEntries(ESTADOS_VENEZUELA.map((e) => [e.value, e.label]));
const CHIPS_CUPOS_RAPIDOS = [10, 15, 20, 30] as const;

const SUGERENCIAS_INCLUYE = [
  "Transporte ida y vuelta",
  "Hospedaje",
  "Comidas",
  "Almuerzo",
  "Desayuno",
  "Traslado en lancha",
  "Guía turístico",
  "Hidratación",
  "Animación",
  "Seguro de viaje",
] as const;

const SUGERENCIAS_NO_INCLUYE = [
  "Bebidas alcohólicas",
  "Propinas",
  "Gastos personales",
  "Comidas no especificadas",
] as const;

function aEnteroOpcional(texto: string): number {
  const limpio = texto.trim();
  if (!/^\d+$/.test(limpio)) return Number.NaN;
  return Number.parseInt(limpio, 10);
}

function inicializarCiudadSalida(ciudadRaw: string | null): ValorCiudad {
  if (!ciudadRaw) return CIUDAD_VACIA;
  const encontrada = ciudadVE(ciudadRaw);
  if (encontrada) {
    return { estado: encontrada.estado.clave, ciudad: encontrada.ciudad.clave };
  }
  return { estado: "", ciudad: normalizarCiudad(ciudadRaw) || ciudadRaw };
}

function proximoSabadoIso(baseIso: string): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const diff = (6 - dow + 7) % 7;
  return sumarDiasVE(baseIso, diff === 0 ? 7 : diff);
}

function ListaTextosEditor({
  id,
  label,
  descripcion,
  placeholder,
  sugerencias = [],
  items,
  max,
  disabled,
  error,
  onChange,
}: {
  id: string;
  label: string;
  descripcion?: string;
  placeholder: string;
  sugerencias?: readonly string[];
  items: string[];
  max: number;
  disabled: boolean;
  error?: string;
  onChange(items: string[]): void;
}) {
  const [borrador, setBorrador] = useState("");
  const alcanzadoLimite = items.length >= max;

  const agregarTexto = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio || disabled || alcanzadoLimite) return;
    const existe = items.some((i) => i.toLowerCase() === limpio.toLowerCase());
    if (existe) return;
    onChange([...items, limpio]);
  };

  const agregar = () => {
    const limpio = borrador.trim();
    if (!limpio || disabled || alcanzadoLimite) return;
    agregarTexto(limpio);
    setBorrador("");
  };

  const alPulsarTecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      agregar();
    }
  };

  const quitar = (indice: number) => {
    onChange(items.filter((_, idx) => idx !== indice));
  };

  const sugerenciasDisponibles = sugerencias.filter(
    (s) => !items.some((i) => i.toLowerCase() === s.toLowerCase())
  );

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {descripcion && (
        <FieldDescription>
          {descripcion} ({items.length} / {max})
        </FieldDescription>
      )}
      {!disabled && sugerenciasDisponibles.length > 0 && !alcanzadoLimite && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Sugerencias rápidas para ${label}`}>
          {sugerenciasDisponibles.map((sug) => (
            <Button
              key={sug}
              type="button"
              variant="outline"
              size="sm"
              onClick={() => agregarTexto(sug)}
              className="h-8 rounded-full px-3 text-[13px] font-medium"
            >
              <Plus className="size-3.5" aria-hidden />
              {sug}
            </Button>
          ))}
        </div>
      )}
      {!disabled && (
        <div className="flex gap-2">
          <Input
            id={id}
            value={borrador}
            placeholder={placeholder}
            disabled={alcanzadoLimite}
            maxLength={120}
            enterKeyHint="done"
            onChange={(e) => setBorrador(e.target.value)}
            onKeyDown={alPulsarTecla}
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={alcanzadoLimite || !borrador.trim()}
            onClick={agregar}
            className="shrink-0"
          >
            <Plus aria-hidden />
            Agregar
          </Button>
        </div>
      )}
      {items.length > 0 ? (
        <ul className="mt-1 flex flex-wrap gap-2" aria-label={label}>
          {items.map((item, idx) => (
            <li
              key={`${item}-${idx}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface py-1 pr-1.5 pl-3.5 text-[14px] text-foreground"
            >
              <span className="break-words">{item}</span>
              {!disabled && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar ${item}`}
                  onClick={() => quitar(idx)}
                  className="size-7 rounded-full text-muted-foreground hover:text-destructive-text"
                >
                  <Trash className="size-3.5" aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        disabled && (
          <p className="rounded-md bg-surface px-4 py-3 text-[15px] text-muted-foreground">
            Sin elementos registrados.
          </p>
        )
      )}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

export function TabInformacion({
  modo,
  paquete,
  cooperativaId,
  esAdmin,
  onGuardado,
}: {
  modo: "crear" | "editar";
  paquete: Paquete | null;
  cooperativaId: string;
  esAdmin: boolean;
  onGuardado(paquete: Paquete, meta?: { conSalidaCreada?: boolean; conPortadaSubida?: boolean }): void;
}) {
  const uid = useId();
  const id = (nombre: string) => `${uid}-${nombre}`;
  const tasa = useTasaBCV();
  const [guardando, startTransition] = useTransition();
  const [estadoGuardado, setEstadoGuardado] = useState<string | null>(null);

  const hoy = hoyVE();
  const proximoSabado = proximoSabadoIso(hoy);
  const estadoInicial = resolverEstadoDestinoClave(paquete?.estado_destino);
  const ciudadInicial = resolverCiudadDestinoClave(paquete?.ciudad_destino, estadoInicial);

  // Campos esenciales
  const [titulo, setTitulo] = useState(paquete?.titulo ?? "");
  const [estadoDestino, setEstadoDestino] = useState(estadoInicial);
  const [ciudadDestino, setCiudadDestino] = useState(ciudadInicial);
  const [tipoDuracion, setTipoDuracion] = useState<TipoDuracionPaquete>(
    paquete?.tipo_duracion ?? "FULL_DAY"
  );
  const [duracionDias, setDuracionDias] = useState(String(paquete?.duracion_dias ?? 1));
  const [duracionNoches, setDuracionNoches] = useState(String(paquete?.duracion_noches ?? 0));
  const [precioTexto, setPrecioTexto] = useState(
    paquete && paquete.precio_usd > 0 ? formatNumeroVE(paquete.precio_usd, 2) : ""
  );
  const [incluye, setIncluye] = useState<string[]>(paquete?.incluye ?? []);

  // Campos opcionales (plegados por defecto al crear si están vacíos)
  const [ciudadSalida, setCiudadSalida] = useState<ValorCiudad>(() =>
    inicializarCiudadSalida(paquete?.ciudad_salida ?? null)
  );
  const [puntoEncuentro, setPuntoEncuentro] = useState(paquete?.punto_encuentro ?? "");
  const [descripcionCorta, setDescripcionCorta] = useState(paquete?.descripcion_corta ?? "");
  const [descripcion, setDescripcion] = useState(paquete?.descripcion ?? "");
  const [noIncluye, setNoIncluye] = useState<string[]>(paquete?.no_incluye ?? []);
  const [recomendaciones, setRecomendaciones] = useState(paquete?.recomendaciones ?? "");
  const [politicaCancelacion, setPoliticaCancelacion] = useState(
    paquete?.politica_cancelacion ?? ""
  );
  const [itinerarioDetectado, setItinerarioDetectado] = useState<ItemItinerario[]>(
    paquete?.itinerario ?? []
  );

  // Flyer y primera salida rápida (solo en modo crear)
  const [archivoFlyer, setArchivoFlyer] = useState<File | null>(null);
  const [usarFlyerComoPortada, setUsarFlyerComoPortada] = useState(false);
  const [agregarPrimeraSalida, setAgregarPrimeraSalida] = useState(false);
  const [salidaFechaInicio, setSalidaFechaInicio] = useState(proximoSabado);
  const [salidaFechaFin, setSalidaFechaFin] = useState(proximoSabado);
  const [salidaHora, setSalidaHora] = useState("");
  const [salidaCupos, setSalidaCupos] = useState("20");
  const [salidaNotas, setSalidaNotas] = useState("");
  const [publicarAlCrear, setPublicarAlCrear] = useState(false);

  const [mostrarOpcionales, setMostrarOpcionales] = useState(modo === "editar");
  const [errores, setErrores] = useState<Partial<Record<string, string>>>({});
  const [errorServidor, setErrorServidor] = useState<string | null>(null);

  const opcionesCiudades = useMemo(() => {
    if (!estadoDestino) return [];
    const base = CIUDADES_POR_ESTADO[estadoDestino] ?? [];
    if (ciudadDestino && !base.some((c) => c.value === ciudadDestino)) {
      return [...base, { value: ciudadDestino, label: ciudadDestino }];
    }
    return base;
  }, [estadoDestino, ciudadDestino]);

  const itemsCiudades = useMemo(
    () => Object.fromEntries(opcionesCiudades.map((c) => [c.value, c.label])),
    [opcionesCiudades]
  );

  const precioNumerico = leerMonto(precioTexto);
  const precioBs =
    precioNumerico !== null && tasa ? usdABs(precioNumerico, tasa.tasa) : null;

  const opcionalesCompletados = useMemo(() => {
    let n = 0;
    if (ciudadSalida.ciudad.trim()) n += 1;
    if (puntoEncuentro.trim()) n += 1;
    if (descripcionCorta.trim()) n += 1;
    if (descripcion.trim()) n += 1;
    if (noIncluye.length > 0) n += 1;
    if (recomendaciones.trim()) n += 1;
    if (politicaCancelacion.trim()) n += 1;
    if (modo === "crear" && itinerarioDetectado.length > 0) n += 1;
    return n;
  }, [
    ciudadSalida.ciudad,
    puntoEncuentro,
    descripcionCorta,
    descripcion,
    noIncluye.length,
    recomendaciones,
    politicaCancelacion,
    modo,
    itinerarioDetectado.length,
  ]);

  const limpiarError = (campo: string) => {
    if (errores[campo]) {
      setErrores((prev) => {
        const next = { ...prev };
        delete next[campo];
        return next;
      });
    }
  };

  const diasActualesNum =
    tipoDuracion === "FULL_DAY" ? 1 : Math.max(1, aEnteroOpcional(duracionDias) || 2);

  const cambiarTipoDuracion = (nuevo: TipoDuracionPaquete) => {
    setTipoDuracion(nuevo);
    limpiarError("tipo_duracion");
    limpiarError("duracion_dias");
    limpiarError("duracion_noches");
    if (nuevo === "FULL_DAY") {
      setDuracionDias("1");
      setDuracionNoches("0");
      if (salidaFechaInicio) setSalidaFechaFin(calcularFechaFin(salidaFechaInicio, 1));
    } else {
      const actualDias = aEnteroOpcional(duracionDias);
      const dias = !Number.isInteger(actualDias) || actualDias < 2 ? 2 : actualDias;
      setDuracionDias(String(dias));
      if (!Number.isInteger(actualDias) || actualDias < 2) setDuracionNoches("1");
      if (salidaFechaInicio) setSalidaFechaFin(calcularFechaFin(salidaFechaInicio, dias));
    }
  };

  const aplicarDatosFlyer = (datos: DatosPaqueteExtraidos) => {
    if (datos.titulo) {
      setTitulo(datos.titulo);
      limpiarError("titulo");
    }
    if (datos.estado_destino) {
      setEstadoDestino(datos.estado_destino);
      limpiarError("estado_destino");
      if (datos.ciudad_destino) {
        setCiudadDestino(datos.ciudad_destino);
        limpiarError("ciudad_destino");
      }
    }
    if (datos.precio_usd !== null && datos.precio_usd > 0) {
      setPrecioTexto(formatNumeroVE(datos.precio_usd, 2));
      limpiarError("precio_usd");
    }
    if (datos.tipo_duracion) {
      setTipoDuracion(datos.tipo_duracion);
      if (datos.tipo_duracion === "FULL_DAY") {
        setDuracionDias("1");
        setDuracionNoches("0");
      } else {
        setDuracionDias(String(datos.duracion_dias ?? 2));
        setDuracionNoches(String(datos.duracion_noches ?? Math.max(0, (datos.duracion_dias ?? 2) - 1)));
      }
    }
    if (datos.incluye.length > 0) setIncluye(datos.incluye);
    if (datos.no_incluye.length > 0) setNoIncluye(datos.no_incluye);
    if (datos.ciudad_salida) setCiudadSalida(inicializarCiudadSalida(datos.ciudad_salida));
    if (datos.punto_encuentro) setPuntoEncuentro(datos.punto_encuentro);
    if (datos.descripcion_corta) setDescripcionCorta(datos.descripcion_corta);
    if (datos.descripcion) setDescripcion(datos.descripcion);
    if (datos.recomendaciones) setRecomendaciones(datos.recomendaciones);
    if (datos.politica_cancelacion) setPoliticaCancelacion(datos.politica_cancelacion);
    if (datos.itinerario.length > 0) setItinerarioDetectado(datos.itinerario);

    if (modo === "crear" && datos.salida_sugerida) {
      setAgregarPrimeraSalida(true);
      setSalidaFechaInicio(datos.salida_sugerida.fecha_inicio);
      setSalidaFechaFin(datos.salida_sugerida.fecha_fin);
      setSalidaHora(datos.salida_sugerida.hora_salida ?? "");
      setSalidaCupos(String(datos.salida_sugerida.cupos_totales));
      setSalidaNotas(datos.salida_sugerida.notas ?? "");
    }
  };

  const manejarEnvio = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!esAdmin || guardando) return;
    setErrorServidor(null);

    const payload: GuardarPaqueteInput = {
      id: paquete?.id ?? null,
      titulo: titulo.trim(),
      descripcion_corta: descripcionCorta.trim() || null,
      descripcion: descripcion.trim() || null,
      estado_destino: estadoDestino.trim(),
      ciudad_destino: ciudadDestino.trim(),
      ciudad_salida: ciudadSalida.ciudad.trim() || null,
      punto_encuentro: puntoEncuentro.trim() || null,
      tipo_duracion: tipoDuracion,
      duracion_dias: tipoDuracion === "FULL_DAY" ? 1 : aEnteroOpcional(duracionDias),
      duracion_noches: tipoDuracion === "FULL_DAY" ? 0 : aEnteroOpcional(duracionNoches),
      precio_usd: precioNumerico ?? Number.NaN,
      incluye: limpiarListaTextos(incluye, LIMITES_PAQUETE.MAX_INCLUYE),
      no_incluye: limpiarListaTextos(noIncluye, LIMITES_PAQUETE.MAX_NO_INCLUYE),
      itinerario: modo === "crear" ? itinerarioDetectado : (paquete?.itinerario ?? []),
      recomendaciones: recomendaciones.trim() || null,
      politica_cancelacion: politicaCancelacion.trim() || null,
      fotos: paquete?.fotos ?? [],
    };

    const validacion = validarPaqueteInput(payload);
    const erroresTotales: Partial<Record<string, string>> = { ...validacion.errores };

    // Validar también la primera salida si está activada en modo crear
    const cuposSalidaNum = aEnteroOpcional(salidaCupos);
    if (modo === "crear" && agregarPrimeraSalida) {
      const valSalida = validarSalidaInput(
        {
          id: null,
          paquete_id: "00000000-0000-0000-0000-000000000000",
          fecha_inicio: salidaFechaInicio.trim(),
          fecha_fin: salidaFechaFin.trim(),
          hora_salida: salidaHora.trim() || null,
          cupos_totales: cuposSalidaNum,
          precio_override_usd: null,
          notas: salidaNotas.trim() || null,
        },
        true
      );
      if (valSalida.errores.fecha_inicio) erroresTotales.salida_fecha_inicio = valSalida.errores.fecha_inicio;
      if (valSalida.errores.fecha_fin) erroresTotales.salida_fecha_fin = valSalida.errores.fecha_fin;
      if (valSalida.errores.hora_salida) erroresTotales.salida_hora = valSalida.errores.hora_salida;
      if (valSalida.errores.cupos_totales) erroresTotales.salida_cupos = valSalida.errores.cupos_totales;
    }

    if (Object.keys(erroresTotales).length > 0) {
      setErrores(erroresTotales);
      if (
        erroresTotales.descripcion_corta ||
        erroresTotales.descripcion ||
        erroresTotales.punto_encuentro ||
        erroresTotales.recomendaciones ||
        erroresTotales.politica_cancelacion
      ) {
        setMostrarOpcionales(true);
      }
      avisarError("Revisa los campos marcados antes de guardar.");
      const mapaFoco: Record<string, string> = {
        titulo: id("titulo"),
        estado_destino: id("estado-destino"),
        ciudad_destino: id("ciudad-destino"),
        duracion_dias: id("dias"),
        duracion_noches: id("noches"),
        precio_usd: id("precio-usd"),
        salida_fecha_inicio: id("salida-fecha-inicio"),
        salida_fecha_fin: id("salida-fecha-fin"),
        salida_cupos: id("salida-cupos"),
      };
      const primeraClave = Object.keys(erroresTotales).find((k) => mapaFoco[k]);
      if (primeraClave) {
        document.getElementById(mapaFoco[primeraClave])?.focus();
      }
      return;
    }

    if (estaSinConexion()) {
      setErrorServidor(MSG_SIN_CONEXION);
      return;
    }

    setErrores({});
    startTransition(async () => {
      try {
        setEstadoGuardado("Guardando paquete…");
        const res = await guardarPaquete(payload);
        if (!res.success) {
          setErrorServidor(res.error);
          if (typeof res.detalle?.campo === "string") {
            setErrores({ [res.detalle.campo]: res.error });
          }
          return;
        }

        let paqueteFinal = res.data;
        let conPortadaSubida = false;
        let conSalidaCreada = false;

        // 1. Subir flyer como foto de portada en el mismo clic
        if (modo === "crear" && archivoFlyer && usarFlyerComoPortada) {
          setEstadoGuardado("Subiendo portada…");
          const subida = await subirFotoPaquete({
            archivo: archivoFlyer,
            cooperativaId,
            paqueteId: paqueteFinal.id,
          });
          if (subida.path) {
            const conFoto = await guardarPaquete({
              ...payload,
              id: paqueteFinal.id,
              fotos: [subida.path],
            });
            if (conFoto.success) {
              paqueteFinal = conFoto.data;
              conPortadaSubida = true;
            }
          }
        }

        // 2. Crear primera salida automáticamente si estaba activada
        if (modo === "crear" && agregarPrimeraSalida) {
          setEstadoGuardado("Programando salida…");
          const salRes = await guardarSalidaPaquete({
            id: null,
            paquete_id: paqueteFinal.id,
            fecha_inicio: salidaFechaInicio.trim(),
            fecha_fin: salidaFechaFin.trim(),
            hora_salida: salidaHora.trim() || null,
            cupos_totales: cuposSalidaNum,
            precio_override_usd: null,
            notas: salidaNotas.trim() || null,
          });
          if (salRes.success) {
            conSalidaCreada = true;
          }
        }

        // 3. Publicar si el usuario lo activó
        if (modo === "crear" && publicarAlCrear) {
          setEstadoGuardado("Publicando…");
          const pub = await cambiarEstadoPaquete(paqueteFinal.id, "PUBLICADO");
          if (pub.success) {
            paqueteFinal = pub.data;
            avisarExito("Paquete creado y publicado en EnBus.");
          } else {
            avisarExito(`Paquete guardado como borrador (${pub.error}).`);
          }
        } else if (modo === "crear") {
          const extras: string[] = [];
          if (conPortadaSubida) extras.push("portada");
          if (conSalidaCreada) extras.push("primera salida");
          avisarExito(
            extras.length > 0
              ? `Paquete creado con ${extras.join(" y ")}.`
              : "Paquete creado. Ahora puedes subir fotos y programar fechas de salida."
          );
        } else {
          avisarExito("Cambios guardados.");
        }

        onGuardado(paqueteFinal, { conSalidaCreada, conPortadaSubida });
      } finally {
        setEstadoGuardado(null);
      }
    });
  };

  const bloqueado = !esAdmin || guardando;

  return (
    <form onSubmit={manejarEnvio} noValidate className="flex flex-col gap-6">
      {errorServidor && <AvisoError>{errorServidor}</AvisoError>}

      {modo === "crear" && esAdmin && (
        <ImportarFlyerCard
          disabled={bloqueado}
          usarComoPortada={usarFlyerComoPortada}
          onUsarComoPortadaChange={setUsarFlyerComoPortada}
          onArchivoSeleccionado={setArchivoFlyer}
          onDatosExtraidos={aplicarDatosFlyer}
        />
      )}

      {/* Bloque 1: Lo esencial (4 campos rápidos) */}
      <Card>
        <CardHeader>
          <CardTitle>Datos esenciales</CardTitle>
          <CardDescription>
            Solo necesitas título, destino, precio y lo que incluye. El resto es opcional.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor={id("titulo")}>
                Título del paquete <span className="text-destructive-text" aria-hidden>*</span>
              </FieldLabel>
              <Input
                id={id("titulo")}
                value={titulo}
                disabled={bloqueado}
                required
                maxLength={LIMITES_PAQUETE.MAX_TITULO}
                placeholder="Ej. Tour Chichiriviche · Parque Nacional Morrocoy"
                aria-invalid={errores.titulo ? true : undefined}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  limpiarError("titulo");
                }}
              />
              {errores.titulo && <FieldError>{errores.titulo}</FieldError>}
            </Field>

            {/* Destinos rápidos en 1 clic */}
            {!bloqueado && (
              <div className="flex flex-col gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground">
                  <MapPin className="size-3.5" aria-hidden />
                  Destinos frecuentes (1 clic)
                </span>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Destinos populares de Venezuela">
                  {DESTINOS_RAPIDOS_VE.map((dest) => {
                    const activo = estadoDestino === dest.estado && ciudadDestino === dest.ciudad;
                    return (
                      <Button
                        key={dest.etiqueta}
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-pressed={activo}
                        className={cn(
                          "h-8 rounded-full px-3 text-[13px]",
                          activo &&
                            "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                        )}
                        onClick={() => {
                          setEstadoDestino(dest.estado);
                          setCiudadDestino(dest.ciudad);
                          limpiarError("estado_destino");
                          limpiarError("ciudad_destino");
                        }}
                      >
                        {dest.etiqueta}
                      </Button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={id("estado-destino")}>
                  Estado <span className="text-destructive-text" aria-hidden>*</span>
                </FieldLabel>
                <Select
                  value={estadoDestino || null}
                  disabled={bloqueado}
                  items={ITEMS_ESTADOS}
                  onValueChange={(v) => {
                    const nuevo = v ? String(v) : "";
                    setEstadoDestino(nuevo);
                    setCiudadDestino("");
                    limpiarError("estado_destino");
                    limpiarError("ciudad_destino");
                  }}
                >
                  <SelectTrigger
                    id={id("estado-destino")}
                    className="w-full"
                    aria-invalid={errores.estado_destino ? true : undefined}
                  >
                    <SelectValue placeholder="Elige el estado" />
                  </SelectTrigger>
                  <SelectContent>
                    {ESTADOS_VENEZUELA.map((e) => (
                      <SelectItem key={e.value} value={e.value}>
                        {e.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errores.estado_destino && <FieldError>{errores.estado_destino}</FieldError>}
              </Field>

              <Field>
                <FieldLabel htmlFor={id("ciudad-destino")}>
                  Ciudad <span className="text-destructive-text" aria-hidden>*</span>
                </FieldLabel>
                <Select
                  value={ciudadDestino || null}
                  disabled={bloqueado || !estadoDestino}
                  items={itemsCiudades}
                  onValueChange={(v) => {
                    setCiudadDestino(v ? String(v) : "");
                    limpiarError("ciudad_destino");
                  }}
                >
                  <SelectTrigger
                    id={id("ciudad-destino")}
                    className="w-full"
                    aria-invalid={errores.ciudad_destino ? true : undefined}
                  >
                    <SelectValue
                      placeholder={
                        estadoDestino
                          ? "Elige la ciudad"
                          : "Primero elige el estado"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {opcionesCiudades.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errores.ciudad_destino && <FieldError>{errores.ciudad_destino}</FieldError>}
              </Field>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <MontoField
                id={id("precio-usd")}
                label="Precio por persona *"
                moneda="USD"
                value={precioTexto}
                disabled={bloqueado}
                required
                error={errores.precio_usd}
                ayuda={
                  precioBs !== null && tasa
                    ? `≈ ${formatBs(precioBs)} · BCV ${fechaTasaCorta(tasa.fecha)}`
                    : tasa
                      ? `Tasa BCV: ${formatNumeroVE(tasa.tasa)} Bs/USD`
                      : undefined
                }
                onChange={(texto) => {
                  setPrecioTexto(texto);
                  limpiarError("precio_usd");
                }}
              />

              <Field>
                <FieldLabel>Duración</FieldLabel>
                <SegmentedControl
                  value={tipoDuracion}
                  opciones={OPCIONES_TIPO_DURACION}
                  etiqueta="Tipo de duración del paquete"
                  bloque
                  onChange={(valor) => {
                    if (!bloqueado) cambiarTipoDuracion(valor);
                  }}
                  className={bloqueado ? "pointer-events-none opacity-60" : undefined}
                />
                {errores.tipo_duracion && <FieldError>{errores.tipo_duracion}</FieldError>}
              </Field>
            </div>

            {tipoDuracion === "MULTI_DIA" && (
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={id("dias")}>Días</FieldLabel>
                  <Input
                    id={id("dias")}
                    type="text"
                    inputMode="numeric"
                    value={duracionDias}
                    disabled={bloqueado}
                    placeholder="Ej. 2"
                    className="tabular-nums"
                    aria-invalid={errores.duracion_dias ? true : undefined}
                    onChange={(e) => {
                      const soloDigitos = e.target.value.replace(/\D/g, "").slice(0, 2);
                      setDuracionDias(soloDigitos);
                      limpiarError("duracion_dias");
                      const d = aEnteroOpcional(soloDigitos);
                      if (Number.isInteger(d) && d >= 2) {
                        setDuracionNoches(String(d - 1));
                        if (salidaFechaInicio) {
                          setSalidaFechaFin(calcularFechaFin(salidaFechaInicio, d));
                        }
                      }
                    }}
                  />
                  {errores.duracion_dias && <FieldError>{errores.duracion_dias}</FieldError>}
                </Field>

                <Field>
                  <FieldLabel htmlFor={id("noches")}>Noches</FieldLabel>
                  <Input
                    id={id("noches")}
                    type="text"
                    inputMode="numeric"
                    value={duracionNoches}
                    disabled={bloqueado}
                    placeholder="Ej. 1"
                    className="tabular-nums"
                    aria-invalid={errores.duracion_noches ? true : undefined}
                    onChange={(e) => {
                      const soloDigitos = e.target.value.replace(/\D/g, "").slice(0, 2);
                      setDuracionNoches(soloDigitos);
                      limpiarError("duracion_noches");
                    }}
                  />
                  {errores.duracion_noches && <FieldError>{errores.duracion_noches}</FieldError>}
                </Field>
              </div>
            )}

            <ListaTextosEditor
              id={id("incluye")}
              label="Qué incluye"
              placeholder="Ej. Transporte A/A con WiFi"
              sugerencias={SUGERENCIAS_INCLUYE}
              items={incluye}
              max={LIMITES_PAQUETE.MAX_INCLUYE}
              disabled={bloqueado}
              error={errores.incluye}
              onChange={(lista) => {
                setIncluye(lista);
                limpiarError("incluye");
              }}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      {/* Bloque 2 (solo al crear): Primera fecha de salida integrada en 1 paso */}
      {modo === "crear" && esAdmin && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2">
                <CalendarBlank className="size-5 text-muted-foreground" aria-hidden />
                Primera fecha de salida
                {agregarPrimeraSalida && <TonoBadge tono="exito">Lista al crear</TonoBadge>}
              </CardTitle>
              <CardDescription>
                Agrégala aquí para empezar a vender de inmediato sin cambiar de pestaña.
              </CardDescription>
            </div>
            <Switch
              checked={agregarPrimeraSalida}
              onCheckedChange={setAgregarPrimeraSalida}
              disabled={bloqueado}
              aria-label="Agregar primera fecha de salida ahora"
            />
          </CardHeader>

          {agregarPrimeraSalida && (
            <CardContent>
              <FieldGroup className="gap-4">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Fechas rápidas de salida">
                  {[
                    { label: "Mañana", valor: sumarDiasVE(hoy, 1) },
                    { label: "Próximo sábado", valor: proximoSabado },
                    { label: "En 15 días", valor: sumarDiasVE(hoy, 15) },
                  ].map((op) => {
                    const activo = salidaFechaInicio === op.valor;
                    return (
                      <Button
                        key={op.label}
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-pressed={activo}
                        disabled={bloqueado}
                        className={cn(
                          "h-8 rounded-full px-3 text-[13px]",
                          activo &&
                            "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                        )}
                        onClick={() => {
                          setSalidaFechaInicio(op.valor);
                          setSalidaFechaFin(calcularFechaFin(op.valor, diasActualesNum));
                          limpiarError("salida_fecha_inicio");
                          limpiarError("salida_fecha_fin");
                        }}
                      >
                        {op.label}
                      </Button>
                    );
                  })}
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <FechaField
                    id={id("salida-fecha-inicio")}
                    label="Fecha de inicio *"
                    value={salidaFechaInicio}
                    min={hoy}
                    disabled={bloqueado}
                    error={errores.salida_fecha_inicio}
                    onChange={(v) => {
                      setSalidaFechaInicio(v);
                      if (v) setSalidaFechaFin(calcularFechaFin(v, diasActualesNum));
                      limpiarError("salida_fecha_inicio");
                      limpiarError("salida_fecha_fin");
                    }}
                  />

                  <FechaField
                    id={id("salida-fecha-fin")}
                    label="Fecha de cierre *"
                    value={salidaFechaFin}
                    min={salidaFechaInicio || hoy}
                    disabled={bloqueado}
                    error={errores.salida_fecha_fin}
                    onChange={(v) => {
                      setSalidaFechaFin(v);
                      limpiarError("salida_fecha_fin");
                    }}
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <HoraField
                    id={id("salida-hora")}
                    label="Hora de salida"
                    opcional
                    value={salidaHora}
                    disabled={bloqueado}
                    error={errores.salida_hora}
                    onChange={(v) => {
                      setSalidaHora(v);
                      limpiarError("salida_hora");
                    }}
                  />

                  <Field>
                    <FieldLabel htmlFor={id("salida-cupos")}>Cupos disponibles *</FieldLabel>
                    <Input
                      id={id("salida-cupos")}
                      type="text"
                      inputMode="numeric"
                      value={salidaCupos}
                      disabled={bloqueado}
                      placeholder="Ej. 20"
                      className="tabular-nums"
                      aria-invalid={errores.salida_cupos ? true : undefined}
                      onChange={(e) => {
                        setSalidaCupos(e.target.value.replace(/\D/g, "").slice(0, 3));
                        limpiarError("salida_cupos");
                      }}
                    />
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cupos frecuentes">
                      {CHIPS_CUPOS_RAPIDOS.map((c) => (
                        <Button
                          key={c}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={bloqueado}
                          aria-pressed={salidaCupos === String(c)}
                          className={cn(
                            "h-7 rounded-full px-2.5 text-xs tabular-nums",
                            salidaCupos === String(c) &&
                              "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                          )}
                          onClick={() => {
                            setSalidaCupos(String(c));
                            limpiarError("salida_cupos");
                          }}
                        >
                          {c}
                        </Button>
                      ))}
                    </div>
                    {errores.salida_cupos && <FieldError>{errores.salida_cupos}</FieldError>}
                  </Field>
                </div>

                {salidaNotas && (
                  <p className="rounded-md bg-surface px-3.5 py-2.5 text-[13px] text-muted-foreground">
                    Nota detectada para la salida: <span className="font-medium text-foreground">{salidaNotas}</span>
                  </p>
                )}
              </FieldGroup>
            </CardContent>
          )}
        </Card>
      )}

      {/* Bloque 3: Más detalles opcionales (plegable para mantener la pantalla limpia) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex flex-wrap items-center gap-2">
              Más detalles (opcional)
              {opcionalesCompletados > 0 && (
                <TonoBadge tono="neutro">
                  {opcionalesCompletados} {opcionalesCompletados === 1 ? "dato" : "datos"}
                </TonoBadge>
              )}
            </CardTitle>
            <CardDescription>
              Ciudad de salida, descripciones, no incluye, recomendaciones y políticas.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="default"
            aria-expanded={mostrarOpcionales}
            onClick={() => setMostrarOpcionales((v) => !v)}
          >
            {mostrarOpcionales ? "Ocultar" : "Mostrar"}
            {mostrarOpcionales ? <CaretUp aria-hidden /> : <CaretDown aria-hidden />}
          </Button>
        </CardHeader>

        {mostrarOpcionales && (
          <CardContent>
            <FieldGroup className="gap-5">
              <div className="grid gap-4 md:grid-cols-2">
                <CiudadField
                  id={id("ciudad-salida")}
                  label="Ciudad de salida"
                  value={ciudadSalida}
                  opcional
                  disabled={bloqueado}
                  placeholder="Ej. Caracas"
                  ayuda="Desde dónde parte el grupo habitualmente."
                  onChange={(valor) => setCiudadSalida(valor)}
                />

                <Field>
                  <FieldLabel htmlFor={id("punto-encuentro")}>
                    Punto de encuentro <span className="font-normal text-muted-foreground">(opcional)</span>
                  </FieldLabel>
                  <Input
                    id={id("punto-encuentro")}
                    value={puntoEncuentro}
                    disabled={bloqueado}
                    maxLength={LIMITES_PAQUETE.MAX_PUNTO_ENCUENTRO}
                    placeholder="Ej. Salidas desde Caracas, Los Teques, Maracay y Valencia"
                    aria-invalid={errores.punto_encuentro ? true : undefined}
                    onChange={(e) => {
                      setPuntoEncuentro(e.target.value);
                      limpiarError("punto_encuentro");
                    }}
                  />
                  {errores.punto_encuentro && <FieldError>{errores.punto_encuentro}</FieldError>}
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor={id("desc-corta")}>
                  Descripción corta <span className="font-normal text-muted-foreground">(opcional)</span>
                </FieldLabel>
                <Textarea
                  id={id("desc-corta")}
                  rows={2}
                  value={descripcionCorta}
                  disabled={bloqueado}
                  maxLength={LIMITES_PAQUETE.MAX_DESC_CORTA}
                  placeholder="Ej. 2 días y 1 noche recorriendo los mejores cayos del Parque Nacional Morrocoy."
                  aria-invalid={errores.descripcion_corta ? true : undefined}
                  onChange={(e) => {
                    setDescripcionCorta(e.target.value);
                    limpiarError("descripcion_corta");
                  }}
                />
                <FieldDescription>
                  {descripcionCorta.length} / {LIMITES_PAQUETE.MAX_DESC_CORTA} caracteres
                </FieldDescription>
                {errores.descripcion_corta && <FieldError>{errores.descripcion_corta}</FieldError>}
              </Field>

              <Field>
                <FieldLabel htmlFor={id("desc-completa")}>
                  Descripción completa <span className="font-normal text-muted-foreground">(opcional)</span>
                </FieldLabel>
                <Textarea
                  id={id("desc-completa")}
                  rows={4}
                  value={descripcion}
                  disabled={bloqueado}
                  maxLength={LIMITES_PAQUETE.MAX_DESC}
                  placeholder="Ej. Visitaremos Cayo Sal, Paseo a las Cuevas, Cayo Sombrero y Los Juanes…"
                  aria-invalid={errores.descripcion ? true : undefined}
                  onChange={(e) => {
                    setDescripcion(e.target.value);
                    limpiarError("descripcion");
                  }}
                />
                {errores.descripcion && <FieldError>{errores.descripcion}</FieldError>}
              </Field>

              <ListaTextosEditor
                id={id("no-incluye")}
                label="No incluye"
                placeholder="Ej. Bebidas alcohólicas"
                sugerencias={SUGERENCIAS_NO_INCLUYE}
                items={noIncluye}
                max={LIMITES_PAQUETE.MAX_NO_INCLUYE}
                disabled={bloqueado}
                error={errores.no_incluye}
                onChange={(lista) => {
                  setNoIncluye(lista);
                  limpiarError("no_incluye");
                }}
              />

              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor={id("recomendaciones")}>
                    Recomendaciones <span className="font-normal text-muted-foreground">(opcional)</span>
                  </FieldLabel>
                  <Textarea
                    id={id("recomendaciones")}
                    rows={2}
                    value={recomendaciones}
                    disabled={bloqueado}
                    maxLength={LIMITES_PAQUETE.MAX_RECOMENDACIONES}
                    placeholder="Ej. Llevar protector solar, traje de baño y cédula."
                    aria-invalid={errores.recomendaciones ? true : undefined}
                    onChange={(e) => {
                      setRecomendaciones(e.target.value);
                      limpiarError("recomendaciones");
                    }}
                  />
                  {errores.recomendaciones && <FieldError>{errores.recomendaciones}</FieldError>}
                </Field>

                <Field>
                  <FieldLabel htmlFor={id("politica")}>
                    Política de cancelación <span className="font-normal text-muted-foreground">(opcional)</span>
                  </FieldLabel>
                  <Textarea
                    id={id("politica")}
                    rows={2}
                    value={politicaCancelacion}
                    disabled={bloqueado}
                    maxLength={LIMITES_PAQUETE.MAX_POLITICA}
                    placeholder="Ej. Reprogramaciones con al menos 72 horas de anticipación."
                    enterKeyHint="done"
                    aria-invalid={errores.politica_cancelacion ? true : undefined}
                    onChange={(e) => {
                      setPoliticaCancelacion(e.target.value);
                      limpiarError("politica_cancelacion");
                    }}
                  />
                  {errores.politica_cancelacion && (
                    <FieldError>{errores.politica_cancelacion}</FieldError>
                  )}
                </Field>
              </div>

              {modo === "crear" && itinerarioDetectado.length > 0 && (
                <div className="flex flex-col gap-2 rounded-xl bg-surface p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
                      <Sparkle weight="fill" className="size-4 text-accent-strong" aria-hidden />
                      Itinerario detectado del flyer ({itinerarioDetectado.length})
                    </p>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={bloqueado}
                      onClick={() => setItinerarioDetectado([])}
                    >
                      Quitar
                    </Button>
                  </div>
                  <ol className="flex flex-col gap-1.5 text-[13px] text-muted-foreground">
                    {itinerarioDetectado.map((act, i) => (
                      <li key={`${act.dia}-${i}`}>
                        <span className="font-semibold text-foreground">Día {act.dia}:</span> {act.titulo}
                        {act.detalle ? ` — ${act.detalle}` : ""}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </FieldGroup>
          </CardContent>
        )}
      </Card>

      {modo === "crear" && esAdmin && (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-card px-5 py-4 shadow-card">
          <div className="min-w-0">
            <p className="text-[15px] font-medium text-foreground">
              Publicar en la web al guardar
            </p>
            <p className="text-[13px] text-muted-foreground">
              Déjalo apagado si prefieres revisarlo en borrador primero.
            </p>
          </div>
          <Switch
            checked={publicarAlCrear}
            onCheckedChange={setPublicarAlCrear}
            disabled={bloqueado}
            aria-label="Publicar en la web al guardar"
          />
        </div>
      )}

      {esAdmin && (
        <BarraAccionFija
          resumen={
            precioBs !== null && precioNumerico !== null ? (
              <span className="tabular-nums">
                USD {formatNumeroVE(precioNumerico, 2)} · {formatBs(precioBs)}
              </span>
            ) : undefined
          }
        >
          <Button type="submit" size="xl" disabled={guardando} aria-busy={guardando || undefined}>
            {guardando && <Spinner size="sm" aria-hidden />}
            {guardando
              ? (estadoGuardado ?? "Guardando…")
              : modo === "crear"
                ? publicarAlCrear
                  ? "Crear y publicar"
                  : "Crear paquete"
                : "Guardar cambios"}
          </Button>
        </BarraAccionFija>
      )}
    </form>
  );
}
