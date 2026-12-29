import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AvisoCuentaPanel } from "@/components/pasajero/auth/aviso-cuenta-panel";
import { FormularioIngresar, type AvisoIngreso } from "@/components/pasajero/auth/formulario-ingresar";
import { leerCuentaActual } from "@/lib/auth/cuenta";
import { destinoAlIngresar } from "@/lib/auth/destino";
import { rutaInterna } from "@/lib/pasajero/rutas";
import { MOTIVO_CUENTA_PANEL } from "@/lib/pasajero/sesion";

export const metadata: Metadata = {
  title: "Ingresar",
  robots: { index: false, follow: false },
};

type Params = Record<string, string | string[] | undefined>;
const primero = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

// ─── Login único ─────────────────────────────────────────────────────────────
// Pasajeros, taquilleros, administradores de cooperativa y el super admin entran aquí.
// Con sesión, la cuenta va a su zona según el rol (lib/auth/destino). Sin bucles (PN-01):
// `?motivo=sin-acceso` (un layout rechazó la sesión) nunca redirige; el formulario
// cierra la sesión en este navegador y lo explica.
//
// `?error=`: "google" (falló Google), "sin-acceso"/"access-denied" (códigos viejos de
// los logins del panel y del admin) y cualquier otro = el enlace del correo venció.

export default async function IngresarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const next = rutaInterna(primero(params.next));
  const motivo = primero(params.motivo);
  const error = primero(params.error);

  if (motivo === "sin-acceso" || error === "sin-acceso" || error === "access-denied") {
    return <FormularioIngresar next={null} aviso="sin-acceso" cerrarSesion />;
  }

  const cuenta = await leerCuentaActual();

  if (cuenta.estado === "sin_perfil") {
    return <FormularioIngresar next={null} aviso="sin-acceso" cerrarSesion />;
  }

  if (cuenta.estado === "ok") {
    // Una cuenta del panel que llegó al área del pasajero: se le explica (y puede ir a su
    // panel o cerrar sesión) en vez de mandarla al panel sin decir nada.
    if (motivo === MOTIVO_CUENTA_PANEL && cuenta.rol !== "user") {
      return <AvisoCuentaPanel correo={cuenta.email} next={next} />;
    }
    const destino = destinoAlIngresar(cuenta, next);
    if (destino) redirect(destino);
    return <FormularioIngresar next={null} aviso="sin-cooperativa" cerrarSesion />;
  }

  const aviso: AvisoIngreso = error === "google" ? "google" : error ? "enlace" : null;
  return <FormularioIngresar next={next} aviso={aviso} />;
}
