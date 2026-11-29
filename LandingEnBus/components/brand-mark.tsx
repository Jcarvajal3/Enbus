import { cn } from "@/lib/utils"
import { piezasMarca, VIEWBOX_ISOTIPO, VIEWBOX_LOGO, type TonoMarca } from "@/lib/marca.generated"

/**
 * Marca EnBus, igual en app, panel y landing: el isotipo (hexágono con el cubo) o,
 * con `conNombre`, el logo completo "enbus". Trazos de shared/marca.ts (fuente:
 * shared/marca/Logo.svg). `tono`: "claro" sobre fondos claros, "oscuro" sobre oscuros.
 */
interface BrandMarkProps {
  conNombre?: boolean
  tono?: TonoMarca
  /** Alto en px; el ancho sale de la proporción del logo. */
  alto?: number
  className?: string
}

export function BrandMark({ conNombre = false, tono = "claro", alto = 28, className }: BrandMarkProps) {
  const v = conNombre ? VIEWBOX_LOGO : VIEWBOX_ISOTIPO
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${v.x} ${v.y} ${v.ancho} ${v.alto}`}
      height={alto}
      width={Math.round((alto * v.ancho) / v.alto)}
      role="img"
      aria-label="EnBus"
      className={cn("shrink-0 select-none", className)}
    >
      {piezasMarca(tono, conNombre).map((p, i) => (
        <path key={i} d={p.d} fill={p.color} fillRule={p.parImpar ? "evenodd" : undefined} />
      ))}
    </svg>
  )
}
