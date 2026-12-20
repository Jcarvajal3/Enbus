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
import type { Chofer } from "@/lib/types/modulos";
import { eliminarChofer, guardarChofer } from "./actions";

export function ChoferesClient({ choferes }: { choferes: Chofer[] }) {
  const router = useRouter();
  const [editando, setEditando] = useState<Chofer | null>(null);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [activo, setActivo] = useState(true);
  const [pendiente, startTransition] = useTransition();

  const abrirNuevo = () => {
    setEditando(null);
    setActivo(true);
    setMostrarForm(true);
  };

  const abrirEditar = (c: Chofer) => {
    setEditando(c);
    setActivo(c.activo);
    setMostrarForm(true);
  };

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    if (activo) formData.set("activo", "on");
    else formData.delete("activo");

    startTransition(async () => {
      const res = await guardarChofer(formData, editando?.id);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito(editando ? "Chofer actualizado." : "Chofer registrado.");
      setMostrarForm(false);
      setEditando(null);
      router.refresh();
    });
  };

  const onEliminar = (c: Chofer) => {
    startTransition(async () => {
      const res = await eliminarChofer(c.id);
      if (!res.success) {
        avisarError(res.error);
        return;
      }
      avisarExito("Chofer eliminado.");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Choferes"
        description="Directorio único de conductores para buses, traslados y alquiler de unidades."
      >
        <Button type="button" onClick={abrirNuevo}>
          Nuevo chofer
        </Button>
      </PageHeader>

      {mostrarForm && (
        <Card>
          <CardContent className="p-5">
            <form key={editando?.id ?? "nuevo"} onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ch-nombre">Nombre completo</Label>
                <Input
                  id="ch-nombre"
                  name="nombre_completo"
                  required
                  defaultValue={editando?.nombre_completo ?? ""}
                  placeholder="Ej. Carlos Méndez"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ch-cedula">Cédula (opcional)</Label>
                <Input
                  id="ch-cedula"
                  name="cedula"
                  defaultValue={editando?.cedula ?? ""}
                  placeholder="Ej. V-12345678"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ch-tel">Teléfono (opcional)</Label>
                <Input
                  id="ch-tel"
                  name="telefono"
                  defaultValue={editando?.telefono ?? ""}
                  placeholder="Ej. 0414-1234567"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ch-lic">Grado licencia</Label>
                  <Input
                    id="ch-lic"
                    name="licencia_grado"
                    defaultValue={editando?.licencia_grado ?? ""}
                    placeholder="Ej. 5ta"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ch-vence">Vence</Label>
                  <Input
                    id="ch-vence"
                    name="licencia_vence"
                    type="date"
                    defaultValue={editando?.licencia_vence ?? ""}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1.5 md:col-span-2">
                <Label htmlFor="ch-notas">Notas (opcional)</Label>
                <Input
                  id="ch-notas"
                  name="notas"
                  defaultValue={editando?.notas ?? ""}
                  placeholder="Idiomas, rutas habituales, observaciones..."
                />
              </div>
              <div className="flex items-center justify-between gap-4 md:col-span-2">
                <div className="flex items-center gap-2 text-sm">
                  <Switch id="ch-activo" checked={activo} onCheckedChange={setActivo} />
                  <Label htmlFor="ch-activo">Chofer activo</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setMostrarForm(false)} disabled={pendiente}>
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={pendiente}>
                    {pendiente ? "Guardando..." : editando ? "Guardar cambios" : "Registrar chofer"}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {choferes.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            Aún no hay choferes registrados en tu empresa.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {choferes.map((c) => (
            <Card key={c.id}>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{c.nombre_completo}</p>
                    <p className="text-sm text-muted-foreground">
                      {[c.cedula, c.telefono].filter(Boolean).join(" · ") || "Sin contacto registrado"}
                    </p>
                    {c.licencia_grado && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Licencia {c.licencia_grado}
                        {c.licencia_vence ? ` · vence ${c.licencia_vence}` : ""}
                      </p>
                    )}
                  </div>
                  <Badge variant={c.activo ? "default" : "secondary"}>{c.activo ? "Activo" : "Inactivo"}</Badge>
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => abrirEditar(c)} disabled={pendiente}>
                    Editar
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => onEliminar(c)} disabled={pendiente}>
                    Eliminar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
