// ─── Utilidades de CSV (Excel en español) ───────────────────────────────────

/** Decimal con coma (Excel en español con separador ";"), sin separador de miles: 1250.5 -> "1250,50". */
export const decimalCsv = (n: number, decimales = 2) => Number(n ?? 0).toFixed(decimales).replace(".", ",");

/**
 * Texto entre comillas, escapando comillas internas. Un texto que empieza por
 * = + - @ se antepone con ' para que Excel no lo ejecute como fórmula.
 */
export const textoCsv = (s: string) => {
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${seguro.replace(/"/g, "\"\"")}"`;
};

/** Descarga un archivo desde el navegador y libera el blob. */
export function descargarBlob(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", nombre);
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Descarga un CSV con BOM UTF-8 para que Excel detecte tildes y ñ. */
export function descargarCsv(contenido: string, nombre: string) {
  descargarBlob(new Blob(["﻿" + contenido], { type: "text/csv;charset=utf-8;" }), nombre);
}
