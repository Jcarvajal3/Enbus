"use client";

// ─── Pago del pasajero (web) ─────────────────────────────────────────────────
// Elegir la forma de pago (filas con radio), y con un método elegido dos bloques numerados:
//   1 · Paga   → los datos de la cuenta, cada uno con su botón de copiar (y "Copiar todo").
//   2 · Reporta → referencia, banco y capture. Fecha (hoy) y monto (el total) ya vienen puestos y se
//                 pliegan en una línea con "Cambiar": casi nadie los toca.
// Con `onBarra` (flujo de compra sobre el canvas) los bloques son tarjetas blancas y el total y el botón
// los pone la `BarraFlujo` de la página; sin él (diálogos de la cuenta) son planos y traen su botón.

import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  BankIcon,
  CheckCircleIcon,
  CheckIcon,
  CopyIcon,
  CurrencyDollarIcon,
  DeviceMobileIcon,
  ImageIcon,
  MoneyIcon,
  TrashIcon,
  WarningIcon,
  type Icon,
} from "@phosphor-icons/react";
import { BancoField, Campo, FechaField, MontoField } from "@/components/campos";
import { AvisoError } from "@/components/aviso-error";
import { GrupoOpciones } from "@/components/opcion-tile";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { mostrarBanco } from "@/lib/bancos";
import { fechaTasaCorta, formatBs, formatNumeroVE, formatUsd, leerMonto, usdABs } from "@/lib/dinero";
import { formatFechaCalendario, hoyVE, sumarDiasVE } from "@/lib/fechas";
import {
  DIAS_ATRAS_PAGO,
  validarDatosPago,
  type CampoPago,
  type DatosPagoPasajero,
  type MetodoPagoPasajero,
  type TipoMetodoPagoPasajero,
} from "@/lib/pasajero/pagos-comun";
import { formatCedula, formatTelefono } from "@/lib/ve";
import { cn } from "@/lib/utils";
import { subirComprobante, validarArchivoComprobante } from "@/components/pagos/subir-comprobante";

export interface PagoPasajeroProps {
  metodos: MetodoPagoPasajero[];
  totalUsd: number;
  tasa: { tasa: number; fecha: string } | null;
  /** Total en Bs calculado por el servidor; si falta se calcula con `tasa` solo para mostrar. */
  totalBs?: number;
  /** Ofrece "Apartar y pagar en taquilla" (solo boletos). */
  permitirTaquilla?: boolean;
  /** El padre está llamando a la RPC. */
  enviando: boolean;
  /** Error del servidor ya traducido (se muestra arriba del botón). */
  error?: string | null;
  onEnviar(datos: DatosPagoPasajero): void;
  onTaquilla?(): void;
  /**
   * Con él, el botón de acción NO se dibuja aquí: la página lo pone en su `BarraFlujo`
   * (`type: "submit"`, `form: idForm`, o `onClick` en el modo taquilla) con lo que informa este callback,
   * igual que `CobroTaquillaForm` del panel. Sin él (cuenta, encomiendas) el formulario trae su propio botón.
   */
  onBarra?(estado: EstadoBarraPago): void;
  /** `id` del <form> de pago (por defecto `ID_FORM_PAGO_PASAJERO`). */
  idForm?: string;
}

/** Qué debe hacer el botón principal de la barra de la página. */
export interface EstadoBarraPago {
  /** `reportar`: envía el formulario · `taquilla`: apartar para pagar en taquilla · `ninguno`: aún no hay método. */
  modo: "reportar" | "taquilla" | "ninguno";
  /** Etiqueta del botón: "Reportar pago de Bs 2.500,00". */
  etiqueta: string;
  /** Se está subiendo el capture (la página lo muestra como cargando). */
  subiendo: boolean;
  deshabilitado: boolean;
}

export const ID_FORM_PAGO_PASAJERO = "pago-pasajero";

const TAQUILLA = "taquilla";

const INFO_METODO: Record<TipoMetodoPagoPasajero, { titulo: string; detalle: string; icono: Icon; paga: string }> = {
  PAGO_MOVIL: { titulo: "Pago Móvil", detalle: "Bolívares · al instante", icono: DeviceMobileIcon, paga: "Haz el Pago Móvil" },
  TRANSFERENCIA_BANCARIA: { titulo: "Transferencia", detalle: "Bolívares", icono: BankIcon, paga: "Haz la transferencia" },
  ZELLE: { titulo: "Zelle", detalle: "Dólares", icono: CurrencyDollarIcon, paga: "Envía el Zelle" },
};

const sinSeparadores = (v: string) => v.replace(/[\s.\-_/]/g, "");
/** "1250,00": lo que acepta pegado una app bancaria venezolana. */
const montoParaPegar = (n: number) => n.toFixed(2).replace(".", ",");

// ─── Piezas ──────────────────────────────────────────────────────────────────

/** Bloque numerado ("1 · Paga", "2 · Reporta"). En tarjeta blanca dentro del flujo; plano en un diálogo. */
function Bloque({
  numero,
  titulo,
  tarjeta,
  children,
}: {
  numero: number;
  titulo: string;
  tarjeta: boolean;
  children: ReactNode;
}) {
  const idTitulo = useId();
  return (
    <section
      aria-labelledby={idTitulo}
      className={cn("flex flex-col gap-4", tarjeta && "rounded-xl bg-card p-5 shadow-card")}
    >
      <h3 id={idTitulo} className="flex items-center gap-3 text-[17px] font-semibold text-foreground">
        <span
          aria-hidden
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-[14px] font-bold text-background tabular-nums"
        >
          {numero}
        </span>
        {titulo}
      </h3>
      {children}
    </section>
  );
}

/** Una forma de pago: fila con icono, nombre, detalle corto y el radio a la derecha. */
function OpcionPago({
  seleccionado,
  onSelect,
  icono: Icono,
  titulo,
  detalle,
  disabled,
}: {
  seleccionado: boolean;
  onSelect(): void;
  icono: Icon;
  titulo: string;
  detalle: string;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={seleccionado}
      disabled={disabled}
      onClick={() => {
        if (!seleccionado) onSelect();
      }}
      className={cn(
        "flex min-h-[72px] w-full items-center gap-4 rounded-xl border-2 border-transparent bg-card px-4 py-3 text-left shadow-card transition-colors outline-none",
        "hover:border-border focus-visible:ring-[3px] focus-visible:ring-accent-strong/30",
        "disabled:cursor-not-allowed disabled:opacity-50",
        seleccionado && "border-accent-strong hover:border-accent-strong"
      )}
    >
      <span
        aria-hidden
        className={cn(
          "inline-flex size-11 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-6",
          seleccionado ? "bg-accent-light text-accent-strong" : "bg-surface text-foreground"
        )}
      >
        <Icono weight="fill" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[16px] font-semibold text-foreground">{titulo}</span>
        <span className="text-[13px] text-muted-foreground">{detalle}</span>
      </span>
      {seleccionado ? (
        <CheckCircleIcon aria-hidden weight="fill" className="size-7 shrink-0 text-accent-strong" />
      ) : (
        <span aria-hidden className="size-6 shrink-0 rounded-full border-2 border-input-border" />
      )}
    </button>
  );
}

// ─── Copiar ──────────────────────────────────────────────────────────────────

function useCopiar() {
  const [copiado, setCopiado] = useState<string | null>(null);
  const [falloCopiar, setFalloCopiar] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (temporizador.current && clearTimeout(temporizador.current)), []);
  const copiar = useCallback(async (clave: string, texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setFalloCopiar(false);
      setCopiado(clave);
    } catch {
      setFalloCopiar(true);
      setCopiado(null);
    }
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      setCopiado(null);
      setFalloCopiar(false);
    }, 2000);
  }, []);
  return { copiado, falloCopiar, copiar };
}

function FilaDato({
  etiqueta,
  valor,
  copiar,
  copiado,
  destacado = false,
  onCopiar,
}: {
  etiqueta: string;
  valor: string;
  /** Texto que se copia (por defecto, el mismo valor). */
  copiar?: string;
  copiado: boolean;
  /** El monto: más grande. */
  destacado?: boolean;
  onCopiar(texto: string): void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <dt className="text-[13px] text-muted-foreground">{etiqueta}</dt>
        <dd
          className={cn(
            "font-semibold break-words text-foreground tabular-nums",
            destacado ? "text-[20px] tracking-tight" : "text-[16px]"
          )}
        >
          {valor}
        </dd>
      </div>
      <Button
        type="button"
        variant={copiado ? "secondary" : "outline"}
        size="icon"
        onClick={() => onCopiar(copiar ?? valor)}
        aria-label={copiado ? `${etiqueta} copiado` : `Copiar ${etiqueta.toLowerCase()}`}
        className={cn("shrink-0", copiado && "text-success-text")}
      >
        {copiado ? <CheckIcon aria-hidden weight="bold" /> : <CopyIcon aria-hidden />}
      </Button>
    </div>
  );
}

function DatosParaPagar({
  metodo,
  montoTexto,
  montoCopia,
}: {
  metodo: MetodoPagoPasajero;
  montoTexto: string | null;
  montoCopia: string | null;
}) {
  const { copiado, falloCopiar, copiar } = useCopiar();
  const zelle = metodo.tipo === "ZELLE";
  const movil = metodo.tipo === "PAGO_MOVIL";
  const banco = metodo.banco ? mostrarBanco(metodo.banco) : null;
  const telefono = movil && metodo.numeroCuenta ? formatTelefono(metodo.numeroCuenta) : null;
  const cedula = metodo.cedulaRif ? formatCedula(metodo.cedulaRif) : null;
  const cedulaVisible = cedula && cedula !== "—" ? cedula : metodo.cedulaRif;

  const lineasTodo = movil
    ? [
        "Pago Móvil",
        banco ? `Banco: ${banco}` : null,
        metodo.numeroCuenta ? `Teléfono: ${sinSeparadores(metodo.numeroCuenta)}` : null,
        metodo.cedulaRif ? `C.I./RIF: ${sinSeparadores(metodo.cedulaRif)}` : null,
        montoCopia ? `Monto: Bs ${montoCopia}` : montoTexto ? `Monto: ${montoTexto}` : null,
      ]
    : metodo.tipo === "TRANSFERENCIA_BANCARIA"
      ? [
          "Transferencia Bancaria",
          banco ? `Banco: ${banco}` : null,
          metodo.numeroCuenta ? `Cuenta: ${sinSeparadores(metodo.numeroCuenta)}` : null,
          metodo.cedulaRif ? `C.I./RIF: ${sinSeparadores(metodo.cedulaRif)}` : null,
          metodo.titular ? `Titular: ${metodo.titular}` : null,
          montoCopia ? `Monto: Bs ${montoCopia}` : montoTexto ? `Monto: ${montoTexto}` : null,
        ]
      : [
          "Zelle",
          metodo.emailZelle ? `Correo Zelle: ${metodo.emailZelle}` : null,
          metodo.titular ? `Titular: ${metodo.titular}` : null,
          montoCopia ? `Monto: USD ${montoCopia}` : montoTexto ? `Monto: ${montoTexto}` : null,
        ];
  const partesTodo = lineasTodo.filter((v): v is string => Boolean(v));
  const todo = partesTodo.length > 1 ? partesTodo.join("\n") : null;
  const etiquetaMetodo = INFO_METODO[metodo.tipo].titulo;

  return (
    <div className="flex flex-col gap-3">
      <dl className="-my-3 divide-y divide-border">
        {montoTexto && (
          <FilaDato
            etiqueta="Monto"
            valor={montoTexto}
            copiar={montoCopia ?? undefined}
            destacado
            copiado={copiado === "monto"}
            onCopiar={(t) => copiar("monto", t)}
          />
        )}
        {banco && <FilaDato etiqueta="Banco" valor={banco} copiado={copiado === "banco"} onCopiar={(t) => copiar("banco", t)} />}
        {movil && metodo.numeroCuenta && (
          <FilaDato
            etiqueta="Teléfono"
            valor={telefono && telefono !== "—" ? telefono : metodo.numeroCuenta}
            copiar={sinSeparadores(metodo.numeroCuenta)}
            copiado={copiado === "telefono"}
            onCopiar={(t) => copiar("telefono", t)}
          />
        )}
        {metodo.tipo === "TRANSFERENCIA_BANCARIA" && metodo.numeroCuenta && (
          <FilaDato
            etiqueta="Cuenta"
            valor={metodo.numeroCuenta}
            copiar={sinSeparadores(metodo.numeroCuenta)}
            copiado={copiado === "cuenta"}
            onCopiar={(t) => copiar("cuenta", t)}
          />
        )}
        {zelle && metodo.emailZelle && (
          <FilaDato etiqueta="Correo Zelle" valor={metodo.emailZelle} copiado={copiado === "zelle"} onCopiar={(t) => copiar("zelle", t)} />
        )}
        {cedulaVisible && (
          <FilaDato
            etiqueta="C.I. / RIF"
            valor={cedulaVisible}
            copiar={sinSeparadores(metodo.cedulaRif ?? "")}
            copiado={copiado === "cedula"}
            onCopiar={(t) => copiar("cedula", t)}
          />
        )}
        {/* En Pago Móvil el titular no se pide: solo estorba. */}
        {!movil && metodo.titular && (
          <FilaDato etiqueta="Titular" valor={metodo.titular} copiado={copiado === "titular"} onCopiar={(t) => copiar("titular", t)} />
        )}
      </dl>
      {todo && (
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className={cn("mt-2 w-full", copiado === "todo" && "text-success-text")}
          onClick={() => copiar("todo", todo)}
          aria-label={copiado === "todo" ? `Datos de ${etiquetaMetodo} copiados` : `Copiar todos los datos de ${etiquetaMetodo}`}
        >
          {copiado === "todo" ? <CheckIcon aria-hidden weight="bold" /> : <CopyIcon aria-hidden />}
          {copiado === "todo" ? "¡Copiado!" : "Copiar todo"}
        </Button>
      )}
      {montoTexto && (
        <p className="text-[13px] leading-snug text-muted-foreground">
          Monto calculado a la tasa BCV oficial vigente durante tu retención de 30 min.
        </p>
      )}
      {metodo.instrucciones && <p className="text-[13px] text-muted-foreground">{metodo.instrucciones}</p>}
      <p role="status" className="sr-only">
        {copiado ? "Copiado al portapapeles" : falloCopiar ? "No se pudo copiar" : ""}
      </p>
      {falloCopiar && <p className="text-[13px] text-destructive-text">No se pudo copiar. Cópialo a mano.</p>}
    </div>
  );
}

// ─── Comprobante ─────────────────────────────────────────────────────────────

function SelectorComprobante({
  archivo,
  onArchivo,
  error,
  disabled,
  idCampo,
}: {
  archivo: File | null;
  onArchivo(file: File | null, errorArchivo: string | null): void;
  error?: string | null;
  disabled: boolean;
  idCampo: string;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [arrastrando, setArrastrando] = useState(false);
  const vista = useMemo(() => (archivo ? URL.createObjectURL(archivo) : null), [archivo]);
  useEffect(() => {
    if (!vista) return;
    return () => URL.revokeObjectURL(vista);
  }, [vista]);

  const elegir = (f: File | undefined | null) => {
    if (!f) return;
    onArchivo(validarArchivoComprobante(f) ? null : f, validarArchivoComprobante(f));
  };
  const soltar = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setArrastrando(false);
    if (!disabled) elegir(e.dataTransfer.files?.[0]);
  };
  const errorId = `${idCampo}-error`;

  return (
    <div className="flex flex-col gap-2">
      <span id={`${idCampo}-etiqueta`} className="text-[13px] font-medium text-foreground">
        Capture del pago
      </span>
      <input
        ref={entrada}
        id={idCampo}
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={disabled}
        aria-labelledby={`${idCampo}-etiqueta`}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        onChange={(e) => {
          elegir(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {archivo && vista ? (
        <div className="flex items-center gap-3 rounded-md border border-input-border bg-card p-2 pr-3">
          {/* Vista previa local (blob:): next/image no aplica. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={vista} alt="Vista previa del capture" className="size-14 shrink-0 rounded-sm object-cover" />
          <p className="flex min-w-0 flex-1 items-center gap-2 text-[15px] font-semibold text-success-text">
            <CheckCircleIcon aria-hidden weight="fill" className="size-5 shrink-0" />
            <span className="truncate">Capture listo</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            onClick={() => onArchivo(null, null)}
            aria-label="Quitar el capture"
          >
            <TrashIcon aria-hidden />
          </Button>
        </div>
      ) : (
        // Todo el recuadro abre el selector (en el teléfono ofrece cámara o galería); soltar es un extra.
        <button
          type="button"
          disabled={disabled}
          onClick={() => entrada.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setArrastrando(true);
          }}
          onDragLeave={() => setArrastrando(false)}
          onDrop={soltar}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            "flex min-h-[64px] items-center justify-center gap-3 rounded-md border-2 border-dashed border-input-border bg-surface px-4 text-[15px] font-semibold text-foreground transition-colors outline-none",
            "hover:border-accent-strong hover:bg-card focus-visible:ring-[3px] focus-visible:ring-accent-strong/30",
            "disabled:cursor-not-allowed disabled:opacity-50",
            arrastrando && "border-accent-strong bg-card",
            error && "border-destructive"
          )}
        >
          <ImageIcon aria-hidden weight="bold" className="size-6 text-accent-strong" />
          Subir capture
        </button>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[13px] font-medium text-destructive-text">
          {error}
        </p>
      )}
    </div>
  );
}

// ─── Componente principal ────────────────────────────────────────────────────

export function PagoPasajero({
  metodos,
  totalUsd,
  tasa,
  totalBs: totalBsProp,
  permitirTaquilla = false,
  enviando,
  error,
  onEnviar,
  onTaquilla,
  onBarra,
  idForm = ID_FORM_PAGO_PASAJERO,
}: PagoPasajeroProps) {
  const id = useId();
  const hayTaquilla = permitirTaquilla && !!onTaquilla;
  const [elegido, setElegido] = useState<string | null>(() =>
    metodos.length === 1 && !hayTaquilla ? metodos[0].id : metodos.length === 0 && hayTaquilla ? TAQUILLA : null
  );
  const [referencia, setReferencia] = useState("");
  const [fecha, setFecha] = useState(() => hoyVE());
  const [banco, setBanco] = useState("");
  /** null = el monto sigue al total (prellenado); texto = lo que escribió el pasajero. */
  const [montoEscrito, setMontoEscrito] = useState<string | null>(null);
  /** Fecha y monto a la vista (por defecto plegados: ya vienen puestos). */
  const [verDetalles, setVerDetalles] = useState(false);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [tocados, setTocados] = useState<Partial<Record<CampoPago, boolean>>>({});
  const subidoRef = useRef<{ archivo: File; path: string } | null>(null);
  const ocupadoRef = useRef(false);

  const metodo = metodos.find((m) => m.id === elegido) ?? null;
  const zelle = metodo?.tipo === "ZELLE";
  const pagoMovil = metodo?.tipo === "PAGO_MOVIL";
  const taquilla = elegido === TAQUILLA && hayTaquilla;

  const totalBs = totalBsProp ?? (tasa ? usdABs(totalUsd, tasa.tasa) : null);
  const sinTasa = totalBs === null;
  const esperado = zelle ? totalUsd : totalBs;
  const montoTexto = montoEscrito ?? (esperado != null && esperado > 0 ? formatNumeroVE(esperado) : "");
  const hoy = hoyVE();

  const resultado = metodo
    ? validarDatosPago(
        {
          metodoPagoId: metodo.id,
          numeroReferencia: referencia,
          fechaTransaccion: fecha,
          bancoEmisor: banco,
          montoDeclarado: leerMonto(montoTexto),
          comprobantePath: archivo ? "pendiente" : null,
        },
        metodo,
        esperado
      )
    : null;
  const errores = resultado && !resultado.ok ? resultado.errores : {};
  const ver = (campo: CampoPago) =>
    campo === "comprobante" && errorArchivo
      ? errorArchivo
      : intentado || tocados[campo]
        ? (errores[campo] ?? null)
        : null;
  const tocar = (campo: CampoPago) => setTocados((t) => (t[campo] ? t : { ...t, [campo]: true }));
  // Si la fecha o el monto tienen un error, se despliegan solos.
  const detallesAbiertos = verDetalles || Boolean(ver("fecha") || ver("monto"));

  const elegirMetodo = (clave: string) => {
    setElegido(clave);
    setMontoEscrito(null);
    setIntentado(false);
    setTocados({});
  };

  const ocupado = enviando || subiendo;

  const reportar = async () => {
    if (!metodo || !resultado || ocupadoRef.current || enviando || sinTasa) return;
    setIntentado(true);
    if (!resultado.ok || errorArchivo) return;
    ocupadoRef.current = true;
    try {
      let path: string | null = null;
      if (pagoMovil && archivo) {
        if (subidoRef.current?.archivo === archivo) path = subidoRef.current.path;
        else {
          setSubiendo(true);
          const sube = await subirComprobante(archivo);
          setSubiendo(false);
          if (!sube.ok) {
            setErrorArchivo(sube.error);
            return;
          }
          subidoRef.current = { archivo, path: sube.path };
          path = sube.path;
        }
      }
      onEnviar({ ...resultado.datos, comprobantePath: path });
    } finally {
      setSubiendo(false);
      ocupadoRef.current = false;
    }
  };

  // ── Total ──
  const principal = zelle ? formatUsd(totalUsd) : totalBs !== null ? formatBs(totalBs) : formatUsd(totalUsd);
  const secundario = zelle
    ? totalBs !== null
      ? `≈ ${formatBs(totalBs)}`
      : null
    : totalBs !== null
      ? `≈ ${formatUsd(totalUsd)}`
      : null;

  // Con barra externa, informa a la página qué botón dibujar (solo cuando cambia algo).
  const modoBarra: EstadoBarraPago["modo"] = taquilla ? "taquilla" : metodo ? "reportar" : "ninguno";
  const etiquetaBarra =
    modoBarra === "taquilla" ? "Apartar asiento" : modoBarra === "reportar" ? "Ya pagué, reportar" : "Elige cómo pagar";
  const deshabilitadoBarra = modoBarra === "ninguno" || (modoBarra === "reportar" && sinTasa);
  const onBarraRef = useRef(onBarra);
  useEffect(() => {
    onBarraRef.current = onBarra;
  });
  const hayBarra = Boolean(onBarra);
  useEffect(() => {
    if (!hayBarra) return;
    onBarraRef.current?.({ modo: modoBarra, etiqueta: etiquetaBarra, subiendo, deshabilitado: deshabilitadoBarra });
  }, [hayBarra, modoBarra, etiquetaBarra, subiendo, deshabilitadoBarra]);

  const sinMetodos = metodos.length === 0;
  const hayEleccion = metodos.length + (hayTaquilla ? 1 : 0) > 1;

  return (
    <div className="flex flex-col gap-4">
      {/* Con barra, el total ya está abajo a la vista: no se repite. */}
      {!hayBarra && (
        <div className="flex flex-col gap-0.5 rounded-xl bg-surface p-4">
          <p className="text-[13px] text-muted-foreground">{zelle ? "Monto a enviar" : "Total"}</p>
          <p className="text-[28px] leading-tight font-bold tracking-tight text-foreground tabular-nums">{principal}</p>
          {secundario && (
            <p className="text-[13px] text-muted-foreground tabular-nums">
              {secundario}
              {tasa ? ` · BCV ${fechaTasaCorta(tasa.fecha)}` : ""}
            </p>
          )}
        </div>
      )}

      {sinTasa && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-warning-light p-4 text-[15px] text-warning-deep">
          <WarningIcon className="mt-0.5 size-5 shrink-0 text-warning-text" weight="fill" aria-hidden />
          <p>
            Falta la tasa BCV de hoy. Intenta en unos minutos{hayTaquilla ? " o paga en taquilla" : ""}.
          </p>
        </div>
      )}

      {sinMetodos && !hayTaquilla && (
        <p className="rounded-xl bg-surface p-4 text-[15px] text-foreground">
          Esta cooperativa aún no recibe pagos en línea.
        </p>
      )}

      {hayEleccion && (
        <GrupoOpciones etiqueta="Forma de pago" className="flex flex-col gap-2">
          {metodos.map((m) => (
            <OpcionPago
              key={m.id}
              seleccionado={elegido === m.id}
              onSelect={() => elegirMetodo(m.id)}
              icono={INFO_METODO[m.tipo].icono}
              titulo={INFO_METODO[m.tipo].titulo}
              detalle={INFO_METODO[m.tipo].detalle}
              disabled={ocupado}
            />
          ))}
          {hayTaquilla && (
            <OpcionPago
              seleccionado={elegido === TAQUILLA}
              onSelect={() => elegirMetodo(TAQUILLA)}
              icono={MoneyIcon}
              titulo="En taquilla"
              detalle="Efectivo · apartado 30 min"
              disabled={ocupado}
            />
          )}
        </GrupoOpciones>
      )}

      {taquilla && !hayBarra && (
        <Button type="button" size="lg" onClick={onTaquilla} disabled={ocupado} className="w-full">
          Apartar asiento
        </Button>
      )}

      {metodo && (
        <form
          id={idForm}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void reportar();
          }}
        >
          <Bloque numero={1} titulo={INFO_METODO[metodo.tipo].paga} tarjeta={hayBarra}>
            <DatosParaPagar
              metodo={metodo}
              montoTexto={zelle ? formatUsd(totalUsd) : totalBs !== null ? formatBs(totalBs) : null}
              montoCopia={zelle ? totalUsd.toFixed(2) : totalBs !== null ? montoParaPegar(totalBs) : null}
            />
          </Bloque>

          <Bloque numero={2} titulo="Reporta el pago" tarjeta={hayBarra}>
            <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0" disabled={ocupado}>
              <legend className="sr-only">Datos de tu pago</legend>
              <Campo
                id={`${id}-referencia`}
                label={zelle ? "Código de confirmación" : "Número de referencia"}
                value={referencia}
                onChange={setReferencia}
                onBlur={() => tocar("referencia")}
                mayusculas={zelle}
                inputMode={zelle ? "text" : "numeric"}
                placeholder={zelle ? "Ej. ABC123XYZ" : "Ej. 012345678901"}
                maxLength={40}
                error={ver("referencia")}
                enterKeyHint="next"
                required
              />

              {!zelle && (
                <BancoField
                  id={`${id}-banco`}
                  label="Tu banco"
                  value={banco}
                  onChange={(b) => {
                    setBanco(b);
                    tocar("banco");
                  }}
                  error={ver("banco")}
                  required
                />
              )}

              {pagoMovil && (
                <SelectorComprobante
                  idCampo={`${id}-comprobante`}
                  archivo={archivo}
                  disabled={ocupado}
                  error={ver("comprobante")}
                  onArchivo={(f, e) => {
                    setArchivo(f);
                    setErrorArchivo(e);
                    subidoRef.current = null;
                    tocar("comprobante");
                  }}
                />
              )}

              {detallesAbiertos ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FechaField
                    id={`${id}-fecha`}
                    label="Fecha del pago"
                    value={fecha}
                    onChange={(f) => {
                      setFecha(f);
                      tocar("fecha");
                    }}
                    min={sumarDiasVE(hoy, -DIAS_ATRAS_PAGO)}
                    max={hoy}
                    error={ver("fecha")}
                    required
                  />
                  <MontoField
                    id={`${id}-monto`}
                    label={zelle ? "Monto enviado" : "Monto pagado"}
                    moneda={zelle ? "USD" : "Bs"}
                    value={montoTexto}
                    onChange={setMontoEscrito}
                    onBlur={() => tocar("monto")}
                    error={ver("monto")}
                    enterKeyHint="done"
                    required
                  />
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-md bg-surface py-2 pr-2 pl-4">
                  <p className="min-w-0 text-[14px] text-muted-foreground">
                    <span className="font-semibold text-foreground">{fecha === hoy ? "Hoy" : formatFechaCalendario(fecha)}</span>
                    {montoTexto && (
                      <>
                        {" · "}
                        <span className="font-semibold text-foreground tabular-nums">
                          {zelle ? "USD" : "Bs"} {montoTexto}
                        </span>
                      </>
                    )}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setVerDetalles(true)}
                    aria-label="Cambiar la fecha o el monto del pago"
                  >
                    Cambiar
                  </Button>
                </div>
              )}
            </fieldset>
          </Bloque>

          <div aria-live="polite">{error && <AvisoError>{error}</AvisoError>}</div>

          {!hayBarra && (
            <Button type="submit" size="xl" disabled={ocupado || sinTasa} className="w-full">
              {ocupado && <Spinner size="sm" />}
              {subiendo ? "Subiendo capture…" : enviando ? "Reportando pago…" : "Ya pagué, reportar"}
            </Button>
          )}
        </form>
      )}

      {taquilla && error && <AvisoError>{error}</AvisoError>}
    </div>
  );
}
