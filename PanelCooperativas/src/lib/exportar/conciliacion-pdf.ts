// ─── PDF de conciliación (jsPDF, cargado bajo demanda) ──────────────────────

import {
  ENCABEZADOS_CONCILIACION,
  fechaDMA,
  marcaGeneracion,
  nombreArchivoConciliacion,
  TITULO_CONCILIACION,
  totalesConciliacion,
  type FilaConciliacion,
  type TipoConciliacion,
} from "./conciliacion-pagos";

/**
 * Las fuentes estándar de jsPDF (WinAnsi) no traen "→" ni los espacios finos que
 * Intl mete en "p. m."; se reemplazan para que no salgan como símbolos raros.
 */
const pdf = (s: string) =>
  s
    .replace(/\s*→\s*/g, " - ")
    .replace(/[   ]/g, " ")
    .replace(/[^\x20-\x7E¡-ÿ\n—·]/g, "");

const num = (n: number | null, d = 2) =>
  n == null ? "" : n.toLocaleString("es-VE", { minimumFractionDigits: d, maximumFractionDigits: d });

export async function descargarPdfConciliacion(filas: FilaConciliacion[], tipo: TipoConciliacion, fecha: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const MARINO: [number, number, number] = [30, 41, 73];
  const GRIS: [number, number, number] = [100, 108, 120];

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...MARINO);
  doc.text(`Conciliación de pagos — ${TITULO_CONCILIACION[tipo]}`, 14, 16);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...GRIS);
  doc.text(pdf(
      `Pagos del ${fechaDMA(fecha)} · ${filas.length} ${filas.length === 1 ? "pago" : "pagos"} · generado el ${marcaGeneracion()}`
    ), 14, 22);

  const t = totalesConciliacion(filas);
  autoTable(doc, {
    startY: 27,
    head: [[...ENCABEZADOS_CONCILIACION]],
    body: filas.map((f) => [
      pdf(f.nombre),
      num(f.usd),
      num(f.bs),
      f.tasa != null ? (f.tasaFecha ? `${num(f.tasa, 4)}\n(${f.tasaFecha})` : num(f.tasa, 4)) : "",
      pdf(f.referencia),
      pdf(f.metodo),
      f.fecha,
      pdf(f.ruta),
    ]),
    foot: [["Totales", num(t.usd), num(t.bs), "", "", "", "", ""]],
    showFoot: "lastPage",
    styles: { fontSize: 8.5, cellPadding: 2, textColor: [40, 44, 52], lineColor: [220, 223, 228], lineWidth: 0.1 },
    headStyles: { fillColor: MARINO, textColor: [255, 255, 255], fontStyle: "bold" },
    footStyles: { fillColor: [235, 238, 243], textColor: MARINO, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [247, 248, 250] },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    didParseCell: (d) => {
      if (d.section !== "body" && [1, 2, 3].includes(d.column.index)) d.cell.styles.halign = "right";
    },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(...GRIS);
      doc.text(`Página ${n}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, {
        align: "right",
      });
    },
  });

  doc.save(nombreArchivoConciliacion(tipo, "pdf", fecha));
}
