"use client";

// ─── Popup de opinión al terminar una compra ─────────────────────────────────
// Aparece una sola vez por compra, un momento después de llegar a la confirmación: no es un paso
// del flujo (el indicador no cambia). Tres respuestas positivas de un toque y, abajo a la derecha,
// "Dejar un comentario", que cambia el popup a un campo de texto. Más un "Ahora no".
// Se recuerda en localStorage (`enbus:opinion:<tipo>:<id>`) para no repetirlo al recargar. El
// envío es optimista: se agradece y se cierra; si la acción falla, no se dice nada.

import { useEffect, useRef, useState } from "react";
import {
  ChatCircleTextIcon,
  CheckIcon,
  LightningIcon,
  ListChecksIcon,
  ThumbsUpIcon,
  type Icon,
} from "@phosphor-icons/react";
import { IconTile } from "@/components/icon-tile";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_COMENTARIO_OPINION,
  RESPUESTAS_OPINION,
  RESPUESTA_COMENTARIO,
  limpiarComentarioOpinion,
  type ClaveRespuestaOpinion,
  type TipoOpinion,
} from "@/lib/opiniones";
import { registrarOpinion } from "@/app/(sitio)/opinion/acciones";

const RETARDO_MS = 800;
const CIERRE_MS = 1500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ICONOS: Record<ClaveRespuestaOpinion, Icon> = {
  rapido: LightningIcon,
  claro: ListChecksIcon,
  recomendaria: ThumbsUpIcon,
  comentario: ChatCircleTextIcon,
};

type Vista = "opciones" | "escribir" | "gracias";

const clave = (tipo: TipoOpinion, id: string) => `enbus:opinion:${tipo}:${id}`;

function yaSeMostro(tipo: TipoOpinion, id: string): boolean {
  try {
    return window.localStorage.getItem(clave(tipo, id)) !== null;
  } catch {
    return false;
  }
}

function recordar(tipo: TipoOpinion, id: string, valor: string) {
  try {
    window.localStorage.setItem(clave(tipo, id), valor);
  } catch {
    // Sin almacenamiento (modo privado, bloqueado): se muestra una vez por visita.
  }
}

export function PopupOpinion({
  tipo,
  referenciaId,
  activo = true,
}: {
  tipo: TipoOpinion;
  /** Boleto: id de la compra · encomienda: id del envío · paquete: id de la reserva. Sin id válido no se muestra. */
  referenciaId: string | null | undefined;
  /** false mientras no deba aparecer (p. ej. la compra aún no terminó). */
  activo?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [vista, setVista] = useState<Vista>("opciones");
  const [texto, setTexto] = useState("");
  const cierre = useRef<number | null>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);

  const id = referenciaId && UUID_RE.test(referenciaId) ? referenciaId : null;

  useEffect(() => {
    if (!activo || !id || yaSeMostro(tipo, id)) return;
    const t = window.setTimeout(() => {
      recordar(tipo, id, "mostrado");
      setAbierto(true);
    }, RETARDO_MS);
    return () => window.clearTimeout(t);
  }, [activo, id, tipo]);

  useEffect(
    () => () => {
      if (cierre.current !== null) window.clearTimeout(cierre.current);
    },
    []
  );

  if (!id) return null;

  const enviar = (respuesta: ClaveRespuestaOpinion, comentario?: string) => {
    if (vista === "gracias") return;
    setVista("gracias");
    recordar(tipo, id, respuesta);
    void registrarOpinion({ tipo, referenciaId: id, respuesta, comentario }).catch(() => undefined);
    cierre.current = window.setTimeout(() => setAbierto(false), CIERRE_MS);
  };

  const elegir = (respuesta: ClaveRespuestaOpinion) => {
    if (respuesta === RESPUESTA_COMENTARIO) setVista("escribir");
    else enviar(respuesta);
  };

  const comentario = limpiarComentarioOpinion(texto);

  return (
    <Dialog open={abierto} onOpenChange={setAbierto}>
      <DialogContent
        tamano="confirmar"
        showCloseButton={false}
        // El foco va a la pregunta, no a la primera respuesta: si no, parece ya elegida.
        initialFocus={tituloRef}
        className="gap-5 max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
      >
        {vista === "gracias" && (
          <div className="flex flex-col items-center gap-3 py-6 text-center" role="status">
            <IconTile
              icon={CheckIcon}
              tone="success"
              size="xl"
              className="motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-300"
            />
            <DialogTitle>¡Gracias!</DialogTitle>
          </div>
        )}

        {vista === "opciones" && (
          <>
            <DialogHeader className="items-center pr-0 pt-2 text-center">
              <DialogTitle ref={tituloRef} tabIndex={-1} className="outline-none">
                ¿Qué te pareció comprar en Enbus?
              </DialogTitle>
            </DialogHeader>

            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0">
              {RESPUESTAS_OPINION.map((r) => {
                const Icono = ICONOS[r.clave];
                return (
                  <li key={r.clave}>
                    <button
                      type="button"
                      onClick={() => elegir(r.clave)}
                      className="flex min-h-28 w-full flex-col items-center justify-center gap-2 rounded-xl bg-surface p-4 text-center text-[15px] leading-tight font-semibold text-foreground outline-none transition-colors hover:bg-surface-dark focus-visible:ring-[3px] focus-visible:ring-accent-strong/40 active:translate-y-px motion-reduce:transition-none"
                    >
                      <Icono aria-hidden weight="fill" className="size-8 text-accent-strong" />
                      {r.texto}
                    </button>
                  </li>
                );
              })}
            </ul>

            <Button type="button" variant="ghost" className="justify-self-center text-muted-foreground" onClick={() => setAbierto(false)}>
              Ahora no
            </Button>
          </>
        )}

        {vista === "escribir" && (
          <form
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (comentario) enviar(RESPUESTA_COMENTARIO, comentario);
            }}
          >
            <DialogHeader className="items-center pr-0 pt-2 text-center">
              <DialogTitle>Cuéntanos</DialogTitle>
            </DialogHeader>

            <div className="grid gap-1.5">
              <Textarea
                aria-label="Tu comentario"
                placeholder="¿Qué te gustó?"
                autoFocus
                rows={4}
                maxLength={MAX_COMENTARIO_OPINION}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                className="min-h-28 resize-none text-base"
              />
              {texto.length > MAX_COMENTARIO_OPINION - 100 && (
                <p className="justify-self-end text-xs text-muted-foreground tabular-nums" aria-live="polite">
                  {texto.length}/{MAX_COMENTARIO_OPINION}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Button type="button" variant="ghost" size="lg" className="text-muted-foreground" onClick={() => setVista("opciones")}>
                Volver
              </Button>
              <Button type="submit" size="lg" disabled={!comentario}>
                Enviar
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
