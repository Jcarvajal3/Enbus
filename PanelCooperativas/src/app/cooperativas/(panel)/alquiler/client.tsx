"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { avisarError, avisarExito } from "@/lib/avisos";
import type { AlquilerReserva, AlquilerSolicitud } from "@/lib/types/modulos";
import { enviarCotizacionAlquiler } from "./actions";

export function AlquilerClient({
  solicitudes,
  reservas,
  unidades,
}: {
  solicitudes: AlquilerSolicitud[];
  reservas: AlquilerReserva[];
  unidades: { id: string; numero_unidad: string }[];
}) {
  const router = useRouter();
  const [cotizandoId, setCotizandoId] = useState<string | null>(null);
  const [incluyeChofer, setIncluyeChofer] = useState(true);
  const [incluyePeajes, setIncluyePeajes] = useState(false);
  const [pendiente, startTransition] = useTransition();

  const onCotizar = (e: React.FormEvent<HTMLFormElement>, solicitudId: string) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    formData.set("solicitud_id", solicitudId);
    if (incluyeChofer) formData.set("incluye_chofer", "on");
    else formData.delete("incluye_chofer");
    if (incluyePeajes) formData.set("incluye_peajes", "on");
    else formData.delete("incluye_peajes");

    startTransition(async () => {
      const res = await enviarCotizacionAlquiler(formData);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito("Cotización enviada al cliente.");
      setCotizandoId(null);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Alquiler"
        description="Solicitudes de cotización, contratos y bloqueo automático de unidades para viajes privados."
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Solicitudes ({solicitudes.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {solicitudes.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay solicitudes de alquiler pendientes.</p>
            ) : (
              solicitudes.map((s) => (
                <div key={s.id} className="flex flex-col gap-3 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{s.codigo} · {s.origen} → {s.destino}</p>
                      <p className="text-sm text-muted-foreground">
                        {s.pasajeros} pasajeros{s.tipo_vehiculo_preferido ? ` · ${s.tipo_vehiculo_preferido}` : ""}
                      </p>
                      {s.itinerario_notas && (
                        <p className="mt-1 text-xs text-muted-foreground">{s.itinerario_notas}</p>
                      )}
                    </div>
                    <Badge variant="outline">{s.estado}</Badge>
                  </div>

                  {(s.estado === "ABIERTA" || s.estado === "COTIZADA") && (
                    cotizandoId === s.id ? (
                      <form onSubmit={(e) => onCotizar(e, s.id)} className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1">
                          <Label>Monto total (USD)</Label>
                          <Input name="monto_total_usd" type="number" step="0.01" min="0.01" required />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label>Anticipo mínimo (USD)</Label>
                          <Input name="anticipo_usd" type="number" step="0.01" min="0" defaultValue="0" />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label>Unidad propuesta</Label>
                          <select name="bus_id" className="h-10 rounded-md border bg-background px-3 text-sm">
                            <option value="">Por asignar luego</option>
                            {unidades.map((u) => (
                              <option key={u.id} value={u.id}>{u.numero_unidad}</option>
                            ))}
                          </select>
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label>Válida hasta</Label>
                          <Input name="valida_hasta" type="date" />
                        </div>
                        <div className="flex flex-col gap-1 sm:col-span-2">
                          <Label>Condiciones (opcional)</Label>
                          <Input name="condiciones" placeholder="Ej. Incluye combustible y aire acondicionado..." />
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-2">
                          <div className="flex items-center gap-2">
                            <Switch id={`alq-chofer-${s.id}`} checked={incluyeChofer} onCheckedChange={setIncluyeChofer} />
                            <Label htmlFor={`alq-chofer-${s.id}`}>Incluye chofer</Label>
                          </div>
                          <div className="flex items-center gap-2">
                            <Switch id={`alq-peajes-${s.id}`} checked={incluyePeajes} onCheckedChange={setIncluyePeajes} />
                            <Label htmlFor={`alq-peajes-${s.id}`}>Incluye peajes</Label>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2 sm:col-span-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => setCotizandoId(null)} disabled={pendiente}>
                            Cancelar
                          </Button>
                          <Button type="submit" size="sm" disabled={pendiente}>
                            {pendiente ? "Enviando..." : "Enviar cotización"}
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => {
                            setIncluyeChofer(true);
                            setIncluyePeajes(false);
                            setCotizandoId(s.id);
                          }}
                        >
                          {s.estado === "COTIZADA" ? "Enviar otra cotización" : "Cotizar"}
                        </Button>
                      </div>
                    )
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Reservas confirmadas ({reservas.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {reservas.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay alquileres confirmados todavía.</p>
            ) : (
              reservas.map((r) => (
                <div key={r.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{r.codigo}</p>
                    <p className="text-sm text-muted-foreground">
                      USD {Number(r.monto_total_usd).toFixed(2)} (anticipo USD {Number(r.anticipo_usd).toFixed(2)})
                    </p>
                  </div>
                  <Badge variant="outline">{r.estado}</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
