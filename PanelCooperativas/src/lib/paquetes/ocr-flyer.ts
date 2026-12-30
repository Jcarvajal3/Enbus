"use client";

// ─── Motor OCR 100 % gratuito y offline con Tesseract.js ─────────────────────
// Ejecuta el reconocimiento de texto directo en el navegador del usuario usando
// los archivos locales de `/ocr/*` (sin claves de API ni costos externos).

import { OEM, type Worker } from "tesseract.js";
import {
  extraerDesdeTextoLocal,
  type DatosPaqueteExtraidos,
} from "@/lib/paquetes/extraer-flyer";

export interface ProgresoOCR {
  etapa: string;
  porcentaje: number;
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
