"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Buildings } from "@phosphor-icons/react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { limpiarBorradoresLocales } from "@/lib/borradores";
import { createClient } from "@/lib/supabase/client";
import { TarjetaAuth } from "./tarjeta-auth";
import estilos from "./auth.module.css";

/**
 * Una cuenta del panel no compra aquí. Explica y ofrece ir a su panel (/ingresar sin
 * motivo la lleva por el rol) o cerrar la sesión (solo en este navegador) para entrar con
 * una cuenta de pasajero. No redirige sola.
 */
export function AvisoCuentaPanel({ correo, next }: { correo: string | null; next?: string | null }) {
  const router = useRouter();
  const [saliendo, setSaliendo] = useState(false);

  const cerrar = async () => {
    if (saliendo) return;
    setSaliendo(true);
    limpiarBorradoresLocales();
    try {
      await createClient().auth.signOut({ scope: "local" });
    } finally {
      // Con la sesión cerrada, /ingresar vuelve a mostrar el formulario conservando el destino.
      const destino = next ? `/ingresar?next=${encodeURIComponent(next)}` : "/ingresar";
      router.replace(destino);
      router.refresh();
    }
  };

  return (
    <TarjetaAuth titulo="Esta cuenta no es de pasajero">
      <div className={estilos.estado}>
        <span className="s-icono s-icono--sol">
          <Buildings aria-hidden />
        </span>
        <p>
          {correo ? (
            <>
              Entraste con <strong>{correo}</strong>, una cuenta del panel. Para comprar boletos o enviar encomiendas
              usa una cuenta de pasajero.
            </>
          ) : (
            "Para comprar boletos o enviar encomiendas usa una cuenta de pasajero."
          )}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Link href="/ingresar" className={buttonVariants({ size: "lg", className: "w-full" })}>
          Ir a mi panel
        </Link>
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={cerrar}
          disabled={saliendo}
          aria-busy={saliendo || undefined}
        >
          {saliendo && <Spinner size="sm" aria-hidden />}
          Cerrar sesión
        </Button>
      </div>
    </TarjetaAuth>
  );
}
