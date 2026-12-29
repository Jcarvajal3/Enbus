import Link from "next/link";
import { correoSoporte, RUTAS_SITIO, soporteWhatsApp } from "@/lib/sitio/urls";

/** Fecha que se muestra en las tres páginas legales. Cámbiala cada vez que cambie el texto. */
export const LEGAL_ACTUALIZADO = "27 de diciembre de 2026";

interface PaginaLegalProps {
  titulo: string;
  /** Una o dos frases debajo del título: de qué trata la página. */
  resumen: string;
  children: React.ReactNode;
}

/**
 * Estructura común de /terminos, /privacidad y /eliminar-cuenta: a la izquierda el título y
 * la fecha de actualización; a la derecha, el texto en una hoja de papel. No cambiar estas rutas.
 */
export function PaginaLegal({ titulo, resumen, children }: PaginaLegalProps) {
  return (
    <article className="s-legal">
      <div className="s-marco s-legal__rejilla">
        <header className="s-legal__cabeza">
          <h1>{titulo}</h1>
          <p>{resumen}</p>
          <p className="s-legal__fecha">Última actualización: {LEGAL_ACTUALIZADO}</p>
        </header>
        <div className="s-legal__hoja">{children}</div>
      </div>
    </article>
  );
}

/** Sección con título dentro de una página legal. */
export function SeccionLegal({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{titulo}</h2>
      {children}
    </section>
  );
}

/** Lista con viñetas para las páginas legales. */
export function ListaLegal({ items }: { items: React.ReactNode[] }) {
  return (
    <ul>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/**
 * Canales de contacto configurados: siempre incluye el Centro de ayuda web (`/ayuda`),
 * acompañado de WhatsApp y correo de soporte cuando estén configurados.
 */
export function ContactoSoporte({ mensaje, contexto }: { mensaje: string; contexto?: string }) {
  const whatsapp = soporteWhatsApp(mensaje);
  const correo = correoSoporte();
  const hrefAyuda = contexto?.trim()
    ? `${RUTAS_SITIO.ayuda}?contexto=${encodeURIComponent(contexto.trim())}`
    : RUTAS_SITIO.ayuda;

  return (
    <ul>
      <li>
        <Link href={hrefAyuda} className="s-enlace">
          Centro de ayuda
        </Link>
      </li>
      {whatsapp && (
        <li>
          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="s-enlace">
            Escríbenos por WhatsApp
          </a>
        </li>
      )}
      {correo && (
        <li>
          <a href={`mailto:${correo}?subject=${encodeURIComponent(mensaje)}`} className="s-enlace">
            {correo}
          </a>
        </li>
      )}
    </ul>
  );
}
