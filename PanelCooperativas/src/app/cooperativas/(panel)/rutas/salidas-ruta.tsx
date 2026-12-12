"use client";

import { useId, useState, useTransition } from "react";
import { ArrowCounterClockwise, PencilSimple, Plus, X } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AvisoError } from "@/components/aviso-error";
import { requireOnline } from "@/components/connectivity-banner";
import { Campo, HoraField } from "@/components/campos";
import { avisarError, avisarExito } from "@/lib/avisos";
import { humanizeError } from "@/lib/errores";
import { formatFechaCalendario, formatHoraVE, hoyVE } from "@/lib/fechas";
import type { Horario, ResultadoHorario, SalidaConservada } from "@/lib/types/horarios";
import { cn } from "@/lib/utils";
import { DIAS_SEMANA } from "../viajes/salidas";
import { cambiarEstadoHorario, guardarHorario, type ResultadoGuardarHorario } from "./horarios-actions";

const CAPACIDAD_MAX = 80;
const TODOS_LOS_DIAS = [1, 2, 3, 4, 5, 6, 0];
const LUN_A_VIE = [1, 2, 3, 4, 5];

/** Salida aún no guardada en BD (cuando se crea una ruta nueva). */
export type SalidaBorrador = {
  id: string;
  /** 'HH:mm' */
  hora: string;
  /** 0 = domingo … 6 = sábado. */
  dias: number[];
  capacidad: number;
};

export type EditorSalidaState = {
  id?: string;
  hora: string;
  dias: number[];
  capacidad: string;
  desde: string;
  hasta: string;
};

export type CampoSalida = "hora" | "capacidad" | "dias";

export function nuevoEditorSalida(capacidadDefecto: number): EditorSalidaState {
  return { hora: "", dias: LUN_A_VIE, capacidad: String(capacidadDefecto), desde: hoyVE(), hasta: "" };
}

/** true si el usuario tocó algún campo del sub-editor (o está editando una salida ya agregada). */
export function editorSalidaTieneDatos(editor: EditorSalidaState, capacidadDefecto: number): boolean {
  if (editor.id) return true;
  if (editor.hora.trim() !== "") return true;
  if (editor.capacidad !== String(capacidadDefecto)) return true;
  const diasOrden = [...editor.dias].sort().join(",");
  const defOrden = [...LUN_A_VIE].sort().join(",");
  return diasOrden !== defOrden;
}

/** Valida una salida (y solapes locales si se pasan `existentes`). */
export function validarSalida(
  editor: Pick<EditorSalidaState, "id" | "hora" | "dias" | "capacidad">,
  existentes?: SalidaBorrador[]
): { ok: true; hora: string; dias: number[]; capacidad: number } | { ok: false; error: string; campo: CampoSalida } {
  const hora = editor.hora.trim();
  if (!hora) return { ok: false, error: "Elige la hora de salida.", campo: "hora" };
  const dias = [...new Set(editor.dias)].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
  if (dias.length === 0) return { ok: false, error: "Elige al menos un día de la semana.", campo: "dias" };
  const capacidad = Number(editor.capacidad);
  if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > CAPACIDAD_MAX) {
    return { ok: false, error: `Los asientos deben estar entre 1 y ${CAPACIDAD_MAX}.`, campo: "capacidad" };
  }
  if (existentes) {
    const solapa = existentes.some(
      (s) => s.id !== editor.id && s.hora === hora && s.dias.some((d) => dias.includes(d))
    );
    if (solapa) {
      return {
        ok: false,
        error: "Ya agregaste una salida a esa hora que comparte alguno de esos días. Cámbiala o edita la existente.",
        campo: "hora",
      };
    }
  }
  return { ok: true, hora, dias, capacidad };
}

/** "Lun a Vie", "Todos los días" o "Lun, Mié, Sáb" (semana empezando en lunes). */
export function textoDias(dias: number[]): string {
  const elegidos = DIAS_SEMANA.filter((d) => dias.includes(d.dow));
  if (elegidos.length === 7) return "Todos los días";
  if (elegidos.length === 5 && LUN_A_VIE.every((d) => dias.includes(d))) return "Lun a Vie";
  return elegidos.map((d) => d.corto).join(", ");
}

/** Una línea por salida activa: "8:00 a. m. · Lun a Vie", ordenadas por hora. */
export function resumenSalidas(horarios: Horario[]): string[] {
  return horarios
    .filter((h) => h.activo)
    .sort((a, b) => a.hora_salida.localeCompare(b.hora_salida))
    .map((h) => `${formatHoraVE(h.hora_salida)} · ${textoDias(h.dias)}`);
}

/** Mensaje de éxito tras crear, editar, quitar o reactivar una salida. */
function mensajeResultado(r: ResultadoHorario, base: string, rutaActiva: boolean, esBaja = false): string {
  if (!rutaActiva && !esBaja && r.creadas === 0 && r.quitadas === 0 && r.movidas === 0) {
    return `${base} Los viajes se crearán cuando actives la ruta.`;
  }
  const partes: string[] = [];
  if (r.creadas > 0) {
    const salidas = r.creadas === 1 ? "creó 1 salida" : `crearon ${r.creadas} salidas`;
    partes.push(r.hasta ? `Se ${salidas} hasta el ${formatFechaCalendario(r.hasta)}.` : `Se ${salidas}.`);
  }
  if (r.quitadas > 0) {
    partes.push(r.quitadas === 1 ? "Se quitó 1 salida sin pasajeros." : `Se quitaron ${r.quitadas} salidas sin pasajeros.`);
  }
  if (r.movidas > 0) {
    partes.push(r.movidas === 1 ? "1 salida pasó a la hora nueva." : `${r.movidas} salidas pasaron a la hora nueva.`);
  }
  if (r.sin_unidad_por_choque > 0) {
    partes.push(
      r.sin_unidad_por_choque === 1
        ? "1 salida quedó sin unidad porque ese bus ya tenía otro viaje a esa hora: asígnala en Viajes."
        : `${r.sin_unidad_por_choque} salidas quedaron sin unidad porque esos buses ya tenían otro viaje a esa hora: asígnalas en Viajes.`
    );
  }
  return partes.length > 0 ? `${base} ${partes.join(" ")}` : base;
}

/** Bloque compartido para editar una salida (hora, días, asientos). */
function FormularioSalida({
  idBase,
  editor,
  onChange,
  error,
  campoError,
  onLimpiarError,
  capacidadDefecto,
  disabled,
  guardando,
  textoConfirmar,
  onCancelar,
  onConfirmar,
}: {
  idBase: string;
  editor: EditorSalidaState;
  onChange(siguiente: EditorSalidaState): void;
  error: string | null;
  campoError: CampoSalida | null;
  onLimpiarError(campo: CampoSalida): void;
  capacidadDefecto: number;
  disabled: boolean;
  guardando?: boolean;
  textoConfirmar: string;
  onCancelar(): void;
  onConfirmar(): void;
}) {
  function alternarDia(dow: number) {
    onChange({
      ...editor,
      dias: editor.dias.includes(dow) ? editor.dias.filter((d) => d !== dow) : [...editor.dias, dow],
    });
    onLimpiarError("dias");
  }

  return (
    <div className="grid gap-4 rounded-md bg-surface p-4">
      <p className="text-[15px] font-semibold">{editor.id ? "Editar salida" : "Nueva salida"}</p>
      {error && campoError === null && <AvisoError>{error}</AvisoError>}
      <HoraField
        id={`${idBase}-hora`}
        label="Hora de salida"
        required
        value={editor.hora}
        onChange={(v) => {
          onChange({ ...editor, hora: v });
          onLimpiarError("hora");
        }}
        error={campoError === "hora" ? error : null}
        disabled={disabled}
      />
      <div id={`${idBase}-dias`} tabIndex={-1} className="grid gap-2 outline-none">
        <span className="text-[13px] font-medium text-foreground">Días</span>
        <div className="flex flex-wrap gap-2">
          {DIAS_SEMANA.map((d) => {
            const activo = editor.dias.includes(d.dow);
            return (
              <button
                key={d.valor}
                type="button"
                aria-pressed={activo}
                aria-label={d.nombre}
                disabled={disabled}
                onClick={() => alternarDia(d.dow)}
                className={cn(
                  "inline-flex h-11 min-w-11 flex-1 items-center justify-center rounded-full border px-2 text-[15px] font-semibold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none md:h-10 md:flex-none",
                  activo
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                  campoError === "dias" && !activo && "border-destructive"
                )}
              >
                {d.valor}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onChange({ ...editor, dias: LUN_A_VIE });
              onLimpiarError("dias");
            }}
          >
            Lun a Vie
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => {
              onChange({ ...editor, dias: TODOS_LOS_DIAS });
              onLimpiarError("dias");
            }}
          >
            Todos
          </Button>
        </div>
        {campoError === "dias" && error && (
          <p role="alert" className="text-[13px] text-destructive-text">
            {error}
          </p>
        )}
      </div>
      <Campo
        id={`${idBase}-capacidad`}
        name="capacidad_salida"
        label="Asientos"
        inputMode="numeric"
        maxLength={String(CAPACIDAD_MAX).length}
        required
        value={editor.capacidad}
        onChange={(v) => {
          onChange({ ...editor, capacidad: v.replace(/\D/g, "") });
          onLimpiarError("capacidad");
        }}
        error={campoError === "capacidad" ? error : null}
        disabled={disabled}
        ayuda={`Tu unidad más común tiene ${capacidadDefecto}.`}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancelar} disabled={disabled}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onConfirmar}
          disabled={disabled}
          aria-busy={guardando || undefined}
        >
          {guardando && <Spinner size="sm" aria-hidden />}
          {guardando ? "Guardando…" : textoConfirmar}
        </Button>
      </div>
    </div>
  );
}

/**
 * Salidas fijas en borrador al crear una ruta nueva: se guardan junto con la ruta
 * en una sola transacción al pulsar "Guardar ruta".
 */
export function SalidasRutaBorrador({
  idBase,
  rutaActiva,
  salidas,
  onChange,
  editor,
  onEditorChange,
  error,
  campoError,
  onErrorChange,
  capacidadDefecto,
  disabled = false,
}: {
  idBase: string;
  rutaActiva: boolean;
  salidas: SalidaBorrador[];
  onChange(salidas: SalidaBorrador[]): void;
  editor: EditorSalidaState | null;
  onEditorChange(editor: EditorSalidaState | null): void;
  error: string | null;
  campoError: CampoSalida | null;
  onErrorChange(error: string | null, campo: CampoSalida | null): void;
  capacidadDefecto: number;
  disabled?: boolean;
}) {
  const ordenadas = [...salidas].sort((a, b) => a.hora.localeCompare(b.hora));

  function limpiarError(campo?: CampoSalida) {
    if (campo === undefined || campoError === campo) onErrorChange(null, null);
  }

  function nueva() {
    onEditorChange(nuevoEditorSalida(capacidadDefecto));
    limpiarError();
  }

  function editar(s: SalidaBorrador) {
    onEditorChange({
      id: s.id,
      hora: s.hora,
      dias: s.dias,
      capacidad: String(s.capacidad),
      desde: hoyVE(),
      hasta: "",
    });
    limpiarError();
  }

  function quitar(id: string) {
    onChange(salidas.filter((s) => s.id !== id));
    if (editor?.id === id) {
      onEditorChange(null);
      limpiarError();
    }
  }

  function confirmar() {
    if (!editor || disabled) return;
    limpiarError();
    const res = validarSalida(editor, salidas);
    if (!res.ok) {
      onErrorChange(res.error, res.campo);
      document.getElementById(`${idBase}-${res.campo}`)?.focus();
      return;
    }
    const id = editor.id ?? crypto.randomUUID();
    const item: SalidaBorrador = { id, hora: res.hora, dias: res.dias, capacidad: res.capacidad };
    const siguientes = editor.id ? salidas.map((s) => (s.id === editor.id ? item : s)) : [...salidas, item];
    onChange(siguientes);
    onEditorChange(null);
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset
      className="grid gap-3"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          confirmar();
        }
      }}
    >
      <legend className="mb-1 text-[13px] font-medium text-foreground">Salidas</legend>
      <p className="text-[13px] text-muted-foreground">
        Configura de una vez las horas y días de salida. Los viajes se crean solos para los próximos 30 días, sin
        contar los días no laborables. La unidad se elige luego en Viajes.
      </p>
      {!rutaActiva && (
        <p className="rounded-md bg-warning-light p-3 text-[13px] text-warning-deep">
          La ruta está inactiva: puedes dejar sus salidas en borrador, pero los viajes no se crearán hasta que la
          actives.
        </p>
      )}

      {ordenadas.length === 0 && !editor && (
        <p className="text-[13px] text-muted-foreground">Sin salidas agregadas todavía.</p>
      )}
      {ordenadas.length > 0 && (
        <ul className="grid gap-2">
          {ordenadas.map((s) => (
            <li
              key={s.id}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2",
                !rutaActiva && "text-muted-foreground"
              )}
            >
              <span className="min-w-0 text-[15px]">
                <span className="font-semibold tabular-nums">{formatHoraVE(s.hora)}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {textoDias(s.dias)}
                  {" · "}
                  {s.capacidad} asientos
                </span>
              </span>
              <span className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => editar(s)}
                  disabled={disabled}
                  aria-label={`Editar la salida de las ${formatHoraVE(s.hora)}`}
                >
                  <PencilSimple aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => quitar(s.id)}
                  disabled={disabled}
                  aria-label={`Quitar la salida de las ${formatHoraVE(s.hora)}`}
                >
                  <X aria-hidden />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {editor ? (
        <FormularioSalida
          idBase={idBase}
          editor={editor}
          onChange={onEditorChange}
          error={error}
          campoError={campoError}
          onLimpiarError={limpiarError}
          capacidadDefecto={capacidadDefecto}
          disabled={disabled}
          textoConfirmar={editor.id ? "Actualizar salida" : "Agregar salida"}
          onCancelar={() => {
            onEditorChange(null);
            limpiarError();
          }}
          onConfirmar={confirmar}
        />
      ) : (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={nueva} disabled={disabled}>
            <Plus aria-hidden />
            Agregar salida
          </Button>
        </div>
      )}
    </fieldset>
  );
}

/**
 * Salidas fijas de una ruta ya creada (hora + días + asientos). Cada cambio se guarda al instante;
 * si la ruta está activa la base sincroniza los viajes de los próximos 30 días, y si está inactiva
 * quedan en borrador hasta activarla. Sin <form> propio: vive dentro del de la ruta.
 */
export function SalidasRuta({
  rutaId,
  rutaActiva,
  activaSwitch,
  horarios,
  capacidadDefecto,
  onConservadas,
}: {
  rutaId: string;
  /** Estado actual de la ruta en base de datos. */
  rutaActiva: boolean;
  /** Estado del interruptor "Ruta activa" en el formulario. */
  activaSwitch: boolean;
  horarios: Horario[];
  capacidadDefecto: number;
  onConservadas(conservadas: SalidaConservada[]): void;
}) {
  const uid = useId();
  const [isPending, startTransition] = useTransition();
  const [editor, setEditor] = useState<EditorSalidaState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [campoError, setCampoError] = useState<CampoSalida | null>(null);
  const [cambiandoId, setCambiandoId] = useState<string | null>(null);

  const ordenados = [...horarios].sort((a, b) => a.hora_salida.localeCompare(b.hora_salida));
  const activos = ordenados.filter((h) => h.activo);
  const inactivos = ordenados.filter((h) => !h.activo);

  function limpiarError(campo?: CampoSalida) {
    if (campo === undefined || campoError === campo) {
      setError(null);
      setCampoError(null);
    }
  }

  function nueva() {
    setEditor(nuevoEditorSalida(capacidadDefecto));
    limpiarError();
  }

  function editar(h: Horario) {
    setEditor({
      id: h.id,
      hora: h.hora_salida.slice(0, 5),
      dias: h.dias,
      capacidad: String(h.capacidad),
      desde: h.vigente_desde,
      hasta: h.vigente_hasta ?? "",
    });
    limpiarError();
  }

  function fallar(mensaje: string, campo?: CampoSalida) {
    setError(mensaje);
    setCampoError(campo ?? null);
    if (campo) document.getElementById(`${uid}-${campo}`)?.focus();
  }

  /** Avisa el éxito y pasa las salidas conservadas; si falló, devuelve el fallo. */
  function recibir(res: ResultadoGuardarHorario, base: string, esBaja = false) {
    if (res.error !== undefined) return res;
    avisarExito(mensajeResultado(res.data, base, rutaActiva, esBaja));
    onConservadas(res.data.conservadas);
    return null;
  }

  function guardar() {
    if (!editor || isPending) return;
    limpiarError();
    const val = validarSalida(editor);
    if (!val.ok) return fallar(val.error, val.campo);
    const e = editor;
    startTransition(async () => {
      try {
        const res = await requireOnline(() =>
          guardarHorario({
            id: e.id,
            rutaId,
            hora: val.hora,
            dias: val.dias,
            capacidad: val.capacidad,
            desde: e.desde,
            hasta: e.hasta,
          })
        )();
        const base = e.id
          ? rutaActiva
            ? "Salida actualizada."
            : "Salida actualizada en borrador."
          : rutaActiva
            ? "Salida agregada."
            : "Salida guardada en borrador.";
        const fallo = recibir(res, base);
        if (fallo) {
          const campo = fallo.campo === "hora" || fallo.campo === "capacidad" || fallo.campo === "dias" ? fallo.campo : undefined;
          fallar(fallo.error, campo);
        } else {
          setEditor(null);
        }
      } catch (err) {
        setError(humanizeError(err, "guardar la salida"));
      }
    });
  }

  function cambiarEstado(h: Horario, activo: boolean) {
    setCambiandoId(h.id);
    startTransition(async () => {
      try {
        const res = await requireOnline(() => cambiarEstadoHorario(h.id, activo))();
        const base = activo
          ? rutaActiva
            ? "Salida reactivada."
            : "Salida reactivada en borrador."
          : "Salida quitada.";
        const fallo = recibir(res, base, !activo);
        if (fallo) avisarError(fallo.error);
        else if (editor?.id === h.id) setEditor(null);
      } catch (err) {
        avisarError(humanizeError(err, activo ? "reactivar la salida" : "quitar la salida"));
      } finally {
        setCambiandoId(null);
      }
    });
  }

  const fila = (h: Horario) => (
    <li
      key={h.id}
      className={cn(
        "flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2",
        (!h.activo || !rutaActiva) && "text-muted-foreground"
      )}
    >
      <span className="min-w-0 text-[15px]">
        <span className="font-semibold tabular-nums">{formatHoraVE(h.hora_salida)}</span>
        <span className="text-muted-foreground">
          {" · "}
          {textoDias(h.dias)}
          {" · "}
          {h.capacidad} asientos
        </span>
      </span>
      <span className="flex shrink-0 gap-1">
        {h.activo ? (
          <>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => editar(h)}
              disabled={isPending}
              aria-label={`Editar la salida de las ${formatHoraVE(h.hora_salida)}`}
            >
              <PencilSimple aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => cambiarEstado(h, false)}
              disabled={isPending}
              aria-label={`Quitar la salida de las ${formatHoraVE(h.hora_salida)}`}
            >
              {cambiandoId === h.id ? <Spinner size="sm" /> : <X aria-hidden />}
            </Button>
          </>
        ) : (
          <Button type="button" variant="ghost" size="sm" onClick={() => cambiarEstado(h, true)} disabled={isPending}>
            {cambiandoId === h.id ? <Spinner size="sm" /> : <ArrowCounterClockwise aria-hidden />}
            Reactivar
          </Button>
        )}
      </span>
    </li>
  );

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <fieldset
      className="grid gap-3"
      // Enter dentro de una salida la guarda; nunca debe guardar la ruta entera.
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          guardar();
        }
      }}
    >
      <legend className="mb-1 text-[13px] font-medium text-foreground">Salidas</legend>
      <p className="text-[13px] text-muted-foreground">
        Los viajes de estas salidas se crean solos para los próximos 30 días, sin contar los días no laborables. La
        unidad se elige luego en Viajes.
      </p>
      {!rutaActiva && !activaSwitch && (
        <p className="rounded-md bg-warning-light p-3 text-[13px] text-warning-deep">
          La ruta está inactiva: puedes editar sus salidas en borrador, pero los viajes no se crearán hasta que la
          actives.
        </p>
      )}
      {!rutaActiva && activaSwitch && (
        <p className="rounded-md bg-info-light p-3 text-[13px] text-info-deep">
          Al guardar la ruta activa se crearán los viajes de estas salidas para los próximos 30 días.
        </p>
      )}
      {rutaActiva && !activaSwitch && (
        <p className="rounded-md bg-warning-light p-3 text-[13px] text-warning-deep">
          Si guardas la ruta inactiva, se quitarán sus salidas futuras sin pasajeros y dejarán de crearse nuevas hasta
          que la reactives.
        </p>
      )}

      {activos.length === 0 && !editor && <p className="text-[13px] text-muted-foreground">Sin salidas fijas todavía.</p>}
      {activos.length > 0 && <ul className="grid gap-2">{activos.map(fila)}</ul>}

      {editor ? (
        <FormularioSalida
          idBase={uid}
          editor={editor}
          onChange={setEditor}
          error={error}
          campoError={campoError}
          onLimpiarError={limpiarError}
          capacidadDefecto={capacidadDefecto}
          disabled={isPending}
          guardando={isPending}
          textoConfirmar="Guardar salida"
          onCancelar={() => {
            setEditor(null);
            limpiarError();
          }}
          onConfirmar={guardar}
        />
      ) : (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={nueva} disabled={isPending}>
            <Plus aria-hidden />
            Agregar salida
          </Button>
        </div>
      )}

      {inactivos.length > 0 && (
        <details className="text-[13px]">
          <summary className="cursor-pointer text-muted-foreground">Salidas quitadas ({inactivos.length})</summary>
          <ul className="mt-2 grid gap-2">{inactivos.map(fila)}</ul>
        </details>
      )}
    </fieldset>
  );
}
