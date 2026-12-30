import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const nm = path.join(root, "node_modules");
const outDir = path.join(root, "public", "ocr");
const coreOut = path.join(outDir, "core");
const langOut = path.join(outDir, "lang");

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return false;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  return true;
}

const files = [
  [
    path.join(nm, "tesseract.js", "dist", "worker.min.js"),
    path.join(outDir, "worker.min.js"),
  ],
  [
    path.join(nm, "tesseract.js-core", "tesseract-core-lstm.wasm.js"),
    path.join(coreOut, "tesseract-core-lstm.wasm.js"),
  ],
  [
    path.join(nm, "tesseract.js-core", "tesseract-core-simd-lstm.wasm.js"),
    path.join(coreOut, "tesseract-core-simd-lstm.wasm.js"),
  ],
  [
    path.join(nm, "tesseract.js-core", "tesseract-core-relaxedsimd-lstm.wasm.js"),
    path.join(coreOut, "tesseract-core-relaxedsimd-lstm.wasm.js"),
  ],
  [
    path.join(nm, "@tesseract.js-data", "spa", "4.0.0_best_int", "spa.traineddata.gz"),
    path.join(langOut, "spa.traineddata.gz"),
  ],
  [
    path.join(nm, "pdfjs-dist", "build", "pdf.worker.min.mjs"),
    path.join(outDir, "pdf.worker.min.mjs"),
  ],
];

let copied = 0;
for (const [src, dest] of files) {
  if (copyIfExists(src, dest)) {
    copied += 1;
  } else {
    console.warn(`[copy-ocr-assets] Archivo no encontrado: ${src}`);
  }
}

console.log(`[copy-ocr-assets] ${copied}/${files.length} archivos OCR offline listos en public/ocr`);
