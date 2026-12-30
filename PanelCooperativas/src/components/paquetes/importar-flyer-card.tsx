"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from "react";
import {
  CheckCircle,
  ClipboardText,
  Image as ImageIcon,
  MagicWand,
  Sparkle,
  UploadSimple,
  X,
} from "@phosphor-icons/react";
import { AvisoError } from "@/components/aviso-error";
import { IconTile } from "@/components/icon-tile";
import { SegmentedControl } from "@/components/segmented-control";
import { TonoBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { avisarExito } from "@/lib/avisos";
import type { DatosPaqueteExtraidos } from "@/lib/paquetes/extraer-flyer";
import { validarArchivoFotoPaquete } from "@/lib/paquetes/fotos";
import { LIMITES_PAQUETE, MIMES_FOTO_PAQUETE } from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import { MSG_SIN_CONEXION, estaSinConexion } from "./helpers";

type ModoImportacion = "flyer" | "texto";

const OPCIONES_MODO: { valor: ModoImportacion; etiqueta: string }[] = [
  { valor: "flyer", etiqueta: "Subir flyer" },
  { valor: "texto", etiqueta: "Pegar texto" },
];

export function ImportarFlyerCard({
  disabled,
  usarComoPortada,
  onUsarComoPortadaChange,
  onArchivoSeleccionado,
  onDatosExtraidos,
}: {
  disabled?: boolean;
  usarComoPortada: boolean;
  onUsarComoPortadaChange: (usar: boolean) => void;
  onArchivoSeleccionado: (archivo: File | null) => void;
  onDatosExtraidos: (datos: DatosPaqueteExtraidos) => void;
}) {
  const uid = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [modo, setModo] = useState<ModoImportacion>("flyer");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [arrastrando, setArrastrando] = useState(false);
  const [analizando, setAnalizando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [camposDetectados, setCamposDetectados] = useState<string[]>([]);
  const [fuente, setFuente] = useState<"ia" | "texto_local" | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const analizar = async (params: { imagen?: File | null; textoPromo?: string }) => {
    if (analizando || disabled) return;
    const img = params.imagen ?? null;
    const txt = (params.textoPromo ?? "").trim();
    if (!img && !txt) return;

    if (estaSinConexion()) {
      setError(MSG_SIN_CONEXION);
      return;
    }

    setError(null);
    setAnalizando(true);

    try {
      const formData = new FormData();
      if (img) formData.append("imagen", img);
      if (txt) formData.append("texto", txt);

      const respuesta = await fetch("/api/paquetes/extraer-flyer", {
        method: "POST",
        body: formData,
      });

      const json = (await respuesta.json().catch(() => null)) as
        | { ok: true; data: DatosPaqueteExtraidos }
        | { ok: false; error?: string; requiereConfiguracionIA?: boolean }
        | null;

      if (!respuesta.ok || !json || !json.ok) {
        setError(
          (json && !json.ok && json.error) ||
            "No pudimos extraer los datos. Intenta de nuevo o llena los campos manualmente."
        );
        return;
      }

      setCamposDetectados(json.data.campos_detectados);
      setFuente(json.data.fuente);
      onDatosExtraidos(json.data);
      avisarExito(
        json.data.campos_detectados.length > 0
          ? `Listo: completamos ${json.data.campos_detectados.length} datos automáticamente. Revisa y guarda.`
          : "Analizamos el contenido. Revisa y completa los campos faltantes."
      );
    } catch {
      setError("Ocurrió un error al analizar el flyer. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setAnalizando(false);
    }
  };

  const procesarArchivo = (file: File) => {
    const val = validarArchivoFotoPaquete(file);
    if (!val.ok) {
      setError(val.error);
      return;
    }
    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setArchivo(file);
    onArchivoSeleccionado(file);
    onUsarComoPortadaChange(true);
    void analizar({ imagen: file, textoPromo: texto });
  };

  const alElegirArchivo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) procesarArchivo(file);
  };

  const alSoltar = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setArrastrando(false);
    if (disabled || analizando) return;
    const file = e.dataTransfer.files?.[0];
    if (file) procesarArchivo(file);
  };

  const alPegar = (e: ClipboardEvent<HTMLDivElement>) => {
    if (disabled || analizando) return;
    const items = Array.from(e.clipboardData?.items ?? []);
    const itemImagen = items.find((i) => i.type.startsWith("image/"));
    if (itemImagen) {
      const file = itemImagen.getAsFile();
      if (file) {
        e.preventDefault();
        setModo("flyer");
        procesarArchivo(file);
      }
    }
  };

  const quitarArchivo = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setArchivo(null);
    setCamposDetectados([]);
    setFuente(null);
    setError(null);
    onArchivoSeleccionado(null);
    onUsarComoPortadaChange(false);
  };

  return (
    <Card
      onPaste={alPegar}
      className="border border-accent-strong/20 bg-card shadow-card"
    >
      <CardContent className="flex flex-col gap-4 pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <IconTile icon={MagicWand} tone="brand" size="md" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] leading-snug font-semibold text-foreground">
                  Autocompletar en segundos
                </h2>
                <TonoBadge tono="info">Rápido</TonoBadge>
              </div>
              <p className="text-[13px] text-muted-foreground">
                Sube el flyer del tour o pega tu texto de WhatsApp y llenamos destino, precio, fechas e incluidos automáticamente.
              </p>
            </div>
          </div>

          <SegmentedControl<ModoImportacion>
            value={modo}
            onChange={setModo}
            opciones={OPCIONES_MODO}
            etiqueta="Modo de autocompletado"
            className="shrink-0"
          />
        </div>

        {modo === "flyer" ? (
          <>
            <input
              ref={inputRef}
              type="file"
              accept={MIMES_FOTO_PAQUETE.join(",")}
              onChange={alElegirArchivo}
              className="sr-only"
              aria-label="Subir imagen de flyer para autocompletar"
            />

            {!archivo ? (
              <div
                role="button"
                tabIndex={disabled || analizando ? -1 : 0}
                onClick={() => !disabled && !analizando && inputRef.current?.click()}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !disabled && !analizando) {
                    e.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!disabled && !analizando) setArrastrando(true);
                }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={alSoltar}
                className={cn(
                  "flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-5 py-7 text-center transition-colors outline-none focus-visible:border-accent-strong focus-visible:ring-[3px] focus-visible:ring-accent-strong/30",
                  arrastrando
                    ? "border-accent-strong bg-accent-light/40"
                    : "border-input-border bg-surface hover:border-accent-strong/60 hover:bg-surface-dark/40",
                  (disabled || analizando) && "pointer-events-none opacity-60"
                )}
              >
                <div className="flex size-12 items-center justify-center rounded-2xl bg-card text-accent-strong shadow-subtle">
                  <UploadSimple className="size-6" aria-hidden />
                </div>
                <div className="flex flex-col gap-0.5">
                  <p className="text-[15px] font-semibold text-foreground">
                    Arrastra tu flyer aquí, tócalo para subir o pega con Ctrl+V
                  </p>
                  <p className="text-[13px] text-muted-foreground">
                    JPG, PNG o WebP (máx. {Math.round(LIMITES_PAQUETE.MAX_BYTES_FOTO / (1024 * 1024))} MB) · También lo guardamos como portada si quieres
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3 rounded-xl bg-surface p-4 sm:flex-row sm:items-center">
                <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-surface-dark">
                  {previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Vista previa del flyer"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center">
                      <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
                    </div>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-foreground">
                        {archivo.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {analizando
                          ? "Leyendo flyer y rellenando campos…"
                          : camposDetectados.length > 0
                            ? `Detectamos ${camposDetectados.length} datos del tour.`
                            : "Imagen lista para analizar."}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={analizando || disabled}
                        onClick={() => inputRef.current?.click()}
                      >
                        Cambiar
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        disabled={analizando || disabled}
                        aria-label="Quitar flyer"
                        onClick={quitarArchivo}
                      >
                        <X aria-hidden />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-border pt-2">
                    <label
                      htmlFor={`${uid}-usar-portada`}
                      className="cursor-pointer text-[13px] font-medium text-foreground"
                    >
                      Usar este flyer como foto de portada del paquete
                    </label>
                    <Switch
                      id={`${uid}-usar-portada`}
                      checked={usarComoPortada}
                      disabled={analizando || disabled}
                      onCheckedChange={onUsarComoPortadaChange}
                    />
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <Textarea
              id={`${uid}-texto-promo`}
              rows={4}
              value={texto}
              disabled={analizando || disabled}
              maxLength={4000}
              placeholder="Ej. Tour Chichiriviche del 16 al 17 de Enero 2027 · $99.99 · 2 días y 1 noche · Salidas desde Caracas, Maracay y Valencia a las 11:00 PM · Incluye transporte A/A, hospedaje, comidas y lanchas a los cayos…"
              onChange={(e) => {
                setTexto(e.target.value);
                if (error) setError(null);
              }}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Pega tu mensaje de WhatsApp o Instagram tal cual lo envías a tus clientes.
              </p>
              <Button
                type="button"
                variant="outline"
                size="default"
                disabled={analizando || disabled || texto.trim().length < 8}
                aria-busy={analizando || undefined}
                onClick={() => void analizar({ imagen: archivo, textoPromo: texto })}
              >
                {analizando ? <Spinner size="sm" aria-hidden /> : <ClipboardText aria-hidden />}
                {analizando ? "Analizando…" : "Rellenar campos"}
              </Button>
            </div>
          </div>
        )}

        {analizando && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-lg bg-info-light px-4 py-3 text-[13px] font-medium text-info-deep"
          >
            <Spinner size="sm" aria-hidden />
            Leyendo flyer y detectando destino, precio, fechas, itinerario y servicios incluidos…
          </div>
        )}

        {error && <AvisoError>{error}</AvisoError>}

        {!analizando && camposDetectados.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-2 rounded-lg bg-success-light px-4 py-3 text-success-deep"
          >
            <p className="flex items-center gap-1.5 text-[13px] font-semibold">
              <Sparkle weight="fill" className="size-4 shrink-0" aria-hidden />
              Campos rellenados automáticamente
              {fuente === "texto_local" ? " desde tu texto" : " con IA"}:
            </p>
            <div className="flex flex-wrap gap-1.5">
              {camposDetectados.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1 rounded-full bg-card/85 px-2.5 py-0.5 text-xs font-medium text-foreground"
                >
                  <CheckCircle weight="fill" className="size-3.5 text-success-text" aria-hidden />
                  {c}
                </span>
              ))}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
