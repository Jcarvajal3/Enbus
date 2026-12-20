"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowClockwiseIcon, WarningCircleIcon } from "@phosphor-icons/react";

import { RUTAS_PASAJERO } from "@/lib/pasajero/rutas";
import s from "@/components/pasajero/compra-boleto/compra.module.css";

export default function ErrorCompraPaquete({
  error,
  unstable_retry,
  reset,
}: {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset: () => void;
}) {
  const [reintentando, setReintentando] = useState(false);

  useEffect(() => {
    console.error("[ComprarPaquete]", error);
  }, [error]);

  const reintentar = () => {
    setReintentando(true);
    (unstable_retry ?? reset)();
    window.setTimeout(() => setReintentando(false), 4000);
  };

  return (
    <div className="s-marco">
      <section className={s.vacio} role="alert" aria-labelledby="error-compra-paquete-titulo">
        <span className="s-icono s-icono--coral" aria-hidden>
          <WarningCircleIcon weight="bold" />
        </span>
        <h1 id="error-compra-paquete-titulo">No pudimos preparar tu reserva</h1>
        <p>
          {error.digest ? (
            <>
              Si sigue pasando, avísanos con este código: <strong className="s-num">{error.digest}</strong>
            </>
          ) : (
            "Reintenta en unos segundos."
          )}
        </p>
        <div className={s.vacioAcciones}>
          <button
            type="button"
            className="s-boton s-boton--sol s-boton--lg"
            onClick={reintentar}
            disabled={reintentando}
            aria-busy={reintentando || undefined}
          >
            <ArrowClockwiseIcon aria-hidden weight="bold" />
            Reintentar
          </button>
          <Link href={RUTAS_PASAJERO.misPaquetes} className="s-boton s-boton--claro s-boton--lg">
            Ver mis paquetes
          </Link>
        </div>
      </section>
    </div>
  );
}
