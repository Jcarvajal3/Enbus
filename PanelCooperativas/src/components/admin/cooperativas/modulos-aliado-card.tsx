"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "@phosphor-icons/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { AvisoError } from "@/components/aviso-error";
import { TonoBadge } from "@/components/status-badge";
import { actualizarModulosAliado } from "@/app/admin/(panel)/cooperativas/actions";
import {
  ETIQUETA_MODULO,
  ETIQUETA_TIPO_ALIADO,
  TIPOS_ALIADO,
  type ModuloAliado,
  type TipoAliado,
} from "@/lib/aliados";
import { avisarExito } from "@/lib/avisos";
import { humanizeError } from "@/lib/errores";

interface ModulosAliadoCardProps {
  cooperativaId: string;
  tipoActual: TipoAliado;
  modulosActuales: ModuloAliado[];
  /** Evita más de un botón default (amarillo) por vista cuando la cabecera ya tiene uno. */
  hayBotonPrincipalEnCabecera?: boolean;
}

const DESCRIPCION_MODULO: Record<ModuloAliado, string> = {
  boletos_bus: "Rutas, unidades, viajes programados y venta de pasajes.",
  encomiendas: "Recepción, despacho, tarifas y entrega de paquetes.",
  paquetes_turisticos: "Paquetes turísticos con salidas, cupos y reservas.",
  hospedaje: "Gestión de habitaciones y reservas de posadas.",
};

const MODULOS_CONFIGURABLES: readonly ModuloAliado[] = [
  "boletos_bus",
  "encomiendas",
  "paquetes_turisticos",
  "hospedaje",
];

function mismosModulos(a: readonly ModuloAliado[], b: readonly ModuloAliado[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((m) => setA.has(m));
}

export function ModulosAliadoCard({
  cooperativaId,
  tipoActual,
  modulosActuales,
  hayBotonPrincipalEnCabecera = false,
}: ModulosAliadoCardProps) {
  const router = useRouter();
  const [tipoAliado, setTipoAliado] = useState<TipoAliado>(tipoActual);
  const [modulos, setModulos] = useState<ModuloAliado[]>(modulosActuales);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [prevActual, setPrevActual] = useState({ tipoActual, modulosActuales });
  if (
    prevActual.tipoActual !== tipoActual ||
    !mismosModulos(prevActual.modulosActuales, modulosActuales)
  ) {
    setPrevActual({ tipoActual, modulosActuales });
    setTipoAliado(tipoActual);
    setModulos(modulosActuales);
    setError(null);
  }

  const hayCambios = tipoAliado !== tipoActual || !mismosModulos(modulos, modulosActuales);

  const alternarModulo = (modulo: ModuloAliado, activo: boolean) => {
    setError(null);
    if (activo) {
      setModulos((prev) => (prev.includes(modulo) ? prev : [...prev, modulo]));
      return;
    }
    if (modulos.length <= 1 && modulos.includes(modulo)) {
      setError("Debes dejar al menos un módulo activo para este aliado.");
      return;
    }
    setModulos((prev) => prev.filter((m) => m !== modulo));
  };

  const handleGuardar = async () => {
    if (guardando) return;
    if (modulos.length === 0) {
      setError("Debes habilitar al menos un módulo para este aliado.");
      return;
    }
    setError(null);
    setGuardando(true);
    try {
      const res = await actualizarModulosAliado({
        cooperativaId,
        tipoAliado,
        modulos,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      avisarExito("Tipo y módulos actualizados.");
      router.refresh();
    } catch (err) {
      setError(humanizeError(err, "actualizar los módulos del aliado"));
    } finally {
      setGuardando(false);
    }
  };

  const itemsTipo = Object.fromEntries(
    TIPOS_ALIADO.map((t) => [t, t === "POSADA" && tipoActual !== "POSADA" ? `${ETIQUETA_TIPO_ALIADO[t]} (Próximamente)` : ETIQUETA_TIPO_ALIADO[t]])
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-5 text-muted-foreground" aria-hidden />
          <CardTitle>Tipo y módulos activos</CardTitle>
        </div>
        <CardDescription>
          Define la vertical principal y las secciones habilitadas en el panel de este aliado.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <FieldGroup className="gap-5">
          <Field className="max-w-sm">
            <FieldLabel htmlFor="tipo-aliado-select">Tipo de aliado</FieldLabel>
            <Select
              value={tipoAliado}
              onValueChange={(v) => {
                if (v === "COOPERATIVA" || v === "AGENCIA_VIAJES" || v === "POSADA") {
                  setTipoAliado(v);
                  setError(null);
                }
              }}
              items={itemsTipo}
              disabled={guardando}
            >
              <SelectTrigger id="tipo-aliado-select" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TIPOS_ALIADO.map((t) => {
                  const esPosadaNoActiva = t === "POSADA" && tipoActual !== "POSADA";
                  return (
                    <SelectItem key={t} value={t} disabled={esPosadaNoActiva}>
                      {esPosadaNoActiva
                        ? `${ETIQUETA_TIPO_ALIADO[t]} (Próximamente)`
                        : ETIQUETA_TIPO_ALIADO[t]}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldTitle>Módulos habilitados</FieldTitle>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {MODULOS_CONFIGURABLES.map((modulo) => {
                const esHospedaje = modulo === "hospedaje";
                const activo = modulos.includes(modulo);
                const switchId = `modulo-${modulo}`;
                return (
                  <div
                    key={modulo}
                    className="flex items-start justify-between gap-4 rounded-xl border border-border bg-surface/60 p-4"
                  >
                    <FieldContent>
                      <div className="flex flex-wrap items-center gap-2">
                        <FieldLabel htmlFor={switchId} className="font-medium text-foreground">
                          {ETIQUETA_MODULO[modulo]}
                        </FieldLabel>
                        {esHospedaje && <TonoBadge tono="neutro">Próximamente</TonoBadge>}
                      </div>
                      <FieldDescription>{DESCRIPCION_MODULO[modulo]}</FieldDescription>
                    </FieldContent>
                    <Switch
                      id={switchId}
                      checked={activo}
                      onCheckedChange={(checked) => alternarModulo(modulo, Boolean(checked))}
                      disabled={guardando || esHospedaje}
                      aria-label={ETIQUETA_MODULO[modulo]}
                    />
                  </div>
                );
              })}
            </div>
          </Field>
        </FieldGroup>

        {error && <AvisoError>{error}</AvisoError>}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {hayCambios && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              disabled={guardando}
              onClick={() => {
                setTipoAliado(tipoActual);
                setModulos(modulosActuales);
                setError(null);
              }}
            >
              Deshacer
            </Button>
          )}
          <Button
            type="button"
            variant={hayBotonPrincipalEnCabecera ? "outline" : "default"}
            size="lg"
            disabled={!hayCambios || guardando}
            aria-busy={guardando || undefined}
            onClick={handleGuardar}
          >
            {guardando && <Spinner size="sm" aria-hidden />}
            {guardando ? "Guardando…" : "Guardar cambios"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
