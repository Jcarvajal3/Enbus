"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from "react";
import {
  CaretDown,
  CaretUp,
  CheckCircle,
  ClipboardText,
  FileDoc,
  FilePdf,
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
import {
  extraerDesdeTextoLocal,
  type DatosPaqueteExtraidos,
  type FuenteExtraccionFlyer,
} from "@/lib/paquetes/extraer-flyer";
import { validarArchivoFotoPaquete } from "@/lib/paquetes/fotos";
import {
  ACCEPT_FLYER_Y_CONTRATOS,
  MAX_BYTES_DOCUMENTO,
  detectarTipoArchivoImportado,
  extraerDatosDesdeArchivoOffline,
  type ProgresoOCR,
  type TipoArchivoImportado,
} from "@/lib/paquetes/ocr-flyer";
import { LIMITES_PAQUETE } from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";

type ModoImportacion = "archivo" | "texto";

const OPCIONES_MODO: { valor: ModoImportacion; etiqueta: string }[] = [
  { valor: "archivo", etiqueta: "Flyer / Contrato" },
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
  const [modo, setModo] = useState<ModoImportacion>("archivo");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [tipoArchivo, setTipoArchivo] = useState<TipoArchivoImportado>("no_soportado");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [arrastrando, setArrastrando] = useState(false);
  const [analizando, setAnalizando] = useState(false);
  const [progreso, setProgreso] = useState<ProgresoOCR | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avisoSuave, setAvisoSuave] = useState<string | null>(null);
  const [camposDetectados, setCamposDetectados] = useState<string[]>([]);
  const [fuente, setFuente] = useState<FuenteExtraccionFlyer | null>(null);
  const [textoExtraido, setTextoExtraido] = useState<string | null>(null);
  const [mostrarTextoExtraido, setMostrarTextoExtraido] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const analizarArchivoOffline = async (file: File, tipo: TipoArchivoImportado, textoExtra?: string) => {
    if (analizando || disabled) return;
    setError(null);
    setAvisoSuave(null);
    setAnalizando(true);
    setProgreso({
      etapa:
        tipo === "word"
          ? "Leyendo contrato Word (.docx)…"
          : tipo === "pdf"
            ? "Abriendo documento PDF…"
            : "Iniciando lector OCR offline…",
      porcentaje: 8,
    });

    try {
      const datos = await extraerDatosDesdeArchivoOffline(file, {
        textoExtra,
        onProgreso: setProgreso,
      });

      setCamposDetectados(datos.campos_detectados);
      setFuente(datos.fuente);
      setTextoExtraido(datos.texto_ocr ?? null);
      setMostrarTextoExtraido(false);
      onDatosExtraidos(datos);

      if (datos.campos_detectados.length > 0) {
        avisarExito(
          `Listo: completamos ${datos.campos_detectados.length} datos automáticamente. Revisa y guarda.`
        );
      } else {
        setAvisoSuave(
          tipo === "imagen"
            ? "Guardamos la imagen como portada, pero este flyer tiene poco texto legible para OCR. Completa los campos abajo o pega el texto."
            : "Leímos el documento pero detectamos pocos campos estructurados. Puedes revisar el texto leído o completar los campos abajo."
        );
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "No pudimos leer este archivo. Prueba con JPG, PNG, WebP, Word (.docx) o PDF (.pdf)."
      );
    } finally {
      setAnalizando(false);
      setProgreso(null);
    }
  };

  const analizarTextoOffline = (textoPromo: string) => {
    const limpio = textoPromo.trim();
    if (analizando || disabled || limpio.length < 8) return;
    setError(null);
    setAvisoSuave(null);

    const datos = extraerDesdeTextoLocal(limpio, { fuente: "texto_local" });
    setCamposDetectados(datos.campos_detectados);
    setFuente(datos.fuente);
    setTextoExtraido(null);
    onDatosExtraidos(datos);

    if (datos.campos_detectados.length > 0) {
      avisarExito(`Listo: completamos ${datos.campos_detectados.length} datos desde tu texto.`);
    } else {
      setAvisoSuave("No detectamos destino ni precio en ese texto. Revisa o completa los campos abajo.");
    }
  };

  const procesarArchivo = (file: File) => {
    const tipo = detectarTipoArchivoImportado(file);
    if (tipo === "no_soportado") {
      setError("Formato no compatible. Sube un flyer (JPG, PNG, WebP) o un contrato en Word (.docx) o PDF (.pdf).");
      return;
    }

    if (tipo === "imagen") {
      const val = validarArchivoFotoPaquete(file);
      if (!val.ok) {
        setError(val.error);
        return;
      }
    } else if (file.size > MAX_BYTES_DOCUMENTO) {
      setError("El documento supera el límite de 15 MB. Comprime el PDF o Word e intenta de nuevo.");
      return;
    }

    setError(null);
    setAvisoSuave(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);

    if (tipo === "imagen") {
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      onArchivoSeleccionado(file);
      onUsarComoPortadaChange(true);
    } else {
      setPreviewUrl(null);
      onArchivoSeleccionado(null);
      onUsarComoPortadaChange(false);
    }

    setArchivo(file);
    setTipoArchivo(tipo);
    void analizarArchivoOffline(file, tipo, texto);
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
        setModo("archivo");
        procesarArchivo(file);
      }
    }
  };

  const quitarArchivo = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setArchivo(null);
    setTipoArchivo("no_soportado");
    setCamposDetectados([]);
    setFuente(null);
    setTextoExtraido(null);
    setMostrarTextoExtraido(false);
    setError(null);
    setAvisoSuave(null);
    onArchivoSeleccionado(null);
    onUsarComoPortadaChange(false);
  };

  const etiquetaFuente =
    fuente === "documento_local"
      ? " desde tu documento"
      : fuente === "ocr_local"
        ? " (OCR offline)"
        : " desde tu texto";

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
                <TonoBadge tono="exito">Gratis · Offline</TonoBadge>
              </div>
              <p className="text-[13px] text-muted-foreground">
                Sube un flyer (JPG/PNG), un contrato en Word (.docx) o PDF, o pega tu texto de WhatsApp. Extraemos destino, precio, fechas, itinerario y políticas directo en tu navegador.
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

        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT_FLYER_Y_CONTRATOS}
          onChange={alElegirArchivo}
          className="sr-only"
          aria-label="Subir flyer o contrato Word/PDF para autocompletar"
        />

        {modo === "archivo" ? (
          !archivo ? (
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
                  Arrastra tu flyer o contrato aquí, tócalo para subir o pega una foto con Ctrl+V
                </p>
                <p className="text-[13px] text-muted-foreground">
                  Flyer JPG/PNG/WebP (máx. {Math.round(LIMITES_PAQUETE.MAX_BYTES_FOTO / (1024 * 1024))} MB) · Contrato Word (.docx) o PDF (.pdf) (máx. 15 MB)
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 rounded-xl bg-surface p-4 sm:flex-row sm:items-center">
              <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-dark">
                {tipoArchivo === "imagen" && previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewUrl}
                    alt="Vista previa del flyer"
                    className="size-full object-cover"
                  />
                ) : tipoArchivo === "word" ? (
                  <FileDoc className="size-9 text-accent-strong" aria-hidden />
                ) : tipoArchivo === "pdf" ? (
                  <FilePdf className="size-9 text-destructive-text" aria-hidden />
                ) : (
                  <ImageIcon className="size-6 text-muted-foreground" aria-hidden />
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[14px] font-semibold text-foreground">
                        {archivo.name}
                      </p>
                      {tipoArchivo === "word" && <TonoBadge tono="info">Word .docx</TonoBadge>}
                      {tipoArchivo === "pdf" && <TonoBadge tono="info">PDF</TonoBadge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {analizando
                        ? progreso?.etapa ?? "Leyendo archivo localmente…"
                        : camposDetectados.length > 0
                          ? `Detectamos ${camposDetectados.length} datos del tour.`
                          : "Archivo procesado."}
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
                      aria-label="Quitar archivo"
                      onClick={quitarArchivo}
                    >
                      <X aria-hidden />
                    </Button>
                  </div>
                </div>

                {tipoArchivo === "imagen" ? (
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
                ) : (
                  <p className="border-t border-border pt-2 text-xs text-muted-foreground">
                    Contrato leído para rellenar el paquete (no se sube como foto de portada; podrás agregar las fotos después o subir un flyer).
                  </p>
                )}
              </div>
            </div>
          )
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
                Pega tu mensaje de WhatsApp, Instagram o texto de contrato tal cual lo envías a tus clientes.
              </p>
              <Button
                type="button"
                variant="outline"
                size="default"
                disabled={analizando || disabled || texto.trim().length < 8}
                onClick={() => analizarTextoOffline(texto)}
              >
                <ClipboardText aria-hidden />
                Rellenar campos
              </Button>
            </div>
          </div>
        )}

        {analizando && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-2 rounded-lg bg-info-light px-4 py-3 text-[13px] font-medium text-info-deep"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Spinner size="sm" aria-hidden />
                {progreso?.etapa ?? "Leyendo archivo localmente…"}
              </span>
              <span className="tabular-nums font-semibold">
                {progreso?.porcentaje ?? 15}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-info-deep/15">
              <div
                className="h-full rounded-full bg-info-deep transition-all duration-200"
                style={{ width: `${progreso?.porcentaje ?? 15}%` }}
              />
            </div>
          </div>
        )}

        {error && <AvisoError>{error}</AvisoError>}

        {!analizando && avisoSuave && (
          <div
            role="status"
            className="rounded-lg bg-warning-light px-4 py-3 text-[13px] font-medium text-warning-deep"
          >
            {avisoSuave}
          </div>
        )}

        {!analizando && camposDetectados.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-2.5 rounded-lg bg-success-light px-4 py-3 text-success-deep"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold">
                <Sparkle weight="fill" className="size-4 shrink-0" aria-hidden />
                Campos rellenados automáticamente{etiquetaFuente}:
              </p>
              {textoExtraido && (
                <button
                  type="button"
                  onClick={() => setMostrarTextoExtraido((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold underline-offset-2 hover:underline"
                >
                  {mostrarTextoExtraido ? "Ocultar texto leído" : "Ver texto leído"}
                  {mostrarTextoExtraido ? <CaretUp className="size-3.5" /> : <CaretDown className="size-3.5" />}
                </button>
              )}
            </div>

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

            {textoExtraido && mostrarTextoExtraido && (
              <div className="flex flex-col gap-2 border-t border-success-text/20 pt-2.5">
                <pre className="max-h-36 overflow-auto rounded-md bg-card/90 p-2.5 font-sans text-xs whitespace-pre-wrap text-foreground">
                  {textoExtraido}
                </pre>
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setTexto(textoExtraido);
                      setModo("texto");
                    }}
                  >
                    Editar texto y volver a aplicar
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
