"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { avisarError, avisarExito } from "@/lib/avisos";
import type { Posada } from "@/lib/types/modulos";
import { agregarHabitacionPosada, guardarPosada } from "./actions";

export type PosadaConHabitaciones = Posada & {
  habitaciones: { id: string; nombre: string; capacidad: number; cantidad_total: number; precio_noche_usd: number; activo: boolean }[];
};

export function PosadasClient({ posadas }: { posadas: PosadaConHabitaciones[] }) {
  const router = useRouter();
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editando, setEditando] = useState<PosadaConHabitaciones | null>(null);
  const [publicada, setPublicada] = useState(false);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const onGuardarPosada = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (publicada) fd.set("publicada", "on");
    else fd.delete("publicada");
    startTransition(async () => {
      const res = await guardarPosada(fd, editando?.id);
      if (!res.success) return avisarError(res.error ?? "No se pudo guardar la posada.");
      avisarExito(editando ? "Posada actualizada." : "Posada registrada.");
      setMostrarForm(false);
      setEditando(null);
      router.refresh();
    });
  };

  const onAgregarHab = (e: React.FormEvent<HTMLFormElement>, posadaId: string) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    fd.set("posada_id", posadaId);
    startTransition(async () => {
      const res = await agregarHabitacionPosada(fd);
      if (!res.success) return avisarError(res.error ?? "No se pudo agregar la habitación.");
      avisarExito("Habitación agregada.");
      form.reset();
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Posadas" description="Alojamientos verificados, habitaciones y reservas por noche.">
        <Button
          type="button"
          onClick={() => {
            setEditando(null);
            setPublicada(false);
            setMostrarForm(true);
          }}
        >
          Nueva posada
        </Button>
      </PageHeader>

      {mostrarForm && (
        <Card>
          <CardContent className="p-5">
            <form key={editando?.id ?? "nueva"} onSubmit={onGuardarPosada} className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Nombre de la posada</Label>
                <Input name="nombre" required defaultValue={editando?.nombre ?? ""} placeholder="Ej. Posada Los Frailes" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label>Estado</Label>
                  <Input name="estado_geo" required defaultValue={editando?.estado_geo ?? ""} placeholder="Ej. Mérida" />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Ciudad</Label>
                  <Input name="ciudad" required defaultValue={editando?.ciudad ?? ""} placeholder="Ej. Mucuchíes" />
                </div>
              </div>
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label>Dirección</Label>
                <Input name="direccion" required defaultValue={editando?.direccion ?? ""} />
              </div>
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label>Servicios (separados por comas)</Label>
                <Input name="servicios" placeholder="Desayuno, WiFi, Piscina, Estacionamiento" />
              </div>
              <div className="flex items-center justify-between gap-4 md:col-span-2">
                <div className="flex items-center gap-2 text-sm">
                  <Switch id="pos-publicada" checked={publicada} onCheckedChange={setPublicada} />
                  <Label htmlFor="pos-publicada">Publicada en web/app</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setMostrarForm(false)} disabled={pendiente}>Cancelar</Button>
                  <Button type="submit" disabled={pendiente}>{pendiente ? "Guardando..." : "Guardar posada"}</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {posadas.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aún no has registrado posadas o alojamientos.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {posadas.map((p) => {
            const abierta = abiertaId === p.id;
            return (
              <Card key={p.id}>
                <CardContent className="flex flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{p.nombre}</p>
                      <p className="text-sm text-muted-foreground">{p.ciudad}, {p.estado_geo}</p>
                      <p className="text-xs text-muted-foreground">{p.direccion}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={p.publicada ? "default" : "secondary"}>
                        {p.publicada ? "Publicada" : "Borrador"}
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditando(p);
                          setPublicada(p.publicada);
                          setMostrarForm(true);
                        }}
                      >
                        Editar
                      </Button>
                      <Button type="button" size="sm" onClick={() => setAbiertaId(abierta ? null : p.id)}>
                        {abierta ? "Ocultar" : `Habitaciones (${p.habitaciones.length})`}
                      </Button>
                    </div>
                  </div>
                  {abierta && (
                    <div className="grid gap-3 border-t pt-3 md:grid-cols-2">
                      <div className="flex flex-col gap-2">
                        {p.habitaciones.length === 0 ? (
                          <p className="text-xs text-muted-foreground">Sin habitaciones todavía.</p>
                        ) : (
                          p.habitaciones.map((h) => (
                            <div key={h.id} className="rounded-sm border p-2 text-xs">
                              <span className="font-medium">{h.nombre}</span> · {h.capacidad} pax · {h.cantidad_total} disp. · USD {Number(h.precio_noche_usd).toFixed(2)}/noche
                            </div>
                          ))
                        )}
                      </div>
                      <form onSubmit={(e) => onAgregarHab(e, p.id)} className="grid gap-2">
                        <Input name="nombre" required placeholder="Ej. Habitación matrimonial" />
                        <div className="grid grid-cols-3 gap-2">
                          <Input name="capacidad" type="number" min="1" defaultValue="2" placeholder="Pax" />
                          <Input name="cantidad_total" type="number" min="1" defaultValue="1" placeholder="Cant." />
                          <Input name="precio_noche_usd" type="number" step="0.01" min="0.01" required placeholder="USD" />
                        </div>
                        <Button type="submit" size="sm" variant="outline" disabled={pendiente}>Agregar habitación</Button>
                      </form>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
