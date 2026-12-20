"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Image as ImageIcon, Star, Trash, UploadSimple } from "@phosphor-icons/react";
import { guardarPaquete } from "@/app/cooperativas/(panel)/paquetes/actions";
import { AvisoError } from "@/components/aviso-error";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { IconTile } from "@/components/icon-tile";
import { TonoBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { avisarError, avisarExito } from "@/lib/avisos";
import { eliminarFotoPaquete, subirFotoPaquete } from "@/lib/paquetes/fotos";
import {
  LIMITES_PAQUETE,
  MIMES_FOTO_PAQUETE,
  urlFotoPaquete,
  type GuardarPaqueteInput,
  type Paquete,
} from "@/lib/types/paquetes";
import { MSG_SIN_CONEXION, estaSinConexion } from "./helpers";

function construirInputDesdePaquete(paquete: Paquete, fotos: string[]): GuardarPaqueteInput {
  return {
    id: paquete.id,
    titulo: paquete.titulo,
    descripcion_corta: paquete.descripcion_corta,
    descripcion: paquete.descripcion,
    estado_destino: paquete.estado_destino,
    ciudad_destino: paquete.ciudad_destino,
    ciudad_salida: paquete.ciudad_salida,
    punto_encuentro: paquete.punto_encuentro,
    tipo_duracion: paquete.tipo_duracion,
    duracion_dias: paquete.duracion_dias,
    duracion_noches: paquete.duracion_noches,
    precio_usd: paquete.precio_usd,
    incluye: paquete.incluye,
    no_incluye: paquete.no_incluye,
    itinerario: paquete.itinerario,
    recomendaciones: paquete.recomendaciones,
    politica_cancelacion: paquete.politica_cancelacion,
    fotos,
  };
}

function ImagenGaleria({ src, alt }: { src: string | null; alt: string }) {
  const [fallo, setFallo] = useState(false);

  if (!src || fallo) {
    return (
      <div className="flex size-full items-center justify-center bg-surface">
        <IconTile icon={ImageIcon} tone="neutral" size="lg" />
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions -- fallback visual si la foto no carga
    <img
      src={src}
      alt={alt}
      onError={() => setFallo(true)}
      className="size-full object-cover"
    />
  );
}

export function TabFotos({
  paquete,
  cooperativaId,
  esAdmin,
  onActualizado,
}: {
  paquete: Paquete;
  cooperativaId: string;
  esAdmin: boolean;
  onActualizado(paquete: Paquete): void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [progreso, setProgreso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupadoPath, setOcupadoPath] = useState<string | null>(null);
  const [fotoAEliminar, setFotoAEliminar] = useState<string | null>(null);

  const fotos = paquete.fotos;
  const cuposDisponibles = Math.max(0, LIMITES_PAQUETE.MAX_FOTOS - fotos.length);
  const puedeSubir = esAdmin && cuposDisponibles > 0 && !subiendo;

  const abrirSelector = () => {
    if (!puedeSubir) return;
    inputRef.current?.click();
  };

  const manejarArchivos = async (e: ChangeEvent<HTMLInputElement>) => {
    const lista = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (lista.length === 0 || !esAdmin) return;
    if (estaSinConexion()) {
      setError(MSG_SIN_CONEXION);
      return;
    }

    setError(null);
    const aSubir = lista.slice(0, cuposDisponibles);
    if (lista.length > cuposDisponibles) {
      avisarError(
        `Solo puedes agregar ${cuposDisponibles} ${cuposDisponibles === 1 ? "foto más" : "fotos más"} (máximo ${LIMITES_PAQUETE.MAX_FOTOS}).`
      );
    }

    setSubiendo(true);
    const nuevasRutas: string[] = [];
    const erroresSubida: string[] = [];

    try {
      for (let i = 0; i < aSubir.length; i += 1) {
        setProgreso(`Subiendo ${i + 1} de ${aSubir.length}…`);
        const res = await subirFotoPaquete({
          archivo: aSubir[i],
          cooperativaId,
          paqueteId: paquete.id,
        });
        if (res.error !== undefined) {
          erroresSubida.push(`${aSubir[i].name}: ${res.error}`);
        } else {
          nuevasRutas.push(res.path);
        }
      }

      if (nuevasRutas.length > 0) {
        setProgreso("Guardando galería…");
        const actualizadas = [...fotos, ...nuevasRutas];
        const guardado = await guardarPaquete(construirInputDesdePaquete(paquete, actualizadas));
        if (!guardado.success) {
          await Promise.all(nuevasRutas.map((ruta) => eliminarFotoPaquete(ruta)));
          setError(guardado.error);
        } else {
          onActualizado(guardado.data);
          avisarExito(
            nuevasRutas.length === 1
              ? "Foto agregada a la galería."
              : `${nuevasRutas.length} fotos agregadas a la galería.`
          );
        }
      }

      if (erroresSubida.length > 0) {
        setError(erroresSubida.join(" · "));
      }
    } finally {
      setSubiendo(false);
      setProgreso(null);
    }
  };

  const marcarPortada = async (path: string) => {
    if (!esAdmin || subiendo || ocupadoPath) return;
    if (estaSinConexion()) {
      setError(MSG_SIN_CONEXION);
      return;
    }

    setError(null);
    setOcupadoPath(path);
    try {
      const reordenadas = [path, ...fotos.filter((f) => f !== path)];
      const guardado = await guardarPaquete(construirInputDesdePaquete(paquete, reordenadas));
      if (!guardado.success) {
        setError(guardado.error);
        return;
      }
      onActualizado(guardado.data);
      avisarExito("Foto de portada actualizada.");
    } finally {
      setOcupadoPath(null);
    }
  };

  const confirmarEliminar = async () => {
    if (!fotoAEliminar || !esAdmin) return;
    if (estaSinConexion()) {
      return { ok: false, error: MSG_SIN_CONEXION };
    }

    const restantes = fotos.filter((f) => f !== fotoAEliminar);
    const guardado = await guardarPaquete(construirInputDesdePaquete(paquete, restantes));
    if (!guardado.success) {
      return { ok: false, error: guardado.error };
    }

    onActualizado(guardado.data);
    await eliminarFotoPaquete(fotoAEliminar);
    avisarExito("Foto eliminada.");
    return { ok: true };
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-1">
            <CardTitle>Galería de fotos</CardTitle>
            <CardDescription>
              Hasta {LIMITES_PAQUETE.MAX_FOTOS} imágenes (JPG, PNG o WebP, máx. 5 MB). La primera
              es la portada ({fotos.length} / {LIMITES_PAQUETE.MAX_FOTOS}).
            </CardDescription>
          </div>
          {esAdmin && (
            <>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={MIMES_FOTO_PAQUETE.join(",")}
                onChange={manejarArchivos}
                className="sr-only"
                aria-label="Seleccionar fotos del paquete"
              />
              <Button
                type="button"
                size="lg"
                disabled={!puedeSubir}
                aria-busy={subiendo || undefined}
                onClick={abrirSelector}
                className="max-md:w-full"
              >
                {subiendo ? <Spinner size="sm" aria-hidden /> : <UploadSimple aria-hidden />}
                {subiendo
                  ? progreso ?? "Subiendo…"
                  : cuposDisponibles === 0
                    ? "Límite alcanzado"
                    : "Subir fotos"}
              </Button>
            </>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          {error && <AvisoError>{error}</AvisoError>}

          {fotos.length === 0 ? (
            <EmptyState
              compacto
              icon={ImageIcon}
              tono="sky"
              title="Aún no has subido fotos"
              description={
                esAdmin
                  ? "Agrega imágenes atractivas del destino para mostrarlas en la ficha del paquete."
                  : "Este paquete todavía no tiene fotos cargadas."
              }
            />
          ) : (
            <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" aria-label="Fotos del paquete">
              {fotos.map((path, index) => {
                const url = urlFotoPaquete(path);
                const esPortada = index === 0;
                const procesandoEsta = ocupadoPath === path;

                return (
                  <li
                    key={path}
                    className="flex flex-col overflow-hidden rounded-xl bg-surface"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-dark">
                      <ImagenGaleria src={url} alt={`Foto ${index + 1} de ${paquete.titulo}`} />
                      {esPortada && (
                        <div className="absolute top-3 left-3">
                          <TonoBadge tono="exito">Portada</TonoBadge>
                        </div>
                      )}
                    </div>
                    {esAdmin && (
                      <div className="flex items-center justify-between gap-2 p-3">
                        {esPortada ? (
                          <span className="text-[13px] font-medium text-muted-foreground">
                            Imagen principal
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="default"
                            disabled={Boolean(ocupadoPath) || subiendo}
                            aria-busy={procesandoEsta || undefined}
                            onClick={() => void marcarPortada(path)}
                          >
                            {procesandoEsta ? (
                              <Spinner size="sm" aria-hidden />
                            ) : (
                              <Star aria-hidden />
                            )}
                            Usar de portada
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={Boolean(ocupadoPath) || subiendo}
                          aria-label={`Eliminar foto ${index + 1}`}
                          onClick={() => setFotoAEliminar(path)}
                          className="shrink-0 text-muted-foreground hover:text-destructive-text"
                        >
                          <Trash aria-hidden />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(fotoAEliminar)}
        onOpenChange={(abierto) => {
          if (!abierto) setFotoAEliminar(null);
        }}
        titulo="Eliminar foto"
        descripcion="Esta imagen dejará de aparecer en la ficha pública del paquete."
        verbo="Eliminar foto"
        verboCargando="Eliminando…"
        tono="destructive"
        onConfirm={confirmarEliminar}
      />
    </div>
  );
}
