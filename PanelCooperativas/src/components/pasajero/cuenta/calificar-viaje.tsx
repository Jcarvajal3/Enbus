"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle, PencilSimple, Star } from "@phosphor-icons/react";
import { guardarCalificacionViaje } from "@/app/(sitio)/cuenta/boletos/acciones";
import { AvisoError } from "@/components/aviso-error";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { avisarExito } from "@/lib/avisos";
import vista from "./boleto-detalle.module.css";

const MAX_COMENTARIO = 400;

const ETIQUETAS_ESTRELLAS: Record<number, string> = {
  1: "Muy malo",
  2: "Regular",
  3: "Bueno",
  4: "Muy bueno",
  5: "Excelente",
};

const ETIQUETAS_RAPIDAS = ["Puntual", "Bus cómodo", "Buen trato", "A/C excelente"] as const;

export interface CalificacionInicial {
  estrellas: number;
  comentario: string | null;
}

export interface PropsCalificarViaje {
  boletoId: string;
  cooperativa: string;
  inicial: CalificacionInicial | null;
}

function contieneEtiqueta(comentario: string, etiqueta: string): boolean {
  return comentario.toLowerCase().includes(etiqueta.toLowerCase());
}

/**
 * Tarjeta de calificación verificada post-viaje para boletos en estado USADO.
 * Permite asignar 1–5 estrellas, añadir etiquetas rápidas y editar la reseña.
 */
export function CalificarViaje({ boletoId, cooperativa, inicial }: PropsCalificarViaje) {
  const router = useRouter();
  const [guardada, setGuardada] = useState<CalificacionInicial | null>(inicial);
  const [editando, setEditando] = useState<boolean>(!inicial);
  const [estrellas, setEstrellas] = useState<number>(inicial?.estrellas ?? 0);
  const [estrellaHover, setEstrellaHover] = useState<number>(0);
  const [comentario, setComentario] = useState<string>(inicial?.comentario ?? "");
  const [error, setError] = useState<string | null>(null);
  const [enviando, empezar] = useTransition();

  const estrellasVisibles = estrellaHover || estrellas;

  const agregarEtiqueta = (etiqueta: string) => {
    if (enviando) return;
    setComentario((prev) => {
      const actual = prev.trim();
      if (contieneEtiqueta(actual, etiqueta)) return prev;
      const siguiente = actual ? `${actual}${/[.!?]$/.test(actual) ? " " : ". "}${etiqueta}` : etiqueta;
      return siguiente.slice(0, MAX_COMENTARIO);
    });
  };

  const abrirEdicion = () => {
    setEstrellas(guardada?.estrellas ?? 0);
    setComentario(guardada?.comentario ?? "");
    setError(null);
    setEditando(true);
  };

  const cancelarEdicion = () => {
    if (!guardada) return;
    setEstrellas(guardada.estrellas);
    setComentario(guardada.comentario ?? "");
    setError(null);
    setEditando(false);
  };

  const enviar = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (enviando) return;
    if (estrellas < 1 || estrellas > 5) {
      setError("Elige de 1 a 5 estrellas para calificar tu viaje.");
      return;
    }
    const comentarioLimpio = comentario.trim();
    if (comentarioLimpio.length > MAX_COMENTARIO) {
      setError(`El comentario no puede superar los ${MAX_COMENTARIO} caracteres.`);
      return;
    }

    setError(null);
    empezar(async () => {
      try {
        const res = await guardarCalificacionViaje({
          boletoId,
          estrellas,
          comentario: comentarioLimpio || null,
        });
        if (!res.success) {
          setError(res.error);
          return;
        }
        const nueva: CalificacionInicial = {
          estrellas,
          comentario: comentarioLimpio || null,
        };
        setGuardada(nueva);
        setEditando(false);
        avisarExito("¡Gracias por tu calificación!");
        router.refresh();
      } catch {
        setError("No pudimos guardar tu calificación. Revisa tu conexión e intenta de nuevo.");
      }
    });
  };

  if (guardada && !editando) {
    return (
      <section className={vista.bloque} aria-labelledby="calificacion-guardada-titulo" data-no-imprimir>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle aria-hidden className="size-5 shrink-0 text-[var(--s-ok)]" weight="fill" />
            <h2 id="calificacion-guardada-titulo" className="text-[15px] font-bold text-[var(--s-ink)]">
              ¡Gracias por tu calificación!
            </h2>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={abrirEdicion}>
            <PencilSimple aria-hidden />
            Editar
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-1"
            role="img"
            aria-label={`${guardada.estrellas} de 5 estrellas`}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                aria-hidden
                weight={n <= guardada.estrellas ? "fill" : "regular"}
                className={
                  n <= guardada.estrellas
                    ? "size-5 text-[var(--s-sol-deep)]"
                    : "size-5 text-[var(--s-line-2)]"
                }
              />
            ))}
          </div>
          <span className="text-[14px] font-semibold text-[var(--s-ink)]">
            {guardada.estrellas}/5 · {ETIQUETAS_ESTRELLAS[guardada.estrellas]}
          </span>
        </div>

        {guardada.comentario ? (
          <p className="m-0 rounded-[var(--r-md)] bg-[var(--s-canvas)] px-3.5 py-2.5 text-[14px] leading-relaxed text-[var(--s-ink)]">
            “{guardada.comentario}”
          </p>
        ) : (
          <p className="m-0 text-[13px] text-[var(--s-muted)]">
            Tu opinión sobre {cooperativa} ayuda a otros pasajeros a elegir mejor.
          </p>
        )}
      </section>
    );
  }

  return (
    <section className={vista.bloque} aria-labelledby="calificar-viaje-titulo" data-no-imprimir>
      <div className="grid gap-1">
        <div className={vista.bloqueCab}>
          <Star aria-hidden weight="fill" style={{ color: "var(--s-sol-deep)" }} />
          <h2 id="calificar-viaje-titulo">
            {guardada ? "Edita tu calificación" : `¿Cómo fue tu viaje con ${cooperativa}?`}
          </h2>
        </div>
        <p className="m-0 text-[13px] text-[var(--s-muted)]">
          Tu calificación verificada ayuda a mejorar el servicio y orienta a otros pasajeros.
        </p>
      </div>

      <form onSubmit={enviar} className="grid gap-4" noValidate>
        <div className="grid gap-1.5">
          <span id="etiqueta-estrellas" className="text-[13px] font-semibold text-[var(--s-ink)]">
            Puntuación
          </span>
          <div
            role="group"
            aria-labelledby="etiqueta-estrellas"
            className="flex flex-wrap items-center gap-1"
          >
            {[1, 2, 3, 4, 5].map((valor) => {
              const activa = valor <= estrellasVisibles;
              return (
                <button
                  key={valor}
                  type="button"
                  aria-label={`${valor} de 5 estrellas (${ETIQUETAS_ESTRELLAS[valor]})`}
                  aria-pressed={estrellas === valor}
                  disabled={enviando}
                  onMouseEnter={() => setEstrellaHover(valor)}
                  onMouseLeave={() => setEstrellaHover(0)}
                  onFocus={() => setEstrellaHover(0)}
                  onClick={() => {
                    setEstrellas(valor);
                    setError(null);
                  }}
                  className="inline-flex size-11 cursor-pointer items-center justify-center rounded-[var(--r-md)] border border-transparent bg-transparent transition-colors hover:bg-[var(--s-sol-soft)] focus-visible:border-[var(--s-cielo-deep)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--s-cielo-deep)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Star
                    aria-hidden
                    weight={activa ? "fill" : "regular"}
                    className={
                      activa
                        ? "size-7 text-[var(--s-sol-deep)]"
                        : "size-7 text-[var(--s-line-2)]"
                    }
                  />
                </button>
              );
            })}
            {estrellasVisibles > 0 && (
              <span className="ml-2 text-[14px] font-semibold text-[var(--s-ink)]">
                {ETIQUETAS_ESTRELLAS[estrellasVisibles]}
              </span>
            )}
          </div>
        </div>

        <div className="grid gap-2">
          <span className="text-[13px] font-semibold text-[var(--s-ink)]">Destaca lo mejor (opcional)</span>
          <div className="flex flex-wrap gap-2">
            {ETIQUETAS_RAPIDAS.map((etiqueta) => {
              const incluida = contieneEtiqueta(comentario, etiqueta);
              return (
                <button
                  key={etiqueta}
                  type="button"
                  aria-pressed={incluida}
                  disabled={enviando}
                  onClick={() => agregarEtiqueta(etiqueta)}
                  className={
                    incluida
                      ? "inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--s-sol-deep)] bg-[var(--s-sol-soft)] px-3.5 text-[13px] font-semibold text-[var(--s-sol-deep)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--s-cielo-deep)]"
                      : "inline-flex min-h-9 cursor-pointer items-center rounded-full border border-[var(--s-line-2)] bg-[var(--s-paper)] px-3.5 text-[13px] font-medium text-[var(--s-ink)] transition-colors hover:bg-[var(--s-canvas)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--s-cielo-deep)]"
                  }
                >
                  {etiqueta}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="comentario-viaje" className="text-[13px] font-semibold text-[var(--s-ink)]">
              Comentario (opcional)
            </label>
            <span className="text-[12px] text-[var(--s-muted)] tabular-nums">
              {comentario.length}/{MAX_COMENTARIO}
            </span>
          </div>
          <Textarea
            id="comentario-viaje"
            value={comentario}
            maxLength={MAX_COMENTARIO}
            rows={3}
            disabled={enviando}
            placeholder="Cuéntanos sobre la puntualidad, comodidad del bus o atención…"
            onChange={(e) => {
              setComentario(e.target.value);
              if (error) setError(null);
            }}
          />
        </div>

        {error && <AvisoError>{error}</AvisoError>}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="default" disabled={enviando} aria-busy={enviando || undefined}>
            {enviando && <Spinner size="sm" aria-hidden />}
            {guardada ? "Actualizar calificación" : "Enviar calificación"}
          </Button>
          {guardada && (
            <Button type="button" size="default" variant="outline" onClick={cancelarEdicion} disabled={enviando}>
              Cancelar
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
