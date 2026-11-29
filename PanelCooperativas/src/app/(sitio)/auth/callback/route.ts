import { NextResponse } from "next/server";
import { resolverOrigenPublico } from "@/lib/auth/origen-publico";
import { rutaInterna, RUTAS_PASAJERO, urlIngresar } from "@/lib/pasajero/rutas";
import { createClient } from "@/lib/supabase/server";

// Callback de Supabase Auth del login único: confirmación de correo, recuperación de
// contraseña y Google, para cualquier cuenta. El registro de cooperativas con Google
// sigue usando /cooperativas/auth/callback (asigna el rol de administrador).

export async function GET(request: Request) {
  const { searchParams, origin: origenSolicitud } = new URL(request.url);
  const origen = resolverOrigenPublico(request, origenSolicitud);
  const code = searchParams.get("code");
  const next = rutaInterna(searchParams.get("next"));
  const esRecuperacion = next?.split(/[?#]/)[0] === RUTAS_PASAJERO.restablecerClave;

  const fallo = (codigo: string) =>
    NextResponse.redirect(`${origen}${esRecuperacion ? RUTAS_PASAJERO.recuperarClave : RUTAS_PASAJERO.ingresar}?error=${codigo}`);

  if (!code) return fallo("enlace");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) return fallo(esRecuperacion ? "enlace" : "google");

  // Un enlace de recuperación solo lleva a elegir la contraseña nueva.
  if (esRecuperacion) return NextResponse.redirect(`${origen}${next}`);

  // /ingresar, ya con la sesión, lleva a la cuenta a su zona por el rol (o explica por
  // qué no puede entrar y cierra la sesión).
  return NextResponse.redirect(`${origen}${urlIngresar(next)}`);
}
