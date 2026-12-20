"use client";

// ─── Exportar la conciliación de un día (taquillas) ─────────────────────────
// Pagos YA verificados de un día, en CSV o PDF, para cuadrar la caja con el banco.

import { useState } from "react";
import { DownloadSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FechaField } from "@/components/campos/fecha-field";
import { avisarError, avisarInfo } from "@/lib/avisos";
import { humanizeError } from "@/lib/errores";
import { hoyVE } from "@/lib/fechas";
import { descargarCsv } from "@/lib/exportar/csv";
import {
  csvConciliacion,
  fechaDMA,
  filasConciliacion,
  nombreArchivoConciliacion,
  type TipoConciliacion,
} from "@/lib/exportar/conciliacion-pagos";
import { listarPagosConciliacion } from "@/app/cooperativas/(panel)/pagos/actions";

const TEXTOS: Record<TipoConciliacion, { titulo: string; plural: string }> = {
  boleto: { titulo: "Exportar pagos de boletos", plural: "boletos" },
  encomienda: { titulo: "Exportar pagos de encomiendas", plural: "encomiendas" },
  paquete: { titulo: "Exportar pagos de paquetes", plural: "paquetes" },
};

export function ExportarConciliacion({ tipo }: { tipo: TipoConciliacion }) {
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(() => hoyVE());
  const [generando, setGenerando] = useState<"csv" | "pdf" | null>(null);
  const [errorFecha, setErrorFecha] = useState<string | undefined>();
  const textos = TEXTOS[tipo];

  async function exportar(formato: "csv" | "pdf") {
    if (!fecha) {
      setErrorFecha("Elige el día de los pagos.");
      return;
    }
    setErrorFecha(undefined);
    setGenerando(formato);
    try {
      const res = await listarPagosConciliacion(fecha, tipo);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      const filas = filasConciliacion(res.data, tipo);
      if (filas.length === 0) {
        avisarInfo(`No hay pagos verificados de ${textos.plural} el ${fechaDMA(fecha)}.`);
        return;
      }
      if (formato === "csv") {
        descargarCsv(csvConciliacion(filas), nombreArchivoConciliacion(tipo, "csv", fecha));
      } else {
        const { descargarPdfConciliacion } = await import("@/lib/exportar/conciliacion-pdf");
        await descargarPdfConciliacion(filas, tipo, fecha);
      }
      setAbierto(false);
    } catch (error) {
      console.error("Error al exportar la conciliación:", error);
      avisarError(humanizeError(error, `generar el archivo ${formato.toUpperCase()}`));
    } finally {
      setGenerando(null);
    }
  }

  return (
    <>
      <Button type="button" variant="outline" size="lg" onClick={() => setAbierto(true)}>
        <DownloadSimple aria-hidden />
        Exportar
      </Button>
      <Dialog open={abierto} onOpenChange={(o) => !generando && setAbierto(o)}>
        <DialogContent tamano="confirmar">
          <DialogHeader>
            <DialogTitle>{textos.titulo}</DialogTitle>
            <DialogDescription>Pagos ya verificados del día elegido.</DialogDescription>
          </DialogHeader>
          <FechaField
            id={`exportar-fecha-${tipo}`}
            label="Día"
            value={fecha}
            onChange={(f) => {
              setFecha(f);
              setErrorFecha(undefined);
            }}
            max={hoyVE()}
            error={errorFecha}
            disabled={generando !== null}
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={generando !== null}
              onClick={() => void exportar("csv")}
            >
              {generando === "csv" ? <Spinner size="sm" aria-hidden /> : <DownloadSimple aria-hidden />}
              Descargar CSV
            </Button>
            <Button type="button" size="lg" disabled={generando !== null} onClick={() => void exportar("pdf")}>
              {generando === "pdf" ? <Spinner size="sm" aria-hidden /> : <DownloadSimple aria-hidden />}
              Descargar PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
