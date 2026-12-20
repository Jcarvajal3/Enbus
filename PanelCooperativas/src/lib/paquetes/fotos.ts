// ─── Subida y borrado de fotos de paquetes (cliente) ────────────────────────
// Sube imágenes JPG, PNG o WebP (máx. 5 MB) al bucket público `fotos-paquetes`
// con el MIME real y rutas determinísticas `{cooperativaId}/{paqueteId}/{uuid}.{ext}`.

import type { SupabaseClient } from "@supabase/supabase-js";
import { humanizeError, isNetworkError } from "@/lib/errores";
import { extensionDeFoto } from "@/lib/fotos-archivo";
import { createClient } from "@/lib/supabase/client";
import {
  LIMITES_PAQUETE,
  MIMES_FOTO_PAQUETE,
  urlFotoPaquete,
  type MimeFotoPaquete,
} from "@/lib/types/paquetes";

const SET_MIMES = new Set<string>(MIMES_FOTO_PAQUETE);
const SEGMENTO_SEGURO_RE = /^[a-zA-Z0-9_-]{1,80}$/;

const MSG_TIPO_INVALIDO = "Elige una imagen válida (JPG, PNG o WebP).";
const MSG_VACIO = "El archivo seleccionado está vacío. Elige otra imagen.";
const MSG_TAMANO = "La foto supera el límite de 5 MB. Elige una imagen más liviana.";
const MSG_ERROR_SUBIDA = "No pudimos subir la foto del paquete. Intenta de nuevo.";

export type ResultadoSubirFotoPaquete =
  | { path: string; url: string; error?: undefined }
  | { error: string; path?: undefined; url?: undefined };

export function esMimeFotoPaqueteValido(mime: string): mime is MimeFotoPaquete {
  return SET_MIMES.has(mime.trim().toLowerCase());
}

/** Valida estrictamente formato (JPG/PNG/WebP) y peso (≤ 5 MB) antes de subir. */
export function validarArchivoFotoPaquete(
  archivo: File
): { ok: true; mime: MimeFotoPaquete } | { ok: false; error: string } {
  const mime = (archivo.type ?? "").trim().toLowerCase();
  if (!esMimeFotoPaqueteValido(mime)) {
    return { ok: false, error: MSG_TIPO_INVALIDO };
  }
  if (archivo.size <= 0) {
    return { ok: false, error: MSG_VACIO };
  }
  if (archivo.size > LIMITES_PAQUETE.MAX_BYTES_FOTO) {
    return { ok: false, error: MSG_TAMANO };
  }
  return { ok: true, mime };
}

function extraerRutaObjeto(path: string): string | null {
  const limpio = (path ?? "").trim();
  if (!limpio) return null;

  const bucket = LIMITES_PAQUETE.BUCKET_FOTOS;
  if (/^https?:\/\//i.test(limpio)) {
    const marca = `/${bucket}/`;
    const indice = limpio.indexOf(marca);
    if (indice < 0) return null;
    const ruta = limpio.slice(indice + marca.length).split(/[?#]/)[0];
    try {
      return decodeURIComponent(ruta) || null;
    } catch {
      return ruta || null;
    }
  }

  const sinSlashes = limpio.replace(/^\/+/, "");
  const prefijo = `${bucket}/`;
  const ruta = sinSlashes.startsWith(prefijo) ? sinSlashes.slice(prefijo.length) : sinSlashes;
  return ruta || null;
}

/**
 * Sube una foto al bucket `fotos-paquetes` en `{cooperativaId}/{paqueteId}/{uuid}.{ext}`
 * con `upsert: false` y el `contentType` real del archivo.
 */
export async function subirFotoPaquete(params: {
  archivo: File;
  cooperativaId: string;
  paqueteId: string;
  supabase?: Pick<SupabaseClient, "storage">;
}): Promise<ResultadoSubirFotoPaquete> {
  const { archivo, cooperativaId, paqueteId, supabase } = params;

  const validacion = validarArchivoFotoPaquete(archivo);
  if (!validacion.ok) return { error: validacion.error };

  const coop = cooperativaId.trim();
  const paq = paqueteId.trim();
  if (!SEGMENTO_SEGURO_RE.test(coop) || !SEGMENTO_SEGURO_RE.test(paq)) {
    return { error: "No pudimos identificar la carpeta del paquete para subir la foto." };
  }

  const ext = extensionDeFoto(validacion.mime);
  const path = `${coop}/${paq}/${crypto.randomUUID()}.${ext}`;
  const cliente = supabase ?? createClient();

  try {
    const { error } = await cliente.storage
      .from(LIMITES_PAQUETE.BUCKET_FOTOS)
      .upload(path, archivo, {
        upsert: false,
        contentType: validacion.mime,
      });

    if (error) {
      return { error: isNetworkError(error) ? humanizeError(error) : MSG_ERROR_SUBIDA };
    }

    const url = urlFotoPaquete(path);
    if (!url) {
      await eliminarFotoPaquete(path, cliente);
      return { error: MSG_ERROR_SUBIDA };
    }

    return { path, url };
  } catch (err) {
    return { error: isNetworkError(err) ? humanizeError(err) : MSG_ERROR_SUBIDA };
  }
}

/** Elimina una foto del bucket `fotos-paquetes` (mejor esfuerzo, nunca lanza). */
export async function eliminarFotoPaquete(
  path: string,
  supabase?: Pick<SupabaseClient, "storage">
): Promise<void> {
  const ruta = extraerRutaObjeto(path);
  if (!ruta) return;

  try {
    const cliente = supabase ?? createClient();
    await cliente.storage.from(LIMITES_PAQUETE.BUCKET_FOTOS).remove([ruta]);
  } catch {
    // Mejor esfuerzo: no debe bloquear la edición ni dejar la pantalla en error.
  }
}
