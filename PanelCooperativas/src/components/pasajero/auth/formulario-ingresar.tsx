"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { WarningCircle } from "@phosphor-icons/react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Spinner } from "@/components/ui/spinner";
import { humanizeError, MSG } from "@/lib/errores";
import { RUTAS_PASAJERO, urlCrearCuenta, urlIngresar } from "@/lib/pasajero/rutas";
import { RUTAS_PANEL } from "@/lib/sitio/urls";
import { createClient } from "@/lib/supabase/client";
import { BotonGoogle } from "./boton-google";
import { TarjetaAuth } from "./tarjeta-auth";
import { CLASE_CAMPO_AUTH, correoValido, CORREO_ERROR } from "./utils";

export type AvisoIngreso = "enlace" | "google" | "sin-acceso" | "sin-cooperativa" | null;

interface Props {
  next: string | null;
  aviso: AvisoIngreso;
  /**
   * Cierra la sesión de este navegador al montar (PN-01): la cuenta no tiene adónde
   * entrar y /ingresar no la redirige, así que no hay bucle. La app móvil sigue abierta.
   */
  cerrarSesion?: boolean;
}

type Mensaje = { titulo: string; detalle?: string };

const AVISOS: Record<Exclude<AvisoIngreso, null>, Mensaje> = {
  enlace: { titulo: "El enlace venció o ya se usó", detalle: "Ingresa con tu contraseña o pide un enlace nuevo." },
  google: { titulo: "No pudiste entrar con Google", detalle: "Intenta de nuevo o usa tu correo y contraseña." },
  "sin-acceso": {
    titulo: "Esta cuenta no tiene acceso",
    detalle:
      "No pudimos abrir tu cuenta. Si trabajas en una cooperativa, entra con la cuenta que te dio; si sigue pasando, pide al administrador que te invite.",
  },
  "sin-cooperativa": {
    titulo: "Tu cuenta no tiene cooperativa",
    detalle: "Pide al administrador de tu cooperativa que te invite.",
  },
};

export function FormularioIngresar({ next, aviso, cerrarSesion = false }: Props) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null);
  const [error, setError] = useState<Mensaje | null>(aviso ? AVISOS[aviso] : null);
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (cerrarSesion) void createClient().auth.signOut({ scope: "local" });
  }, [cerrarSesion]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (cargando) return;
    setError(null);
    const email = correo.trim();
    if (!correoValido(email)) {
      setErrorCorreo(CORREO_ERROR);
      return;
    }
    if (!clave) {
      setError({ titulo: "Falta tu contraseña", detalle: "Escríbela para entrar." });
      return;
    }
    setErrorCorreo(null);
    setCargando(true);
    try {
      const { error: authError } = await createClient().auth.signInWithPassword({ email, password: clave });
      if (authError) {
        const texto = humanizeError(authError, { accion: "iniciar sesión", email });
        setError(
          texto === MSG.credenciales
            ? { titulo: "Correo o contraseña incorrectos", detalle: "Revisa los datos o recupera tu contraseña." }
            : { titulo: "No pudiste entrar", detalle: texto },
        );
        setCargando(false);
        return;
      }
      // Con la sesión abierta, /ingresar (servidor) lleva a cada cuenta a su zona por el rol.
      // Navegación completa: el router del cliente pudo guardar un 307 previo (precarga sin
      // sesión) y debe releer las cookies. No se apaga `cargando`.
      window.location.assign(urlIngresar(next));
    } catch (err) {
      setError({ titulo: "No pudiste entrar", detalle: humanizeError(err, "iniciar sesión") });
      setCargando(false);
    }
  };

  return (
    <TarjetaAuth
      titulo="Ingresa a tu cuenta"
      descripcion="Para viajar, reservar paquetes o entrar al panel de tu agencia o cooperativa."
      pie={
        <div className="flex flex-col gap-2">
          <p>
            ¿No tienes cuenta?{" "}
            <Link href={urlCrearCuenta(next)} className="s-enlace">
              Crea una
            </Link>
          </p>
          <p>
            ¿Tienes una agencia o cooperativa?{" "}
            <Link href={RUTAS_PANEL.registro} className="s-enlace">
              Regístrala
            </Link>
          </p>
        </div>
      }
    >
      <div aria-live="polite">
        {error && (
          <Alert variant="destructive">
            <WarningCircle weight="fill" aria-hidden />
            <AlertTitle>{error.titulo}</AlertTitle>
            {error.detalle && <AlertDescription>{error.detalle}</AlertDescription>}
          </Alert>
        )}
      </div>

      <form onSubmit={enviar} noValidate className="flex flex-col gap-6">
        <FieldGroup className="gap-5">
          <Field data-invalid={errorCorreo ? true : undefined}>
            <FieldLabel htmlFor="ingresar-correo">Correo</FieldLabel>
            <Input
              id="ingresar-correo"
              className={CLASE_CAMPO_AUTH}
              type="email"
              inputMode="email"
              placeholder="Ej. tu@correo.com"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              required
              aria-invalid={errorCorreo ? true : undefined}
              aria-describedby={errorCorreo ? "ingresar-correo-error" : undefined}
              value={correo}
              onChange={(e) => {
                setCorreo(e.target.value);
                setErrorCorreo(null);
              }}
              disabled={cargando}
            />
            {errorCorreo && <FieldError id="ingresar-correo-error">{errorCorreo}</FieldError>}
          </Field>
          <Field>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor="ingresar-clave">Contraseña</FieldLabel>
              <Link href={RUTAS_PASAJERO.recuperarClave} className="s-enlace text-sm">
                ¿La olvidaste?
              </Link>
            </div>
            <PasswordInput
              id="ingresar-clave"
              className={CLASE_CAMPO_AUTH}
              autoComplete="current-password"
              enterKeyHint="done"
              required
              value={clave}
              onChange={(e) => setClave(e.target.value)}
              disabled={cargando}
            />
          </Field>
        </FieldGroup>

        <Button type="submit" size="lg" className="w-full" disabled={cargando} aria-busy={cargando || undefined}>
          {cargando && <Spinner size="sm" aria-hidden />}
          {cargando ? "Entrando…" : "Entrar"}
        </Button>
      </form>

      <BotonGoogle next={next} disabled={cargando} onError={() => setError(AVISOS.google)} />
    </TarjetaAuth>
  );
}
