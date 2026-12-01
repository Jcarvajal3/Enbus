"use client";

// ─── Opiniones de compra (super admin) ──────────────────────────────────────
// Tipo, respuesta y página se resuelven en el servidor (`?tipo=&respuesta=&pagina=`),
// la más reciente primero. Cada fila abre el detalle del pasajero.

import { ChatCircleText } from "@phosphor-icons/react";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TonoBadge } from "@/components/status-badge";
import { CeldaEnlace } from "@/components/celda-enlace";
import { EntityCard } from "@/components/entity-card";
import { ListaResponsive } from "@/components/lista-responsive";
import { IconTile } from "@/components/icon-tile";
import { FilaVacia } from "@/components/fila-vacia";
import { BarraFiltros } from "@/components/barra-filtros";
import { PaginacionTabla } from "@/components/paginacion-tabla";
import { PARAM_PAGINA, useParamUrl } from "@/hooks/use-param-url";
import { Vacio } from "@/components/admin/detalle";
import { formatFechaHoraVE } from "@/lib/fechas";
import { formatNumeroVE } from "@/lib/dinero";
import {
  ETIQUETA_TIPO_OPINION,
  RESPUESTAS_OPINION,
  RESPUESTA_COMENTARIO,
  TIPOS_OPINION,
  esRespuestaOpinion,
  esTipoOpinion,
  etiquetaRespuestaOpinion,
} from "@/lib/opiniones";
import type { OpinionCompra, PaginaOpiniones } from "@/lib/types/admin-opiniones";
import { ICONO_RESPUESTA_OPINION } from "./iconos";

function etiquetaTipo(tipo: string): string {
  return esTipoOpinion(tipo) ? ETIQUETA_TIPO_OPINION[tipo] : tipo;
}

function nombrePasajero(item: OpinionCompra): string {
  return item.pasajero?.nombre_completo?.trim() || "Pasajero sin nombre";
}

function RespuestaBadge({ respuesta }: { respuesta: string }) {
  return (
    <TonoBadge tono={respuesta === RESPUESTA_COMENTARIO ? "info" : "exito"}>{etiquetaRespuestaOpinion(respuesta)}</TonoBadge>
  );
}

/** El comentario entre comillas, o null si la opinión fue de un toque. */
function textoComentario(item: OpinionCompra): string | null {
  return item.comentario ? `“${item.comentario}”` : null;
}

interface OpinionesTableProps {
  /** Página ya filtrada en el servidor. */
  resultado: PaginaOpiniones;
  /** Filtros aplicados en el servidor (vienen de la URL; "" = todos). */
  tipo: string;
  respuesta: string;
}

export function OpinionesTable({ resultado, tipo, respuesta }: OpinionesTableProps) {
  // La página vive en `?pagina=`; cambiarla vuelve a pedir la lista al servidor.
  const [, setPaginaUrl] = useParamUrl(PARAM_PAGINA, "1");

  const { opiniones: data, total, pagina, porPagina } = resultado;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const desde = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const hasta = Math.min(pagina * porPagina, total);
  const ir = (p: number) => {
    const destino = Math.min(Math.max(1, Math.trunc(p)), paginas);
    setPaginaUrl(destino === 1 ? null : String(destino));
  };
  const hayFiltros = tipo !== "" || respuesta !== "";
  const textoTotal = total === 1 ? "1 opinión" : `${formatNumeroVE(total, 0)} opiniones`;

  return (
    <div className="flex flex-col gap-4">
      <BarraFiltros
        selects={[
          {
            param: "tipo",
            etiqueta: "Compra",
            todas: "Todas",
            opciones: TIPOS_OPINION.map((t) => ({ valor: t, etiqueta: ETIQUETA_TIPO_OPINION[t] })),
          },
          {
            param: "respuesta",
            etiqueta: "Respuesta",
            todas: "Todas",
            opciones: RESPUESTAS_OPINION.map((r) => ({ valor: r.clave, etiqueta: etiquetaRespuestaOpinion(r.clave) })),
          },
        ]}
      />

      {total > 0 && (
        <p className="text-[15px] text-muted-foreground tabular-nums" aria-live="polite">
          {total <= porPagina
            ? `${textoTotal} · la más reciente primero`
            : `Mostrando ${formatNumeroVE(desde, 0)}–${formatNumeroVE(hasta, 0)} de ${formatNumeroVE(total, 0)} · la más reciente primero`}
        </p>
      )}

      <Card className="gap-0 overflow-hidden p-0 max-md:overflow-visible max-md:bg-transparent max-md:shadow-none">
        <ListaResponsive
          items={data}
          clave={(item) => item.id}
          etiqueta="Opiniones"
          vacio={
            <div className="max-md:rounded-xl max-md:bg-card max-md:shadow-card">
              <Table>
                <TableBody>
                  <FilaVacia
                    colSpan={5}
                    icon={ChatCircleText}
                    titulo={hayFiltros ? "No hay opiniones con estos filtros" : "Aún no hay opiniones"}
                  />
                </TableBody>
              </Table>
            </div>
          }
          tarjeta={(item) => (
            <EntityCard
              href={`/admin/usuarios/${item.usuario_id}`}
              etiqueta={`Ver pasajero ${nombrePasajero(item)}`}
              leading={
                <IconTile
                  icon={esRespuestaOpinion(item.respuesta) ? ICONO_RESPUESTA_OPINION[item.respuesta] : ChatCircleText}
                  tone="mint"
                />
              }
              title={nombrePasajero(item)}
              subtitle={
                textoComentario(item) ?? [etiquetaTipo(item.tipo), item.cooperativa?.nombre].filter(Boolean).join(" · ")
              }
              lineasSubtitulo={item.comentario ? 3 : undefined}
              badge={<RespuestaBadge respuesta={item.respuesta} />}
              meta={
                item.comentario
                  ? [etiquetaTipo(item.tipo), item.cooperativa?.nombre, formatFechaHoraVE(item.created_at)]
                      .filter(Boolean)
                      .join(" · ")
                  : formatFechaHoraVE(item.created_at)
              }
            />
          )}
          tabla={(items) => (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pasajero</TableHead>
                  <TableHead>Respuesta</TableHead>
                  <TableHead>Compra</TableHead>
                  <TableHead className="hidden lg:table-cell">Cooperativa</TableHead>
                  <TableHead>Fecha</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id} className="relative">
                    <CeldaEnlace
                      href={`/admin/usuarios/${item.usuario_id}`}
                      etiqueta={`Ver pasajero ${nombrePasajero(item)}`}
                    >
                      {nombrePasajero(item)}
                    </CeldaEnlace>
                    <TableCell className="max-w-sm whitespace-normal">
                      <div className="flex flex-col items-start gap-1">
                        <RespuestaBadge respuesta={item.respuesta} />
                        {item.comentario && (
                          <p className="line-clamp-3 text-sm break-words text-muted-foreground" title={item.comentario}>
                            {textoComentario(item)}
                          </p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{etiquetaTipo(item.tipo)}</TableCell>
                    <TableCell className="hidden lg:table-cell">{item.cooperativa?.nombre || <Vacio />}</TableCell>
                    <TableCell className="tabular-nums">{formatFechaHoraVE(item.created_at)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        />
        <PaginacionTabla pagina={pagina} paginas={paginas} onCambio={ir} />
      </Card>
    </div>
  );
}
