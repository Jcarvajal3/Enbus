"use client";

import { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import {
  DESCRIPCION_MODULO,
  ETIQUETA_MODULO,
  MODULOS_SERVICIO,
  type ModuloServicio,
} from "@/lib/navigation";
import { toggleModuloCooperativa } from "@/app/admin/(panel)/cooperativas/actions";
import { avisarError, avisarExito } from "@/lib/avisos";

export function ModulosCooperativaCard({
  cooperativaId,
  modulosIniciales,
  migracionPendiente = false,
}: {
  cooperativaId: string;
  modulosIniciales: ModuloServicio[];
  migracionPendiente?: boolean;
}) {
  const [activos, setActivos] = useState<Set<ModuloServicio>>(() => new Set(modulosIniciales));
  const [pendienteModulo, setPendienteModulo] = useState<ModuloServicio | null>(null);
  const [, startTransition] = useTransition();

  const onToggle = (modulo: ModuloServicio, siguiente: boolean) => {
    setPendienteModulo(modulo);
    startTransition(async () => {
      const res = await toggleModuloCooperativa(cooperativaId, modulo, siguiente);
      setPendienteModulo(null);
      if (!res.success) {
        avisarError(res.error ?? "No se pudo actualizar el módulo.");
        return;
      }
      setActivos((prev) => {
        const next = new Set(prev);
        if (siguiente) next.add(modulo);
        else next.delete(modulo);
        return next;
      });
      avisarExito(`${ETIQUETA_MODULO[modulo]} ${siguiente ? "activado" : "desactivado"}.`);
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Módulos habilitados</CardTitle>
        <CardDescription>
          Define qué líneas de negocio ve y opera esta empresa dentro del mismo panel de aliado.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2">
        {migracionPendiente ? (
          <p className="text-sm text-muted-foreground md:col-span-2">
            Aplica la migración <code>20261219000001_cooperativa_modulos.sql</code> para activar o desactivar módulos.
          </p>
        ) : (
          MODULOS_SERVICIO.map((modulo) => {
            const encendido = activos.has(modulo);
            const cargando = pendienteModulo === modulo;
            return (
              <div
                key={modulo}
                className="flex items-start justify-between gap-4 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <p className="font-medium">{ETIQUETA_MODULO[modulo]}</p>
                  <p className="text-xs text-muted-foreground">{DESCRIPCION_MODULO[modulo]}</p>
                </div>
                <Switch
                  checked={encendido}
                  disabled={cargando}
                  aria-label={`${encendido ? "Desactivar" : "Activar"} ${ETIQUETA_MODULO[modulo]}`}
                  onCheckedChange={(valor) => onToggle(modulo, valor)}
                />
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
