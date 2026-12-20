"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { avisarError, avisarExito } from "@/lib/avisos";
import {
  aprobarPagoOrden,
  listarPagosOrdenesPorVerificar,
  rechazarPagoOrden,
  type PagoOrdenPorVerificar,
} from "@/app/cooperativas/(panel)/pagos/actions";

const ETIQUETA_TIPO: Record<string, string> = {
  traslado: "Traslado",
  alquiler: "Alquiler",
  paquete: "Paquete",
  posada: "Posada",
};

export function PagosOrdenesPanel() {
  const [pagos, setPagos] = useState<PagoOrdenPorVerificar[]>([]);
  const [motivos, setMotivos] = useState<Record<string, string>>({});
  const [pendiente, startTransition] = useTransition();

  const cargar = useCallback(async () => {
    const res = await listarPagosOrdenesPorVerificar();
    if (res.success) setPagos(res.data);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (pagos.length === 0) return null;

  const aprobar = (pago: PagoOrdenPorVerificar) => {
    startTransition(async () => {
      const res = await aprobarPagoOrden(pago.pago_id);
      if (!res.success) return avisarError(res.error);
      avisarExito(`Pago de ${pago.codigo_orden} aprobado.`);
      setPagos((prev) => prev.filter((x) => x.pago_id !== pago.pago_id));
    });
  };

  const rechazar = (pago: PagoOrdenPorVerificar) => {
    const motivo = (motivos[pago.pago_id] ?? "").trim();
    startTransition(async () => {
      const res = await rechazarPagoOrden(pago.pago_id, motivo);
      if (!res.success) return avisarError(res.error);
      avisarExito(`Pago de ${pago.codigo_orden} rechazado.`);
      setPagos((prev) => prev.filter((x) => x.pago_id !== pago.pago_id));
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Otros servicios por verificar ({pagos.length})</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {pagos.map((p) => (
          <div key={p.pago_id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{p.codigo_orden}</span>
                <Badge variant="outline">{ETIQUETA_TIPO[p.tipo_recurso] ?? p.tipo_recurso}</Badge>
                {p.es_abono && <Badge variant="secondary">Abono</Badge>}
              </div>
              <p className="text-sm text-muted-foreground">
                {p.cliente_nombre ?? "Cliente"} · USD {Number(p.monto_usd).toFixed(2)}
                {p.monto_bs != null ? ` · Bs ${Number(p.monto_bs).toFixed(2)}` : ""}
                {p.numero_referencia ? ` · Ref. ${p.numero_referencia}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                Orden total: USD {Number(p.orden_total_usd).toFixed(2)} · Pagado: USD {Number(p.orden_pagado_usd).toFixed(2)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={motivos[p.pago_id] ?? ""}
                onChange={(e) => setMotivos((prev) => ({ ...prev, [p.pago_id]: e.target.value }))}
                placeholder="Motivo si rechazas"
                className="h-9 w-44"
              />
              <Button type="button" size="sm" variant="outline" onClick={() => rechazar(p)} disabled={pendiente}>
                Rechazar
              </Button>
              <Button type="button" size="sm" onClick={() => aprobar(p)} disabled={pendiente}>
                Aprobar
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
