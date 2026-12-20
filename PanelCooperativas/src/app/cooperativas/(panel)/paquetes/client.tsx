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
import type { Paquete, PaqueteSalida } from "@/lib/types/modulos";
import {
  agregarItinerarioPaquete,
  agregarSalidaPaquete,
  agregarVariantePaquete,
  eliminarItinerarioItem,
  guardarPaquete,
} from "./actions";

export type PaqueteConDetalle = Paquete & {
  itinerario: { id: string; dia: number; orden: number; hora_ref: string | null; titulo: string }[];
  variantes: { id: string; nombre: string; precio_usd: number; anticipo_usd: number | null; personas_por_u: number }[];
  salidas: PaqueteSalida[];
};

export function PaquetesClient({ paquetes }: { paquetes: PaqueteConDetalle[] }) {
  const router = useRouter();
  const [mostrarForm, setMostrarForm] = useState(false);
  const [editando, setEditando] = useState<PaqueteConDetalle | null>(null);
  const [publicado, setPublicado] = useState(false);
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const [pendiente, startTransition] = useTransition();

  const onGuardarPaquete = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (publicado) formData.set("publicado", "on");
    else formData.delete("publicado");
    startTransition(async () => {
      const res = await guardarPaquete(formData, editando?.id);
      if (!res.success) return avisarError(res.error);
      avisarExito(editando ? "Paquete actualizado." : "Paquete creado.");
      setMostrarForm(false);
      setEditando(null);
      router.refresh();
    });
  };

  const ejecutar = (fn: () => Promise<{ success?: true; error?: string }>, okMsg: string, form?: HTMLFormElement) => {
    startTransition(async () => {
      const res = await fn();
      if (!res.success) return avisarError(res.error ?? "No se pudo completar la acción.");
      avisarExito(okMsg);
      form?.reset();
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Paquetes"
        description="Catálogo de paquetes turísticos con itinerario por día, variantes, salidas y cupos."
      >
        <Button
          type="button"
          onClick={() => {
            setEditando(null);
            setPublicado(false);
            setMostrarForm(true);
          }}
        >
          Nuevo paquete
        </Button>
      </PageHeader>

      {mostrarForm && (
        <Card>
          <CardContent className="p-5">
            <form key={editando?.id ?? "nuevo"} onSubmit={onGuardarPaquete} className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label>Título del paquete</Label>
                <Input name="titulo" required defaultValue={editando?.titulo ?? ""} placeholder="Ej. Full Day Morrocoy" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Destino</Label>
                <Input name="destino" required defaultValue={editando?.destino ?? ""} placeholder="Ej. Tucacas / Morrocoy" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Resumen corto</Label>
                <Input name="resumen" defaultValue={editando?.resumen ?? ""} placeholder="Bus ejecutivo + lancha + almuerzo" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Punto de encuentro</Label>
                <Input name="punto_encuentro" defaultValue={editando?.punto_encuentro ?? ""} placeholder="Ej. Plaza Venezuela, 5:30 a. m." />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label>Días</Label>
                  <Input name="duracion_dias" type="number" min="1" max="60" defaultValue={editando?.duracion_dias ?? 1} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label>Noches</Label>
                  <Input name="duracion_noches" type="number" min="0" max="60" defaultValue={editando?.duracion_noches ?? 0} />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Incluye (uno por línea o separado por comas)</Label>
                <Input name="incluye" placeholder="Transporte ida y vuelta, Almuerzo, Guía" />
              </div>
              <div className="flex items-center justify-between gap-4 md:col-span-2">
                <div className="flex items-center gap-2 text-sm">
                  <Switch id="pq-publicado" checked={publicado} onCheckedChange={setPublicado} />
                  <Label htmlFor="pq-publicado">Publicado en web/app</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setMostrarForm(false)} disabled={pendiente}>Cancelar</Button>
                  <Button type="submit" disabled={pendiente}>{pendiente ? "Guardando..." : "Guardar paquete"}</Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {paquetes.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aún no hay paquetes turísticos creados en tu cuenta.
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {paquetes.map((p) => {
            const abierto = abiertoId === p.id;
            return (
              <Card key={p.id}>
                <CardContent className="flex flex-col gap-4 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{p.titulo}</p>
                      <p className="text-sm text-muted-foreground">
                        {p.destino} · {p.duracion_dias} {p.duracion_dias === 1 ? "día" : "días"}
                        {p.duracion_noches > 0 ? ` / ${p.duracion_noches} noches` : ""}
                      </p>
                      {p.resumen && <p className="mt-1 text-xs text-muted-foreground">{p.resumen}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={p.publicado ? "default" : "secondary"}>
                        {p.publicado ? "Publicado" : "Borrador"}
                      </Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditando(p);
                          setPublicado(p.publicado);
                          setMostrarForm(true);
                        }}
                      >
                        Editar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setAbiertoId(abierto ? null : p.id)}
                      >
                        {abierto ? "Ocultar detalle" : "Gestionar"}
                      </Button>
                    </div>
                  </div>

                  {abierto && (
                    <div className="grid gap-5 border-t pt-4 lg:grid-cols-3">
                      <div className="flex flex-col gap-2">
                        <p className="text-sm font-semibold">Itinerario ({p.itinerario.length})</p>
                        {p.itinerario.map((it) => (
                          <div key={it.id} className="flex items-center justify-between gap-2 rounded-sm border p-2 text-xs">
                            <span>Día {it.dia}{it.hora_ref ? ` · ${it.hora_ref}` : ""} — {it.titulo}</span>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => ejecutar(() => eliminarItinerarioItem(it.id), "Paso eliminado.")}
                            >
                              Quitar
                            </Button>
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = e.currentTarget;
                            const fd = new FormData(f);
                            fd.set("paquete_id", p.id);
                            ejecutar(() => agregarItinerarioPaquete(fd), "Paso agregado.", f);
                          }}
                          className="flex flex-col gap-2 pt-1"
                        >
                          <div className="grid grid-cols-2 gap-2">
                            <Input name="dia" type="number" min="1" defaultValue="1" placeholder="Día" />
                            <Input name="hora_ref" placeholder="Hora (ej. 8:00 a. m.)" />
                          </div>
                          <Input name="titulo" required placeholder="Actividad" />
                          <Button type="submit" size="sm" variant="outline" disabled={pendiente}>Agregar paso</Button>
                        </form>
                      </div>

                      <div className="flex flex-col gap-2">
                        <p className="text-sm font-semibold">Planes / precios ({p.variantes.length})</p>
                        {p.variantes.map((v) => (
                          <div key={v.id} className="rounded-sm border p-2 text-xs">
                            <span className="font-medium">{v.nombre}</span> · USD {Number(v.precio_usd).toFixed(2)}
                            {v.anticipo_usd ? ` (anticipo ${Number(v.anticipo_usd).toFixed(2)})` : ""} · {v.personas_por_u} pax
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = e.currentTarget;
                            const fd = new FormData(f);
                            fd.set("paquete_id", p.id);
                            ejecutar(() => agregarVariantePaquete(fd), "Plan agregado.", f);
                          }}
                          className="flex flex-col gap-2 pt-1"
                        >
                          <Input name="nombre" required placeholder="Ej. Habitación doble" />
                          <div className="grid grid-cols-2 gap-2">
                            <Input name="precio_usd" type="number" step="0.01" min="0.01" required placeholder="USD" />
                            <Input name="anticipo_usd" type="number" step="0.01" min="0" placeholder="Anticipo (opc.)" />
                          </div>
                          <Input name="personas_por_u" type="number" min="1" defaultValue="1" placeholder="Personas por plan" />
                          <Button type="submit" size="sm" variant="outline" disabled={pendiente}>Agregar plan</Button>
                        </form>
                      </div>

                      <div className="flex flex-col gap-2">
                        <p className="text-sm font-semibold">Salidas y cupos ({p.salidas.length})</p>
                        {p.salidas.map((s) => (
                          <div key={s.id} className="rounded-sm border p-2 text-xs">
                            {new Date(s.fecha_inicio).toLocaleDateString("es-VE")} · {s.cupos_reservados}/{s.cupos_totales} cupos · {s.estado}
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const f = e.currentTarget;
                            const fd = new FormData(f);
                            fd.set("paquete_id", p.id);
                            ejecutar(() => agregarSalidaPaquete(fd), "Salida programada.", f);
                          }}
                          className="flex flex-col gap-2 pt-1"
                        >
                          <Input name="fecha_inicio" type="datetime-local" required />
                          <Input name="fecha_fin" type="datetime-local" required />
                          <Input name="cupos_totales" type="number" min="1" defaultValue="24" placeholder="Cupos totales" />
                          <Button type="submit" size="sm" variant="outline" disabled={pendiente}>Agregar salida</Button>
                        </form>
                      </div>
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
