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
import type { Chofer, EstadoTraslado, TrasladoReserva, TrasladoTarifa } from "@/lib/types/modulos";
import { asignarTraslado, cambiarEstadoTraslado, guardarTarifaTraslado } from "./actions";

type UnidadSimple = { id: string; numero_unidad: string; tipo_vehiculo?: string | null };

export function TrasladosClient({
  tarifas,
  reservas,
  unidades,
  choferes,
  esAdmin,
}: {
  tarifas: TrasladoTarifa[];
  reservas: TrasladoReserva[];
  unidades: UnidadSimple[];
  choferes: Pick<Chofer, "id" | "nombre_completo">[];
  esAdmin: boolean;
}) {
  const router = useRouter();
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editando, setEditando] = useState<TrasladoTarifa | null>(null);
  const [activo, setActivo] = useState(true);
  const [busSel, setBusSel] = useState<Record<string, string>>({});
  const [choferSel, setChoferSel] = useState<Record<string, string>>({});
  const [pendiente, startTransition] = useTransition();

  const onGuardarTarifa = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (activo) formData.set("activo", "on");
    else formData.delete("activo");

    startTransition(async () => {
      const res = await guardarTarifaTraslado(formData, editando?.id);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito(editando ? "Tarifa actualizada." : "Tarifa creada.");
      setMostrarForm(false);
      setEditando(null);
      router.refresh();
    });
  };

  const onAsignar = (r: TrasladoReserva) => {
    const busId = busSel[r.id] ?? r.bus_id ?? "";
    const choferId = choferSel[r.id] ?? r.chofer_id ?? "";
    startTransition(async () => {
      const res = await asignarTraslado(r.id, busId, choferId || null);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito(`Unidad asignada al traslado ${r.codigo}.`);
      router.refresh();
    });
  };

  const onEstado = (r: TrasladoReserva, estado: EstadoTraslado) => {
    startTransition(async () => {
      const res = await cambiarEstadoTraslado(r.id, estado);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito(`Estado actualizado a ${estado}.`);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Traslados"
        description="Tarifas y reservas de traslados ejecutivos y aeropuerto (sedán, van, minibús o bus)."
      >
        {esAdmin && (
          <Button
            type="button"
            onClick={() => {
              setEditando(null);
              setActivo(true);
              setMostrarForm(true);
            }}
          >
            Nueva tarifa
          </Button>
        )}
      </PageHeader>

      {mostrarForm && esAdmin && (
        <Card>
          <CardContent className="p-5">
            <form key={editando?.id ?? "nueva"} onSubmit={onGuardarTarifa} className="grid gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-nombre">Nombre del servicio</Label>
                <Input id="tr-nombre" name="nombre" required defaultValue={editando?.nombre ?? ""} placeholder="Ej. Maiquetía ↔ Caracas (Van)" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-tipo">Tipo</Label>
                <select id="tr-tipo" name="tipo" defaultValue={editando?.tipo ?? "aeropuerto"} className="h-10 rounded-md border bg-background px-3 text-sm">
                  <option value="aeropuerto">Aeropuerto</option>
                  <option value="interurbano">Ejecutivo interurbano</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-vehiculo">Vehículo</Label>
                <select id="tr-vehiculo" name="tipo_vehiculo" defaultValue={editando?.tipo_vehiculo ?? "van"} className="h-10 rounded-md border bg-background px-3 text-sm">
                  <option value="sedan">Sedán</option>
                  <option value="van">Van</option>
                  <option value="minibus">Minibús</option>
                  <option value="bus">Bus</option>
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-origen">Zona de origen</Label>
                <Input id="tr-origen" name="origen_zona" required defaultValue={editando?.origen_zona ?? ""} placeholder="Ej. Maiquetía" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-destino">Zona de destino</Label>
                <Input id="tr-destino" name="destino_zona" required defaultValue={editando?.destino_zona ?? ""} placeholder="Ej. Caracas" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-precio">Precio base (USD)</Label>
                <Input id="tr-precio" name="precio_base_usd" type="number" step="0.01" min="0.01" required defaultValue={editando?.precio_base_usd ?? ""} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-pax">Máx. pasajeros</Label>
                <Input id="tr-pax" name="max_pasajeros" type="number" min="1" max="80" defaultValue={editando?.max_pasajeros ?? 4} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-mal">Máx. maletas incluidas</Label>
                <Input id="tr-mal" name="max_maletas" type="number" min="0" defaultValue={editando?.max_maletas ?? 2} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-dur">Duración est. (min)</Label>
                <Input id="tr-dur" name="duracion_estimada_min" type="number" min="10" defaultValue={editando?.duracion_estimada_min ?? 60} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-noc">Recargo nocturno (USD)</Label>
                <Input id="tr-noc" name="recargo_nocturno_usd" type="number" step="0.01" min="0" defaultValue={editando?.recargo_nocturno_usd ?? 0} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="tr-mal-ex">Recargo maleta extra (USD)</Label>
                <Input id="tr-mal-ex" name="recargo_maleta_usd" type="number" step="0.01" min="0" defaultValue={editando?.recargo_maleta_usd ?? 0} />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="flex items-center gap-2 text-sm">
                  <Switch id="tr-activo" checked={activo} onCheckedChange={setActivo} />
                  <Label htmlFor="tr-activo">Activa</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setMostrarForm(false)} disabled={pendiente}>Cancelar</Button>
                  <Button type="submit" disabled={pendiente}>{pendiente ? "Guardando..." : "Guardar"}</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Tarifas ({tarifas.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {tarifas.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no has creado tarifas de traslado.</p>
            ) : (
              tarifas.map((t) => (
                <div key={t.id} className="flex items-start justify-between gap-3 rounded-lg border p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{t.nombre}</p>
                    <p className="text-sm text-muted-foreground">
                      {t.origen_zona} ↔ {t.destino_zona} · {t.tipo_vehiculo} · hasta {t.max_pasajeros} pax
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="font-semibold">USD {Number(t.precio_base_usd).toFixed(2)}</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={t.activo ? "default" : "secondary"}>{t.tipo}</Badge>
                      {esAdmin && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditando(t);
                            setActivo(t.activo);
                            setMostrarForm(true);
                          }}
                        >
                          Editar
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Reservas ({reservas.length})</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {reservas.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay reservas de traslado por ahora.</p>
            ) : (
              reservas.map((r) => (
                <div key={r.id} className="flex flex-col gap-2 rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{r.codigo} · {r.tipo}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {r.origen_direccion} → {r.destino_direccion}
                      </p>
                      {r.numero_vuelo && <p className="text-xs text-muted-foreground">Vuelo: {r.numero_vuelo}</p>}
                    </div>
                    <Badge variant="outline">{r.estado}</Badge>
                  </div>
                  {r.estado !== "COMPLETADO" && r.estado !== "CANCELADO" && (
                    <div className="grid gap-2 pt-1 sm:grid-cols-3">
                      <select
                        value={busSel[r.id] ?? r.bus_id ?? ""}
                        onChange={(e) => setBusSel((p) => ({ ...p, [r.id]: e.target.value }))}
                        className="h-9 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Unidad...</option>
                        {unidades.map((u) => (
                          <option key={u.id} value={u.id}>{u.numero_unidad}</option>
                        ))}
                      </select>
                      <select
                        value={choferSel[r.id] ?? r.chofer_id ?? ""}
                        onChange={(e) => setChoferSel((p) => ({ ...p, [r.id]: e.target.value }))}
                        className="h-9 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Chofer...</option>
                        {choferes.map((c) => (
                          <option key={c.id} value={c.id}>{c.nombre_completo}</option>
                        ))}
                      </select>
                      <div className="flex gap-1.5">
                        <Button type="button" size="sm" onClick={() => onAsignar(r)} disabled={pendiente}>
                          Asignar
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => onEstado(r, "COMPLETADO")} disabled={pendiente}>
                          Cerrar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
