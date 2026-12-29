"use client";

import { useId } from "react";
import Link from "next/link";
import { CalendarBlank, Minus, Plus, SuitcaseRolling } from "@phosphor-icons/react";
import { EmptyState } from "@/components/empty-state";
import { Monto } from "@/components/monto";
import { GrupoOpciones, OpcionTile } from "@/components/opcion-tile";
import {
  RUTA_PAQUETES,
  formatDestinoPaquete,
  formatHoraSalida,
  formatRangoFechasSalida,
} from "@/components/paquetes/helpers";
import { useTasaBCV } from "@/components/tasa-bcv-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBs, formatUsd, usdABs } from "@/lib/dinero";
import {
  LIMITES_PAQUETE,
  precioEfectivoSalida,
  textoDuracionPaquete,
} from "@/lib/types/paquetes";
import { cn } from "@/lib/utils";
import {
  textoCuposDisponibles,
  textoPersonas,
  type PaqueteParaVenta,
  type SalidaVentaPaquete,
} from "./tipos";

export function PasoPaqueteCupos({
  paquetes,
  paqueteId,
  salidaId,
  cantidadPersonas,
  onElegirPaquete,
  onElegirSalida,
  onCambiarPersonas,
  bloqueado,
}: {
  paquetes: PaqueteParaVenta[];
  paqueteId: string;
  salidaId: string;
  cantidadPersonas: number;
  onElegirPaquete: (id: string) => void;
  onElegirSalida: (id: string) => void;
  onCambiarPersonas: (cantidad: number) => void;
  bloqueado: boolean;
}) {
  const uid = useId();
  const tasa = useTasaBCV();

  const paquetesDisponibles = paquetes.filter((p) => p.salidas.length > 0);
  const paqueteSeleccionado =
    paquetesDisponibles.find((p) => p.id === paqueteId) ?? null;
  const salidaSeleccionada: SalidaVentaPaquete | null =
    paqueteSeleccionado?.salidas.find((s) => s.id === salidaId) ?? null;

  if (paquetesDisponibles.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={SuitcaseRolling}
          tono="sky"
          title="No hay salidas disponibles para vender"
          description="Publica un paquete y agrega una fecha de salida con cupos disponibles para registrar una venta."
          action={
            <Link href={RUTA_PAQUETES} className={buttonVariants({ size: "lg" })}>
              Ir a paquetes
            </Link>
          }
        />
      </Card>
    );
  }

  const precioUnitario =
    paqueteSeleccionado && salidaSeleccionada
      ? precioEfectivoSalida(salidaSeleccionada, paqueteSeleccionado)
      : 0;
  const maxPersonas = salidaSeleccionada
    ? Math.min(salidaSeleccionada.cupos_disponibles, LIMITES_PAQUETE.MAX_PERSONAS_RESERVA)
    : LIMITES_PAQUETE.MAX_PERSONAS_RESERVA;
  const totalUsd = Math.round(precioUnitario * cantidadPersonas * 100) / 100;

  const itemsPaquete = Object.fromEntries(
    paquetesDisponibles.map((p) => [p.id, p.titulo])
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Selector de paquete */}
      <Card>
        <CardHeader>
          <CardTitle>Paquete</CardTitle>
          <CardDescription>
            {paquetesDisponibles.length === 1
              ? "Paquete con salidas disponibles."
              : "Elige el paquete turístico que desea comprar el cliente."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup className="gap-4">
            {paquetesDisponibles.length === 1 ? (
              <div className="flex flex-col gap-1 rounded-md bg-surface p-4">
                <p className="text-[17px] font-semibold text-foreground">
                  {paquetesDisponibles[0].titulo}
                </p>
                <p className="text-[13px] text-muted-foreground">
                  {formatDestinoPaquete(
                    paquetesDisponibles[0].ciudad_destino,
                    paquetesDisponibles[0].estado_destino
                  )}{" "}
                  · {textoDuracionPaquete(paquetesDisponibles[0])}
                </p>
              </div>
            ) : (
              <Field>
                <FieldLabel htmlFor={`${uid}-paquete`}>Paquete turístico</FieldLabel>
                <Select
                  value={paqueteSeleccionado?.id ?? ""}
                  onValueChange={(v) => {
                    if (v) onElegirPaquete(String(v));
                  }}
                  items={itemsPaquete}
                  disabled={bloqueado}
                >
                  <SelectTrigger id={`${uid}-paquete`} className="w-full">
                    <SelectValue placeholder="Elige un paquete" />
                  </SelectTrigger>
                  <SelectContent>
                    {paquetesDisponibles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.titulo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {paqueteSeleccionado && (
                  <p className="text-[13px] text-muted-foreground">
                    {formatDestinoPaquete(
                      paqueteSeleccionado.ciudad_destino,
                      paqueteSeleccionado.estado_destino
                    )}{" "}
                    · {textoDuracionPaquete(paqueteSeleccionado)}
                  </p>
                )}
              </Field>
            )}
          </FieldGroup>
        </CardContent>
      </Card>

      {/* Selector de fecha de salida */}
      {paqueteSeleccionado && (
        <Card>
          <CardHeader>
            <CardTitle>Fecha de salida</CardTitle>
            <CardDescription>
              Salidas disponibles con cupos abiertos.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <GrupoOpciones
              etiqueta="Fecha de salida"
              className="grid gap-3 md:grid-cols-2"
            >
              {paqueteSeleccionado.salidas.map((s) => {
                const rango = formatRangoFechasSalida(s.fecha_inicio, s.fecha_fin);
                const hora = formatHoraSalida(s.hora_salida);
                const precio = precioEfectivoSalida(s, paqueteSeleccionado);
                const bs = tasa ? usdABs(precio, tasa.tasa) : null;

                return (
                  <OpcionTile
                    key={s.id}
                    seleccionado={s.id === salidaId}
                    onSelect={() => onElegirSalida(s.id)}
                    icono={CalendarBlank}
                    disabled={bloqueado}
                    titulo={
                      <span className="block tabular-nums">
                        {rango}
                        {hora ? ` · ${hora}` : ""}
                      </span>
                    }
                    detalle={
                      <span className="flex flex-col gap-0.5 tabular-nums">
                        <span>{textoCuposDisponibles(s.cupos_disponibles)}</span>
                        <span className="font-medium text-foreground">
                          {formatUsd(precio)}
                          {bs !== null ? ` · ${formatBs(bs)}` : ""}
                        </span>
                      </span>
                    }
                  />
                );
              })}
            </GrupoOpciones>
          </CardContent>
        </Card>
      )}

      {/* Selector de cantidad de personas y desglose en vivo */}
      {paqueteSeleccionado && salidaSeleccionada && (
        <Card>
          <CardHeader>
            <CardTitle>Cantidad de personas</CardTitle>
            <CardDescription>
              {salidaSeleccionada.cupos_disponibles > LIMITES_PAQUETE.MAX_PERSONAS_RESERVA
                ? `Hasta ${LIMITES_PAQUETE.MAX_PERSONAS_RESERVA} personas por reserva (${textoCuposDisponibles(salidaSeleccionada.cupos_disponibles)}).`
                : `Máximo ${maxPersonas} ${maxPersonas === 1 ? "persona" : "personas"} para esta salida.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 rounded-md bg-surface p-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-medium text-foreground">
                    Cupos a reservar
                  </span>
                  <span className="text-[13px] text-muted-foreground tabular-nums">
                    {textoCuposDisponibles(salidaSeleccionada.cupos_disponibles)}
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-lg"
                    aria-label="Restar una persona"
                    disabled={bloqueado || cantidadPersonas <= 1}
                    onClick={() => onCambiarPersonas(Math.max(1, cantidadPersonas - 1))}
                  >
                    <Minus aria-hidden />
                  </Button>
                  <span
                    role="status"
                    aria-live="polite"
                    className="min-w-10 text-center text-[24px] font-semibold text-foreground tabular-nums"
                  >
                    {cantidadPersonas}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-lg"
                    aria-label="Sumar una persona"
                    disabled={bloqueado || cantidadPersonas >= maxPersonas}
                    onClick={() =>
                      onCambiarPersonas(Math.min(maxPersonas, cantidadPersonas + 1))
                    }
                  >
                    <Plus aria-hidden />
                  </Button>
                </div>
              </div>

              {maxPersonas >= 2 && (
                <div className="flex flex-wrap gap-2 border-t border-border pt-3" role="group" aria-label="Cantidades rápidas">
                  {[1, 2, 3, 4, 6]
                    .filter((n) => n <= maxPersonas)
                    .map((n) => {
                      const activo = cantidadPersonas === n;
                      return (
                        <Button
                          key={n}
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={bloqueado}
                          aria-pressed={activo}
                          className={cn(
                            "h-9 rounded-full px-3.5 tabular-nums",
                            activo &&
                              "border-accent-strong bg-accent-strong text-accent-strong-foreground hover:bg-accent-strong/90"
                          )}
                          onClick={() => onCambiarPersonas(n)}
                        >
                          {textoPersonas(n)}
                        </Button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-surface p-4">
              <div className="flex flex-col gap-0.5">
                <span className="text-[13px] font-medium text-muted-foreground">
                  Total estimado
                </span>
                <span className="text-[15px] text-foreground tabular-nums">
                  {textoPersonas(cantidadPersonas)} × {formatUsd(precioUnitario)}
                </span>
              </div>
              <Monto usd={totalUsd} size="lg" align="right" />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
