// ─── Login único: adónde va cada cuenta al ingresar ─────────────────────────
// /ingresar es el único login (pasajero, taquilla, administrador de cooperativa y
// super admin). Con la sesión abierta, esta regla decide el destino por el ROL. Los
// layouts y las RPC siguen siendo los que autorizan: esto solo elige la puerta.

import { INICIO_ADMIN } from "@/lib/admin-navigation";
import { INICIO } from "@/lib/navigation";
import { rutaInterna, RUTAS_PASAJERO } from "@/lib/pasajero/rutas";

export type CuentaAcceso = { rol: string; cooperativaId: string | null };

/** Pantallas de acceso: nunca son destino de `next` (con sesión, volverían a mandar aquí). */
const PANTALLAS_ACCESO = [
  RUTAS_PASAJERO.ingresar,
  RUTAS_PASAJERO.crearCuenta,
  RUTAS_PASAJERO.recuperarClave,
  RUTAS_PASAJERO.restablecerClave,
  RUTAS_PASAJERO.authCallback,
  "/cooperativas/registro",
  "/cooperativas/invite",
  "/cooperativas/auth",
  "/cooperativas/login",
  "/cooperativas/recuperar",
  "/cooperativas/restablecer",
  "/admin/login",
  "/admin/auth",
];

type Zona = "pasajero" | "panel" | "admin";

function dentroDe(ruta: string, base: string) {
  return ruta === base || ruta.startsWith(`${base}/`);
}

function zonaDe(ruta: string): Zona {
  if (dentroDe(ruta, "/admin")) return "admin";
  // "/cooperativas" exacto es la página pública para captar cooperativas.
  if (ruta.startsWith("/cooperativas/") && ruta !== "/cooperativas/") return "panel";
  return "pasajero";
}

/** `next` si es una ruta interna de la zona pedida y no es una pantalla de acceso. */
function nextDeZona(next: string | null | undefined, zona: Zona): string | null {
  const segura = rutaInterna(next);
  if (!segura) return null;
  const ruta = segura.split(/[?#]/)[0];
  if (zonaDe(ruta) !== zona || PANTALLAS_ACCESO.some((p) => dentroDe(ruta, p))) return null;
  return segura;
}

/**
 * Destino de una cuenta con sesión: `next` si es de su zona, si no el inicio de su rol.
 * null = la cuenta no tiene adónde entrar (taquillero sin cooperativa, rol desconocido):
 * /ingresar cierra la sesión y lo explica.
 */
export function destinoAlIngresar(cuenta: CuentaAcceso, next?: string | null): string | null {
  switch (cuenta.rol) {
    case "user":
      return nextDeZona(next, "pasajero") ?? RUTAS_PASAJERO.cuenta;
    case "super_admin":
      return nextDeZona(next, "admin") ?? INICIO_ADMIN;
    case "admin_cooperativa":
      // Sin cooperativa todavía: termina el registro (paso 2).
      return cuenta.cooperativaId ? (nextDeZona(next, "panel") ?? INICIO) : "/cooperativas/registro";
    case "taquillero":
      return cuenta.cooperativaId ? (nextDeZona(next, "panel") ?? INICIO) : null;
    default:
      return null;
  }
}
