"use client";

import { useId, useState, type ReactNode } from "react";

import estilos from "./preguntas.module.css";

export interface PreguntaAcordeon {
  id: string;
  pregunta: string;
  contenido: ReactNode;
}

export interface GrupoAcordeon {
  id: string;
  titulo?: string;
  preguntas: PreguntaAcordeon[];
}

/**
 * Acordeón accesible con botones semánticos (`aria-expanded`, `aria-controls` y panel
 * `role="region"` con `aria-labelledby`). Mantiene una sola pregunta abierta a la vez.
 */
export function AcordeonPreguntas({
  grupos,
  variante = "linea",
}: {
  grupos: GrupoAcordeon[];
  variante?: "linea" | "tarjeta";
}) {
  const baseId = useId();
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const esTarjeta = variante === "tarjeta";

  return (
    <div className={esTarjeta ? estilos.acordeonTarjeta : estilos.acordeon}>
      {grupos.map((g) => {
        const grupoTituloId = g.titulo ? `${baseId}-grupo-${g.id}` : undefined;
        const contenidoGrupo = (
          <>
            {g.titulo && (
              <h3 id={grupoTituloId} className={estilos.rotulo}>
                {g.titulo}
              </h3>
            )}
            {g.preguntas.map((p) => {
              const clave = `${g.id}:${p.id}`;
              const abierto = abiertaId === clave;
              const btnId = `${baseId}-btn-${g.id}-${p.id}`;
              const panelId = `${baseId}-panel-${g.id}-${p.id}`;
              const Heading = g.titulo ? "h4" : "h3";

              return (
                <div
                  key={clave}
                  className={esTarjeta ? estilos.itemTarjeta : estilos.item}
                  data-abierto={abierto ? "true" : undefined}
                >
                  <Heading className={estilos.preguntaHeading}>
                    <button
                      type="button"
                      id={btnId}
                      className={estilos.disparador}
                      aria-expanded={abierto}
                      aria-controls={panelId}
                      onClick={() => setAbiertaId(abierto ? null : clave)}
                    >
                      <span>{p.pregunta}</span>
                      <span className={estilos.mas} aria-hidden="true" />
                    </button>
                  </Heading>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={btnId}
                    hidden={!abierto}
                    className={estilos.respuesta}
                  >
                    {p.contenido}
                  </div>
                </div>
              );
            })}
          </>
        );

        if (g.titulo) {
          return (
            <div
              key={g.id}
              role="group"
              aria-labelledby={grupoTituloId}
              className={estilos.grupo}
            >
              {contenidoGrupo}
            </div>
          );
        }

        return (
          <div key={g.id} className={esTarjeta ? estilos.grupoTarjeta : estilos.grupo}>
            {contenidoGrupo}
          </div>
        );
      })}
    </div>
  );
}
