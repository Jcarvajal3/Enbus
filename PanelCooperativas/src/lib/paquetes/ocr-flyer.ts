"use client";

// ─── Extractor 100 % gratuito y offline para flyers (OCR) y contratos Word/PDF ─
// Ejecuta todo en el navegador sin claves de API ni costos externos:
// - Imágenes (JPG/PNG/WebP): Tesseract.js con assets locales en `/ocr/*`.
// - Word (.docx): Mammoth (extracción directa en memoria).
// - PDF (.pdf): pdfjs-dist con worker local `/ocr/pdf.worker.min.mjs` + respaldo
//   automático de Tesseract.js si el PDF está escaneado como imagen.

import { OEM, type Worker } from "tesseract.js";
import {
  extraerDesdeTextoLocal,
  type DatosPaqueteExtraidos,
} from "@/lib/paquetes/extraer-flyer";
import { MIMES_FOTO_PAQUETE } from "@/lib/types/paquetes";

export interface ProgresoOCR {
  etapa: string;
  porcentaje: number;
}

export type TipoArchivoImportado = "imagen" | "pdf" | "word" | "no_soportado";

export const MAX_BYTES_DOCUMENTO = 15 * 1024 * 1024; // 15 MB para PDF/Word

export const ACCEPT_FLYER_Y_CONTRATOS = [
  ...MIMES_FOTO_PAQUETE,
  "application/pdf",
  ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".docx",
].join(",");

const MIMES_IMAGEN = new Set<string>(MIMES_FOTO_PAQUETE);

export function detectarTipoArchivoImportado(archivo: File): TipoArchivoImportado {
  const mime = (archivo.type || "").toLowerCase();
  const nombre = archivo.name.toLowerCase();

  if (MIMES_IMAGEN.has(mime) || /\.(jpe?g|png|webp)$/i.test(nombre)) {
    return "imagen";
  }
  if (mime === "application/pdf" || nombre.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    nombre.endsWith(".docx")
  ) {
    return "word";
  }
  return "no_soportado";
}

let workerPromise: Promise<Worker> | null = null;
let progresoActivo: ((p: ProgresoOCR) => void) | null = null;

function mapearEstadoTesseract(status: string, progress: number): ProgresoOCR {
  const pct = Math.max(5, Math.min(98, Math.round(progress * 100)));
  if (status.includes("loading tesseract")) {
    return { etapa: "Cargando motor OCR offline…", porcentaje: Math.min(25, Math.max(10, Math.round(pct * 0.25))) };
  }
  if (status.includes("initializing tesseract") || status.includes("loading language")) {
    return { etapa: "Cargando idioma español…", porcentaje: Math.min(45, 25 + Math.round(pct * 0.2)) };
  }
  if (status.includes("initializing api")) {
    return { etapa: "Preparando lector…", porcentaje: 50 };
  }
  if (status.includes("recognizing text")) {
    return { etapa: "Leyendo texto del flyer…", porcentaje: Math.min(96, 50 + Math.round(pct * 0.46)) };
  }
  return { etapa: "Procesando imagen…", porcentaje: pct };
}

async function obtenerWorkerOCR(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import("tesseract.js");
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const worker = await createWorker("spa", OEM.LSTM_ONLY, {
        workerPath: `${origin}/ocr/worker.min.js`,
        corePath: `${origin}/ocr/core`,
        langPath: `${origin}/ocr/lang`,
        logger: (msg) => {
          if (progresoActivo && msg && typeof msg.status === "string") {
            progresoActivo(mapearEstadoTesseract(msg.status, typeof msg.progress === "number" ? msg.progress : 0));
          }
        },
      });
      return worker;
    })().catch((err) => {
      workerPromise = null;
      throw err;
    });
  }
  return workerPromise;
}

/**
 * Escala y mejora ligeramente el contraste de la imagen en Canvas para acelerar
 * Tesseract y mejorar la legibilidad de flyers con fotos y degradados.
 */
async function prepararCanvas(
  archivo: File | Blob,
  invertido = false
): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("No se pudo abrir la imagen del flyer."));
      el.src = url;
    });

    const maxDim = 1600;
    const minDim = 900;
    const mayor = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
    let escala = 1;
    if (mayor > maxDim) {
      escala = maxDim / mayor;
    } else if (mayor < minDim && mayor > 0) {
      escala = Math.min(2, minDim / mayor);
    }

    const w = Math.max(1, Math.round((img.naturalWidth || img.width) * escala));
    const h = Math.max(1, Math.round((img.naturalHeight || img.height) * escala));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("El navegador no soporta Canvas 2D.");

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.filter = invertido
      ? "grayscale(1) invert(1) contrast(1.45)"
      : "contrast(1.16) saturate(1.05)";
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Extrae texto de un contrato o ficha en Word (.docx) 100 % en el navegador. */
async function leerWordOffline(
  archivo: File,
  reportar: (etapa: string, pct: number) => void
): Promise<string> {
  reportar("Leyendo documento Word (.docx)…", 35);
  const mammoth = await import("mammoth");
  const arrayBuffer = await archivo.arrayBuffer();
  const resultado = await mammoth.extractRawText({ arrayBuffer });
  reportar("Analizando cláusulas, precios y fechas del contrato…", 88);
  return (resultado.value || "").trim();
}

/**
 * Extrae texto de un PDF (.pdf) usando pdfjs-dist offline; si el PDF es un
 * documento escaneado sin texto seleccionable, aplica Tesseract.js a las
 * primeras páginas automáticamente.
 */
async function leerPdfOffline(
  archivo: File,
  onProgreso?: (progreso: ProgresoOCR) => void
): Promise<{ texto: string; usadoOcr: boolean; confianza: number | null }> {
  const reportar = (etapa: string, porcentaje: number) => onProgreso?.({ etapa, porcentaje });
  reportar("Abriendo documento PDF…", 15);

  const pdfjs = await import("pdfjs-dist");
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  pdfjs.GlobalWorkerOptions.workerSrc = `${origin}/ocr/pdf.worker.min.mjs`;

  const datos = new Uint8Array(await archivo.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data: datos, useWorkerFetch: false });
  const doc = await loadingTask.promise;
  const maxPaginasTexto = Math.min(doc.numPages, 10);
  const textosPaginas: string[] = [];

  for (let num = 1; num <= maxPaginasTexto; num += 1) {
    reportar(`Leyendo página ${num} de ${maxPaginasTexto} del PDF…`, 20 + Math.round((num / maxPaginasTexto) * 45));
    const page = await doc.getPage(num);
    const content = await page.getTextContent();
    const lineas: string[] = [];
    let lineaActual = "";
    for (const item of content.items) {
      if (!("str" in item)) continue;
      const s = item.str;
      lineaActual += lineaActual && s && !lineaActual.endsWith(" ") && !s.startsWith(" ") ? ` ${s}` : s;
      if ("hasEOL" in item && item.hasEOL) {
        if (lineaActual.trim()) lineas.push(lineaActual.trim());
        lineaActual = "";
      }
    }
    if (lineaActual.trim()) lineas.push(lineaActual.trim());
    textosPaginas.push(lineas.join("\n"));
  }

  const textoDirecto = textosPaginas.join("\n").trim();
  const palabrasDirectas = (textoDirecto.match(/[a-záéíóúñ]{3,}/gi) ?? []).length;

  // Si el PDF trae texto real seleccionable, devolverlo al instante sin OCR
  if (palabrasDirectas >= 10) {
    await loadingTask.destroy();
    reportar("Extrayendo datos del contrato PDF…", 95);
    return { texto: textoDirecto, usadoOcr: false, confianza: null };
  }

  // Respaldo OCR offline para PDFs escaneados (hasta 2 páginas)
  const maxPaginasOcr = Math.min(doc.numPages, 2);
  const textosOcr: string[] = [];
  let mejorConfianza = 0;

  progresoActivo = onProgreso ?? null;
  try {
    const worker = await obtenerWorkerOCR();
    for (let num = 1; num <= maxPaginasOcr; num += 1) {
      reportar(`PDF escaneado: aplicando OCR a página ${num}/${maxPaginasOcr}…`, 55 + num * 15);
      const page = await doc.getPage(num);
      const viewport = page.getViewport({ scale: 1.8 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, canvas, viewport }).promise;
      const res = await worker.recognize(canvas);
      if (res.data.text?.trim()) textosOcr.push(res.data.text.trim());
      mejorConfianza = Math.max(mejorConfianza, Math.round(res.data.confidence || 0));
    }
  } finally {
    progresoActivo = null;
    await loadingTask.destroy();
  }

  return {
    texto: [textoDirecto, ...textosOcr].filter(Boolean).join("\n").trim(),
    usadoOcr: true,
    confianza: mejorConfianza || null,
  };
}

/**
 * Lee cualquier imagen de flyer en el navegador con Tesseract.js (gratis y offline)
 * y extrae automáticamente los campos del paquete turístico.
 */
export async function extraerDatosDesdeFlyerOffline(
  archivo: File | Blob,
  opciones?: {
    textoExtra?: string;
    onProgreso?: (progreso: ProgresoOCR) => void;
  }
): Promise<DatosPaqueteExtraidos> {
  const reportar = (etapa: string, porcentaje: number) => {
    opciones?.onProgreso?.({ etapa, porcentaje });
  };

  reportar("Optimizando imagen del flyer…", 8);
  const canvasNormal = await prepararCanvas(archivo, false);

  progresoActivo = opciones?.onProgreso ?? null;
  try {
    const worker = await obtenerWorkerOCR();
    const res1 = await worker.recognize(canvasNormal);
    let textoFinal = (res1.data.text || "").trim();
    let confianza = Math.round(res1.data.confidence || 0);

    // Si es un flyer oscuro (texto blanco sobre fondo oscuro), hacer una 2.ª pasada invertida
    const letrasUtiles = (textoFinal.match(/[a-záéíóúñ]{3,}/gi) ?? []).length;
    if (letrasUtiles < 8 || confianza < 42) {
      reportar("Mejorando lectura de textos claros…", 78);
      const canvasInvertido = await prepararCanvas(archivo, true);
      const res2 = await worker.recognize(canvasInvertido);
      const texto2 = (res2.data.text || "").trim();
      if (texto2.length > 12) {
        textoFinal = [textoFinal, texto2].filter(Boolean).join("\n");
        confianza = Math.max(confianza, Math.round(res2.data.confidence || 0));
      }
    }

    reportar("Detectando destino, precio, fechas e incluidos…", 98);
    const combinado = [textoFinal, opciones?.textoExtra?.trim()].filter(Boolean).join("\n");

    return extraerDesdeTextoLocal(combinado, {
      fuente: "ocr_local",
      confianzaOcr: confianza,
    });
  } finally {
    progresoActivo = null;
  }
}

/**
 * Punto de entrada unificado offline: acepta flyers (JPG/PNG/WebP), contratos
 * Word (.docx) o PDF (.pdf) y rellena automáticamente el formulario de paquetes.
 */
export async function extraerDatosDesdeArchivoOffline(
  archivo: File,
  opciones?: {
    textoExtra?: string;
    onProgreso?: (progreso: ProgresoOCR) => void;
  }
): Promise<DatosPaqueteExtraidos> {
  const tipo = detectarTipoArchivoImportado(archivo);
  const reportar = (etapa: string, porcentaje: number) => {
    opciones?.onProgreso?.({ etapa, porcentaje });
  };

  if (tipo === "imagen") {
    return extraerDatosDesdeFlyerOffline(archivo, opciones);
  }

  if (tipo === "word") {
    const textoWord = await leerWordOffline(archivo, reportar);
    const combinado = [textoWord, opciones?.textoExtra?.trim()].filter(Boolean).join("\n");
    return extraerDesdeTextoLocal(combinado, { fuente: "documento_local" });
  }

  if (tipo === "pdf") {
    const { texto, usadoOcr, confianza } = await leerPdfOffline(archivo, opciones?.onProgreso);
    const combinado = [texto, opciones?.textoExtra?.trim()].filter(Boolean).join("\n");
    return extraerDesdeTextoLocal(combinado, {
      fuente: usadoOcr ? "ocr_local" : "documento_local",
      confianzaOcr: confianza,
    });
  }

  throw new Error("Formato no compatible. Sube una imagen (JPG/PNG/WebP), un Word (.docx) o un PDF (.pdf).");
}
