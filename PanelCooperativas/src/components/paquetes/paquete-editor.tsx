"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowCounterClockwise,
  ArrowSquareOut,
  Globe,
  Pause,
} from "@phosphor-icons/react";
import { cambiarEstadoPaquete } from "@/app/cooperativas/(panel)/paquetes/actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader, type AccionSecundaria } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useParamUrl } from "@/hooks/use-param-url";
import { avisarExito } from "@/lib/avisos";
import {
  textoDuracionPaquete,
  type EstadoPaquete,
  type Paquete,
  type PaqueteSalida,
} from "@/lib/types/paquetes";
import {
  MSG_SIN_CONEXION,
  estaSinConexion,
  formatDestinoPaquete,
  resumirSalidasFuturas,
  rutaEditarPaquete,
} from "./helpers";
import { TabFotos } from "./tab-fotos";
import { TabInformacion } from "./tab-informacion";
import { TabItinerario } from "./tab-itinerario";
import { TabSalidas } from "./tab-salidas";

type TabId = "informacion" | "fotos" | "itinerario" | "salidas";

const TABS_VALIDOS = new Set<TabId>(["informacion", "fotos", "itinerario", "salidas"]);

interface ConfigConfirmEstado {
  destino: EstadoPaquete;
  titulo: string;
  descripcion: string;
  impacto: string[];
  verbo: string;
  verboCargando: string;
  tono: "default" | "destructive";
  mensajeExito: string;
}

export function PaqueteEditor({
  modo,
  paqueteInicial,
  salidasIniciales,
  esAdmin,
  cooperativaId,
}: {
  modo: "crear" | "editar";
  paqueteInicial: Paquete | null;
  salidasIniciales: PaqueteSalida[];
  esAdmin: boolean;
  cooperativaId: string;
}) {
  const router = useRouter();
  const [tabUrl, setTabUrl] = useParamUrl("tab", "informacion");
  const [paquete, setPaquete] = useState<Paquete | null>(paqueteInicial);
  const [salidas, setSalidas] = useState<PaqueteSalida[]>(salidasIniciales);
  const [estadoConfirmar, setEstadoConfirmar] = useState<ConfigConfirmEstado | null>(null);

  const tabActivo: TabId = useMemo(() => {
    if (modo === "crear") return "informacion";
    return TABS_VALIDOS.has(tabUrl as TabId) ? (tabUrl as TabId) : "informacion";
  }, [modo, tabUrl]);

  const resumenSalidas = useMemo(() => resumirSalidasFuturas(salidas), [salidas]);

  const abrirConfirmEstado = useCallback((destino: EstadoPaquete) => {
    if (!paquete) return;
    if (destino === "PUBLICADO") {
      const impacto = [
        "El paquete quedará visible en el catálogo público de EnBus.",
      ];
      if (paquete.fotos.length === 0) {
        impacto.push("Aún no tiene fotos: agregar al menos una mejora la conversión.");
      }
      if (resumenSalidas.totalActivas === 0) {
        impacto.push("Aún no tiene salidas activas: solo podrá reservarse cuando agregues fechas.");
      }
      setEstadoConfirmar({
        destino,
        titulo: "Publicar paquete",
        descripcion: `«${paquete.titulo}» estará disponible para los clientes en la web.`,
        impacto,
        verbo: "Publicar paquete",
        verboCargando: "Publicando…",
        tono: "default",
        mensajeExito: "Paquete publicado.",
      });
      return;
    }

    if (destino === "PAUSADO") {
      setEstadoConfirmar({
        destino,
        titulo: "Pausar paquete",
        descripcion: `«${paquete.titulo}» se ocultará temporalmente del catálogo público.`,
        impacto: [
          "No aparecerá para nuevas búsquedas en la web.",
          "Las reservas ya registradas se mantienen intactas.",
        ],
        verbo: "Pausar paquete",
        verboCargando: "Pausando…",
        tono: "default",
        mensajeExito: "Paquete pausado.",
      });
      return;
    }

    if (destino === "ARCHIVADO") {
      setEstadoConfirmar({
        destino,
        titulo: "Archivar paquete",
        descripcion: `«${paquete.titulo}» dejará de ofrecerse y no admitirá nuevas salidas.`,
        impacto: [
          "Se ocultará del catálogo público.",
          "Podrás restaurarlo a borrador más adelante si vuelves a ofrecerlo.",
        ],
        verbo: "Archivar paquete",
        verboCargando: "Archivando…",
        tono: "destructive",
        mensajeExito: "Paquete archivado.",
      });
      return;
    }

    setEstadoConfirmar({
      destino: "BORRADOR",
      titulo: "Restaurar a borrador",
      descripcion: `«${paquete.titulo}» volverá al estado borrador para que puedas editarlo y publicarlo.`,
      impacto: ["Solo será visible dentro de tu panel hasta que lo publiques."],
      verbo: "Restaurar a borrador",
      verboCargando: "Restaurando…",
      tono: "default",
      mensajeExito: "Paquete restaurado a borrador.",
    });
  }, [paquete, resumenSalidas.totalActivas]);

  const ejecutarCambioEstado = async () => {
    if (!paquete || !estadoConfirmar) return;
    if (estaSinConexion()) return { ok: false, error: MSG_SIN_CONEXION };

    const res = await cambiarEstadoPaquete(paquete.id, estadoConfirmar.destino);
    if (!res.success) {
      return { ok: false, error: res.error };
    }

    setPaquete(res.data);
    avisarExito(estadoConfirmar.mensajeExito);
    router.refresh();
    return { ok: true };
  };

  const secundarias: AccionSecundaria[] = useMemo(() => {
    if (!paquete) return [];
    const lista: AccionSecundaria[] = [];

    if (paquete.estado === "PUBLICADO" && paquete.slug) {
      lista.push({
        etiqueta: "Ver en la web",
        icono: ArrowSquareOut,
        href: `/paquetes/${paquete.slug}`,
      });
    }

    if (esAdmin) {
      if (paquete.estado === "BORRADOR" || paquete.estado === "PAUSADO") {
        lista.push({
          etiqueta: "Publicar",
          icono: Globe,
          onClick: () => abrirConfirmEstado("PUBLICADO"),
        });
      }
      if (paquete.estado === "PUBLICADO") {
        lista.push({
          etiqueta: "Pausar",
          icono: Pause,
          onClick: () => abrirConfirmEstado("PAUSADO"),
        });
      }
      if (paquete.estado !== "ARCHIVADO") {
        lista.push({
          etiqueta: "Archivar",
          icono: Archive,
          destructiva: true,
          onClick: () => abrirConfirmEstado("ARCHIVADO"),
        });
      } else {
        lista.push({
          etiqueta: "Restaurar a borrador",
          icono: ArrowCounterClockwise,
          onClick: () => abrirConfirmEstado("BORRADOR"),
        });
      }
    }

    return lista;
  }, [paquete, esAdmin, abrirConfirmEstado]);

  const descripcionHeader = paquete
    ? `${formatDestinoPaquete(paquete.ciudad_destino, paquete.estado_destino)} · ${textoDuracionPaquete(paquete)}`
    : "Completa la información básica y luego añade fotos, itinerario y fechas de salida.";

  const deshabilitarTabsAvanzados = modo === "crear" || !paquete;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-5 py-6 sm:px-8">
      <PageHeader
        title={paquete ? paquete.titulo : "Nuevo paquete"}
        description={descripcionHeader}
        estado={paquete ? <StatusBadge status={paquete.estado} dominio="paquete" /> : undefined}
        secundarias={secundarias}
      />

      {paquete && paquete.estado === "BORRADOR" && esAdmin && (
        <Alert>
          <Globe aria-hidden />
          <AlertTitle>Este paquete aún está en borrador</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Solo es visible en tu panel. Publícalo para que aparezca en el catálogo público de EnBus.
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => abrirConfirmEstado("PUBLICADO")}
            >
              <Globe aria-hidden />
              Publicar en la web
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={tabActivo}
        onValueChange={(valor) => {
          const siguiente = String(valor) as TabId;
          if (deshabilitarTabsAvanzados && siguiente !== "informacion") return;
          setTabUrl(siguiente === "informacion" ? null : siguiente);
        }}
        className="gap-6"
      >
        <TabsList>
          <TabsTrigger value="informacion" className="flex-none">
            Información
          </TabsTrigger>
          <TabsTrigger
            value="fotos"
            disabled={deshabilitarTabsAvanzados}
            className="flex-none"
          >
            Fotos
            {paquete && paquete.fotos.length > 0 && (
              <span className="min-w-5 rounded-full bg-surface-dark px-1.5 text-xs leading-5 font-semibold text-foreground tabular-nums">
                {paquete.fotos.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger
            value="itinerario"
            disabled={deshabilitarTabsAvanzados}
            className="flex-none"
          >
            Itinerario
          </TabsTrigger>
          <TabsTrigger
            value="salidas"
            disabled={deshabilitarTabsAvanzados}
            className="flex-none"
          >
            Salidas y cupos
            {paquete && resumenSalidas.totalActivas > 0 && (
              <span className="min-w-5 rounded-full bg-surface-dark px-1.5 text-xs leading-5 font-semibold text-foreground tabular-nums">
                {resumenSalidas.totalActivas}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="informacion">
          <TabInformacion
            modo={modo}
            paquete={paquete}
            esAdmin={esAdmin}
            onGuardado={(actualizado) => {
              if (modo === "crear") {
                router.replace(`${rutaEditarPaquete(actualizado.id)}?tab=fotos`);
                return;
              }
              setPaquete(actualizado);
              router.refresh();
            }}
          />
        </TabsContent>

        {paquete && (
          <>
            <TabsContent value="fotos">
              <TabFotos
                paquete={paquete}
                cooperativaId={cooperativaId}
                esAdmin={esAdmin}
                onActualizado={(actualizado) => {
                  setPaquete(actualizado);
                  router.refresh();
                }}
              />
            </TabsContent>

            <TabsContent value="itinerario">
              <TabItinerario
                paquete={paquete}
                esAdmin={esAdmin}
                onActualizado={(actualizado) => {
                  setPaquete(actualizado);
                  router.refresh();
                }}
              />
            </TabsContent>

            <TabsContent value="salidas">
              <TabSalidas
                paquete={paquete}
                salidas={salidas}
                esAdmin={esAdmin}
                onSalidasCambiadas={(nuevas) => {
                  setSalidas(nuevas);
                  router.refresh();
                }}
              />
            </TabsContent>
          </>
        )}
      </Tabs>

      <ConfirmDialog
        open={Boolean(estadoConfirmar)}
        onOpenChange={(abierto) => {
          if (!abierto) setEstadoConfirmar(null);
        }}
        titulo={estadoConfirmar?.titulo ?? ""}
        descripcion={estadoConfirmar?.descripcion}
        impacto={estadoConfirmar?.impacto}
        verbo={estadoConfirmar?.verbo ?? "Confirmar"}
        verboCargando={estadoConfirmar?.verboCargando}
        tono={estadoConfirmar?.tono ?? "default"}
        onConfirm={ejecutarCambioEstado}
      />
    </div>
  );
}
