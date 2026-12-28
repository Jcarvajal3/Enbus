import type { Metadata } from "next";
import Link from "next/link";
import { Bus, Compass, House, Lifebuoy, Package } from "@phosphor-icons/react/dist/ssr";

import { BrandMark } from "@/components/brand-mark";
import { Rastreador404 } from "@/components/sitio/rastreador-404";
import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import { RUTAS_SITIO } from "@/lib/sitio/urls";

export const metadata: Metadata = {
  title: "Página no encontrada",
};

const ESCAPES_SECUNDARIOS = [
  { href: RUTAS_PASAJERO.paquetes, texto: "Paquetes turísticos", Icono: Compass },
  { href: RUTAS_PASAJERO.enviar, texto: "Enviar encomienda", Icono: Package },
  { href: RUTAS_SITIO.ayuda, texto: "Centro de ayuda", Icono: Lifebuoy },
  { href: RUTAS_PASAJERO.inicio, texto: "Volver al inicio", Icono: House },
] as const;

export default function NotFound() {
  return (
    <div
      className="flex flex-1 flex-col items-center justify-center bg-[#f6f4ef] px-4 py-12 text-[#0c1730] [color-scheme:light] sm:px-6 sm:py-20"
    >
      <Rastreador404 />

      <main className="w-full max-w-xl rounded-2xl border border-[#e8e4da] bg-white p-6 shadow-[0_1px_2px_rgb(12_23_48/0.04)] sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            aria-label="EnBus, inicio"
            className="inline-flex min-h-11 items-center rounded-md focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#2a62e0]"
          >
            <BrandMark conNombre tono="claro" alto={32} titulo={null} />
          </Link>
          <span className="inline-flex min-h-6 items-center rounded-md bg-[#fff4d6] px-2.5 py-1 text-xs font-semibold text-[#8a5a00]">
            Error 404
          </span>
        </div>

        <div className="mt-6 space-y-3">
          <h1 className="text-[28px] leading-[1.12] font-bold tracking-[-0.03em] text-[#0c1730] sm:text-[34px]">
            No encontramos esta página
          </h1>
          <p className="text-[15px] leading-relaxed text-[#566278] sm:text-base">
            Es posible que el enlace haya cambiado, tenga un error o corresponda a un viaje que ya salió. Elige a dónde quieres ir:
          </p>
        </div>

        <div className="mt-7 flex flex-col gap-3">
          <Link
            href={RUTAS_PASAJERO.viajes}
            className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#ffc757] px-5 text-[15px] font-semibold text-[#0c1730] transition-colors hover:bg-[#ffbd3d] focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#2a62e0]"
          >
            <Bus size={19} weight="bold" aria-hidden />
            Buscar pasajes
          </Link>

          <nav aria-label="Otros destinos en EnBus" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {ESCAPES_SECUNDARIOS.map(({ href, texto, Icono }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#d6d0c3] bg-white px-4 text-[14px] font-semibold text-[#0c1730] transition-colors hover:border-[#2a3a5c] hover:bg-[#f6f4ef] focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#2a62e0]"
              >
                <Icono size={18} weight="regular" className="shrink-0 text-[#566278]" aria-hidden />
                <span>{texto}</span>
              </Link>
            ))}
          </nav>
        </div>
      </main>
    </div>
  );
}
