"use client";

import { useId, useMemo, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { cambiarEstadoPaquete, guardarPaquete } from "@/app/cooperativas/(panel)/paquetes/actions";
import { AvisoError } from "@/components/aviso-error";
import { BarraAccionFija } from "@/components/barra-accion-fija";
import { CIUDAD_VACIA, CiudadField, MontoField, type ValorCiudad } from "@/components/campos";
import { SegmentedControl } from "@/components/segmented-control";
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
import { limpiarListaTextos, validarPaqueteInput } from "@/lib/paquetes/validacion";
import {
  ETIQUETA_TIPO_DURACION,
  LIMITES_PAQUETE,
  type GuardarPaqueteInput,
  type Paquete,
  type TipoDuracionPaquete,
} from "@/lib/types/paquetes";
import {
  MSG_SIN_CONEXION,
  estaSinConexion,
  resolverCiudadDestinoClave,
  resolverEstadoDestinoClave,
} from "./helpers";

const OPCIONES_TIPO_DURACION: { valor: TipoDuracionPaquete; etiqueta: string }[] = [
  { valor: "FULL_DAY", etiqueta: ETIQUETA_TIPO_DURACION.FULL_DAY },
  { valor: "MULTI_DIA", etiqueta: ETIQUETA_TIPO_DURACION.MULTI_DIA },
];

const ITEMS_ESTADOS = Object.fromEntries(ESTADOS_VENEZUELA.map((e) => [e.value, e.label]));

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

const SUGERENCIAS_INCLUYE = [
  "Transporte ida y vuelta",
  "Almuerzo",
  "Guía turístico",
  "Hidratación",
  "Traslado en lancha",
  "Desayuno",
  "Hospedaje",
  "Seguro de viaje",
] as const;

const SUGERENCIAS_NO_INCLUYE = [
  "Bebidas alcohólicas",
  "Propinas",
  "Gastos personales",
  "Comidas no especificadas",
] as const;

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
  descripcion: string;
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
      <FieldDescription>
        {descripcion} ({items.length} / {max})
      </FieldDescription>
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
        <ul className="mt-2 flex flex-col gap-2" aria-label={label}>
          {items.map((item, idx) => (
            <li
              key={`${item}-${idx}`}
              className="flex min-h-11 items-center justify-between gap-2 rounded-md bg-surface px-4 py-2 text-[15px] text-foreground"
            >
              <span className="min-w-0 flex-1 break-words">{item}</span>
              {!disabled && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Quitar ${item}`}
                  onClick={() => quitar(idx)}
                  className="shrink-0 text-muted-foreground hover:text-destructive-text"
                >
                  <Trash aria-hidden />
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
  esAdmin,
  onGuardado,
}: {
  modo: "crear" | "editar";
  paquete: Paquete | null;
  esAdmin: boolean;
  onGuardado(paquete: Paquete): void;
}) {
  const uid = useId();
  const id = (nombre: string) => `${uid}-${nombre}`;
  const tasa = useTasaBCV();
  const [guardando, startTransition] = useTransition();

  const estadoInicial = resolverEstadoDestinoClave(paquete?.estado_destino);
  const ciudadInicial = resolverCiudadDestinoClave(paquete?.ciudad_destino, estadoInicial);

  const [titulo, setTitulo] = useState(paquete?.titulo ?? "");
  const [estadoDestino, setEstadoDestino] = useState(estadoInicial);
  const [ciudadDestino, setCiudadDestino] = useState(ciudadInicial);
  const [ciudadSalida, setCiudadSalida] = useState<ValorCiudad>(() =>
    inicializarCiudadSalida(paquete?.ciudad_salida ?? null)
  );
  const [puntoEncuentro, setPuntoEncuentro] = useState(paquete?.punto_encuentro ?? "");
  const [tipoDuracion, setTipoDuracion] = useState<TipoDuracionPaquete>(
    paquete?.tipo_duracion ?? "FULL_DAY"
  );
  const [duracionDias, setDuracionDias] = useState(String(paquete?.duracion_dias ?? 1));
  const [duracionNoches, setDuracionNoches] = useState(String(paquete?.duracion_noches ?? 0));
  const [precioTexto, setPrecioTexto] = useState(
    paquete && paquete.precio_usd > 0 ? formatNumeroVE(paquete.precio_usd, 2) : ""
  );
  const [descripcionCorta, setDescripcionCorta] = useState(paquete?.descripcion_corta ?? "");
  const [descripcion, setDescripcion] = useState(paquete?.descripcion ?? "");
  const [incluye, setIncluye] = useState<string[]>(paquete?.incluye ?? []);
  const [noIncluye, setNoIncluye] = useState<string[]>(paquete?.no_incluye ?? []);
  const [recomendaciones, setRecomendaciones] = useState(paquete?.recomendaciones ?? "");
  const [politicaCancelacion, setPoliticaCancelacion] = useState(
    paquete?.politica_cancelacion ?? ""
  );
  const [publicarAlCrear, setPublicarAlCrear] = useState(false);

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

  const limpiarError = (campo: string) => {
    if (errores[campo]) {
      setErrores((prev) => {
        const next = { ...prev };
        delete next[campo];
        return next;
      });
    }
  };

  const cambiarTipoDuracion = (nuevo: TipoDuracionPaquete) => {
    setTipoDuracion(nuevo);
    limpiarError("tipo_duracion");
    limpiarError("duracion_dias");
    limpiarError("duracion_noches");
    if (nuevo === "FULL_DAY") {
      setDuracionDias("1");
      setDuracionNoches("0");
    } else {
      const actualDias = aEnteroOpcional(duracionDias);
      if (!Number.isInteger(actualDias) || actualDias < 2) {
        setDuracionDias("2");
        setDuracionNoches("1");
      }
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
      itinerario: paquete?.itinerario ?? [],
      recomendaciones: recomendaciones.trim() || null,
      politica_cancelacion: politicaCancelacion.trim() || null,
      fotos: paquete?.fotos ?? [],
    };

    const validacion = validarPaqueteInput(payload);
    if (!validacion.valido) {
      setErrores(validacion.errores);
      avisarError("Revisa los campos marcados antes de guardar.");
      const mapaFoco: Record<string, string> = {
        titulo: id("titulo"),
        estado_destino: id("estado-destino"),
        ciudad_destino: id("ciudad-destino"),
        duracion_dias: id("dias"),
        duracion_noches: id("noches"),
        precio_usd: id("precio-usd"),
        descripcion_corta: id("desc-corta"),
        descripcion: id("desc-completa"),
      };
      const primeraClave = Object.keys(validacion.errores).find((k) => mapaFoco[k]);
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
      const res = await guardarPaquete(payload);
      if (!res.success) {
        setErrorServidor(res.error);
        if (typeof res.detalle?.campo === "string") {
          setErrores({ [res.detalle.campo]: res.error });
        }
        return;
      }

      let paqueteFinal = res.data;
      if (modo === "crear" && publicarAlCrear) {
        const pub = await cambiarEstadoPaquete(res.data.id, "PUBLICADO");
        if (pub.success) {
          paqueteFinal = pub.data;
          avisarExito("Paquete creado y publicado en la web. Ahora agrega fotos y fechas de salida.");
        } else {
          avisarExito(
            `Paquete guardado como borrador (${pub.error} Puedes publicarlo cuando lo completes).`
          );
        }
      } else {
        avisarExito(
          modo === "crear"
            ? "Paquete creado como borrador. Ahora agrega fotos y fechas de salida."
            : "Cambios guardados."
        );
      }
      onGuardado(paqueteFinal);
    });
  };

  const bloqueado = !esAdmin || guardando;

  return (
    <form onSubmit={manejarEnvio} noValidate className="flex flex-col gap-6">
      {errorServidor && <AvisoError>{errorServidor}</AvisoError>}

      <Card>
        <CardHeader>
          <CardTitle>Datos principales</CardTitle>
          <CardDescription>
            Identificación del paquete, destino y punto de partida.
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
                placeholder="Ej. Full day Parque Nacional Morrocoy"
                aria-invalid={errores.titulo ? true : undefined}
                onChange={(e) => {
                  setTitulo(e.target.value);
                  limpiarError("titulo");
                }}
              />
              <FieldDescription>
                {titulo.length} / {LIMITES_PAQUETE.MAX_TITULO} caracteres
              </FieldDescription>
              {errores.titulo && <FieldError>{errores.titulo}</FieldError>}
            </Field>

            <div className="grid gap-5 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={id("estado-destino")}>
                  Estado de destino <span className="text-destructive-text" aria-hidden>*</span>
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
                    <SelectValue placeholder="Elige el estado de destino" />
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
                  Ciudad de destino <span className="text-destructive-text" aria-hidden>*</span>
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
                          ? "Elige la ciudad de destino"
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

            <div className="grid gap-5 md:grid-cols-2">
              <CiudadField
                id={id("ciudad-salida")}
                label="Ciudad de salida"
                value={ciudadSalida}
                opcional
                disabled={bloqueado}
                placeholder="Ej. Caracas"
                ayuda="Desde dónde sale el grupo habitualmente."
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
                  placeholder="Ej. Plaza Venezuela, entrada del Torre Previsora"
                  aria-invalid={errores.punto_encuentro ? true : undefined}
                  onChange={(e) => {
                    setPuntoEncuentro(e.target.value);
                    limpiarError("punto_encuentro");
                  }}
                />
                {errores.punto_encuentro && <FieldError>{errores.punto_encuentro}</FieldError>}
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Duración y precio</CardTitle>
          <CardDescription>
            El precio se guarda en USD y se muestra convertido a bolívares a la tasa BCV del día.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel>Tipo de experiencia</FieldLabel>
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

            <div className="grid gap-5 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={id("dias")}>Días</FieldLabel>
                <Input
                  id={id("dias")}
                  type="text"
                  inputMode="numeric"
                  value={duracionDias}
                  disabled={bloqueado || tipoDuracion === "FULL_DAY"}
                  placeholder="Ej. 3"
                  className="tabular-nums"
                  aria-invalid={errores.duracion_dias ? true : undefined}
                  onChange={(e) => {
                    const soloDigitos = e.target.value.replace(/\D/g, "").slice(0, 2);
                    setDuracionDias(soloDigitos);
                    limpiarError("duracion_dias");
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
                  disabled={bloqueado || tipoDuracion === "FULL_DAY"}
                  placeholder="Ej. 2"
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

            <MontoField
              id={id("precio-usd")}
              label="Precio base por persona *"
              moneda="USD"
              value={precioTexto}
              disabled={bloqueado}
              required
              error={errores.precio_usd}
              ayuda={
                precioBs !== null && tasa
                  ? `Equivale a ${formatBs(precioBs)} · BCV ${fechaTasaCorta(tasa.fecha)} (${formatNumeroVE(tasa.tasa)} Bs/USD)`
                  : tasa
                    ? `Tasa BCV vigente: ${formatNumeroVE(tasa.tasa)} Bs/USD`
                    : "Sin tasa BCV registrada para calcular el equivalente en bolívares."
              }
              onChange={(texto) => {
                setPrecioTexto(texto);
                limpiarError("precio_usd");
              }}
            />
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Descripción</CardTitle>
          <CardDescription>
            Explica con claridad qué hace especial a este viaje.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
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
                placeholder="Ej. Un día completo navegando por Cayo Sombrero con traslados, almuerzo y guía."
                aria-invalid={errores.descripcion_corta ? true : undefined}
                onChange={(e) => {
                  setDescripcionCorta(e.target.value);
                  limpiarError("descripcion_corta");
                }}
              />
              <FieldDescription>
                Se muestra en las tarjetas del catálogo · {descripcionCorta.length} /{" "}
                {LIMITES_PAQUETE.MAX_DESC_CORTA}
              </FieldDescription>
              {errores.descripcion_corta && <FieldError>{errores.descripcion_corta}</FieldError>}
            </Field>

            <Field>
              <FieldLabel htmlFor={id("desc-completa")}>
                Descripción completa <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Textarea
                id={id("desc-completa")}
                rows={5}
                value={descripcion}
                disabled={bloqueado}
                maxLength={LIMITES_PAQUETE.MAX_DESC}
                placeholder="Ej. Disfruta de playas de arena blanca, traslado en lancha rápida y acompañamiento durante toda la jornada…"
                aria-invalid={errores.descripcion ? true : undefined}
                onChange={(e) => {
                  setDescripcion(e.target.value);
                  limpiarError("descripcion");
                }}
              />
              <FieldDescription>
                {descripcion.length} / {LIMITES_PAQUETE.MAX_DESC} caracteres
              </FieldDescription>
              {errores.descripcion && <FieldError>{errores.descripcion}</FieldError>}
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Servicios incluidos</CardTitle>
          <CardDescription>
            Detalla qué cubre el precio y qué corre por cuenta del viajero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-6">
            <ListaTextosEditor
              id={id("incluye")}
              label="Qué incluye"
              descripcion="Se muestra con marca de incluido en la ficha pública."
              placeholder="Ej. Transporte ida y vuelta"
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

            <ListaTextosEditor
              id={id("no-incluye")}
              label="No incluye"
              descripcion="Evita malentendidos indicando gastos adicionales."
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
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recomendaciones y políticas</CardTitle>
          <CardDescription>
            Información útil para que el cliente viaje preparado.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-5">
            <Field>
              <FieldLabel htmlFor={id("recomendaciones")}>
                Recomendaciones <span className="font-normal text-muted-foreground">(opcional)</span>
              </FieldLabel>
              <Textarea
                id={id("recomendaciones")}
                rows={3}
                value={recomendaciones}
                disabled={bloqueado}
                maxLength={LIMITES_PAQUETE.MAX_RECOMENDACIONES}
                placeholder="Ej. Llevar protector solar, traje de baño, ropa cómoda y cédula laminada."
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
                rows={3}
                value={politicaCancelacion}
                disabled={bloqueado}
                maxLength={LIMITES_PAQUETE.MAX_POLITICA}
                placeholder="Ej. Se permiten reprogramaciones con al menos 72 horas de anticipación."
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

            {modo === "crear" && esAdmin && (
              <div className="flex items-center justify-between gap-4 rounded-md bg-surface px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-medium text-foreground">
                    Publicar en la web al guardar
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    El paquete quedará visible de inmediato en EnBus si incluye descripción corta, ciudad de salida y al menos un servicio incluido.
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
          </FieldGroup>
        </CardContent>
      </Card>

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
              ? "Guardando…"
              : modo === "crear"
                ? publicarAlCrear
                  ? "Crear y publicar"
                  : "Crear borrador"
                : "Guardar cambios"}
          </Button>
        </BarraAccionFija>
      )}
    </form>
  );
}
