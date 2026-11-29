import { cn } from "@/lib/utils";
import { piezasMarca, VIEWBOX_ISOTIPO, VIEWBOX_LOGO, type TonoMarca } from "@/lib/marca.generated";

// ─── Marca EnBus ──────────────────────────────────────────────────────────────
// Isotipo (hexágono con el cubo) o, con `conNombre`, el logo completo "enbus".
// Trazos de shared/marca.ts (fuente: shared/marca/Logo.svg), iguales en app y sitio.
// `tono`: "claro" para fondos claros, "oscuro" para fondos oscuros (menú lateral,
// fondo `night`) y "auto" (por defecto) sigue el modo oscuro del panel.

export function BrandMark({
  conNombre = false,
  tono = "auto",
  alto = 32,
  className,
  titulo = "EnBus",
}: {
  conNombre?: boolean;
  tono?: TonoMarca | "auto";
  /** Alto en px; el ancho sale de la proporción del logo. */
  alto?: number;
  className?: string;
  /** Nombre accesible; `null` si ya hay un texto que nombra la marca al lado. */
  titulo?: string | null;
}) {
  const v = conNombre ? VIEWBOX_LOGO : VIEWBOX_ISOTIPO;
  const piezas = piezasMarca(tono === "oscuro" ? "oscuro" : "claro", conNombre);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${v.x} ${v.y} ${v.ancho} ${v.alto}`}
      height={alto}
      width={Math.round((alto * v.ancho) / v.alto)}
      role={titulo ? "img" : undefined}
      aria-label={titulo ?? undefined}
      aria-hidden={titulo ? undefined : true}
      className={cn("shrink-0 select-none", className)}
    >
      {piezas.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={p.color}
          fillRule={p.parImpar ? "evenodd" : undefined}
          className={tono === "auto" && p.tinta ? "dark:fill-white" : undefined}
        />
      ))}
    </svg>
  );
}
