"use client";

import { useState } from "react";
import { GoogleLogo } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { createClient } from "@/lib/supabase/client";
import { urlCallback } from "./utils";
import estilos from "./auth.module.css";

interface Props {
  next: string | null;
  disabled?: boolean;
  /** Se llama si Google no pudo iniciarse (el aviso lo muestra quien lo usa). */
  onError: () => void;
  /** Se llama justo antes de redirigir a Google (p. ej. guardar borrador y permitir salir). */
  onAntes?: () => void;
  texto?: string;
  /** Posición del separador ("o"): arriba por defecto (en /ingresar y /crear-cuenta). */
  separador?: "arriba" | "abajo" | "ninguno";
  textoSeparador?: string;
}

/** "Continuar con Google": OAuth con retorno al callback del pasajero. */
export function BotonGoogle({
  next,
  disabled,
  onError,
  onAntes,
  texto = "Continuar con Google",
  separador = "arriba",
  textoSeparador = "o",
}: Props) {
  const [cargando, setCargando] = useState(false);

  const iniciar = async () => {
    if (cargando || disabled) return;
    setCargando(true);
    try {
      onAntes?.();
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: urlCallback(next) },
      });
      if (error) throw error;
    } catch {
      setCargando(false);
      onError();
    }
  };

  const linea = (
    <div className={estilos.separador} aria-hidden>
      {textoSeparador}
    </div>
  );

  return (
    <>
      {separador === "arriba" && linea}
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="w-full"
        onClick={iniciar}
        disabled={disabled || cargando}
        aria-busy={cargando || undefined}
      >
        {cargando ? <Spinner size="sm" aria-hidden /> : <GoogleLogo aria-hidden />}
        {texto}
      </Button>
      {separador === "abajo" && linea}
    </>
  );
}
