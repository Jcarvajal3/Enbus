import { NextResponse } from "next/server";
import { resolverOrigenPublico } from "@/lib/auth/origen-publico";
import { RUTAS_PASAJERO, urlIngresar } from "@/lib/pasajero/rutas";
import { createAdminClient, createClient } from "@/lib/supabase/server";

/**
 * Sanitize the `next` redirect param to prevent open redirect attacks.
 * Only internal absolute paths are allowed (must start with `/` but NOT `//`).
 */
function sanitizeNext(raw: string | null, fallback: string): string {
  if (!raw) return fallback;
  // Solo rutas del panel de cooperativas. Los navegadores tratan la barra invertida como "/".
  if (raw.includes("\\") || raw.startsWith("//")) return fallback;
  if (raw === "/cooperativas" || raw.startsWith("/cooperativas/")) return raw;
  return fallback;
}

export async function GET(request: Request) {
  const { searchParams, origin: requestOrigin } = new URL(request.url);
  const origin = resolverOrigenPublico(request, requestOrigin);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");

  // Enlaces de recuperación enviados antes del login único: la contraseña nueva se
  // elige ahora en /restablecer-clave (la de todas las cuentas).
  if (rawNext?.startsWith("/cooperativas/restablecer")) {
    if (code) {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${origin}${RUTAS_PASAJERO.restablecerClave}`);
      }
    }
    return NextResponse.redirect(`${origin}${RUTAS_PASAJERO.recuperarClave}?error=enlace`);
  }

  // Google desde el registro de cooperativas (aquí se asigna el rol de administrador).
  // Un login con Google que empezó en el login viejo del panel sigue en /ingresar.
  const esRegistro = rawNext?.startsWith("/cooperativas/registro") ?? false;
  const falloOAuthUrl = `${origin}${esRegistro ? "/cooperativas/registro?error=google" : `${RUTAS_PASAJERO.ingresar}?error=google`}`;

  if (!code) {
    return NextResponse.redirect(falloOAuthUrl);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    return NextResponse.redirect(falloOAuthUrl);
  }

  if (!esRegistro) return NextResponse.redirect(`${origin}${urlIngresar(rawNext)}`);

  const admin = createAdminClient();
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("role, cooperativa_id, eliminada_at")
    .eq("id", data.session.user.id)
    .maybeSingle();

  if (profileError) {
    console.error("[cooperativas/auth/callback] perfil:", profileError);
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(falloOAuthUrl);
  }

  if (profile?.eliminada_at) {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(`${origin}${RUTAS_PASAJERO.ingresar}?motivo=sin-acceso`);
  }

  if (profile?.role === "super_admin") {
    return NextResponse.redirect(`${origin}/admin/dashboard`);
  }

  if ((profile?.role === "admin_cooperativa" || profile?.role === "taquillero") && profile?.cooperativa_id) {
    const candidato = sanitizeNext(rawNext, "/cooperativas/dashboard");
    const destino =
      candidato.startsWith("/cooperativas/registro") ||
      candidato.startsWith("/cooperativas/auth")
        ? "/cooperativas/dashboard"
        : candidato;
    return NextResponse.redirect(`${origin}${destino}`);
  }

  if (esRegistro || profile?.role === "admin_cooperativa") {
    if (!profile) {
      const { error: upsertError } = await admin.from("profiles").upsert({
        id: data.session.user.id,
        role: "admin_cooperativa",
        cooperativa_id: null,
        nombre_completo: (data.session.user.user_metadata?.full_name as string | undefined)?.trim() || "Administrador",
        telefono: `PENDIENTE-${data.session.user.id}`,
        cedula_rif: `PENDIENTE-${data.session.user.id}`,
      });
      if (upsertError) {
        console.error("[cooperativas/auth/callback] upsert perfil:", upsertError);
        await supabase.auth.signOut({ scope: "local" });
        return NextResponse.redirect(falloOAuthUrl);
      }
    } else if (profile.role !== "admin_cooperativa") {
      const { error: updateError } = await admin
        .from("profiles")
        .update({ role: "admin_cooperativa" })
        .eq("id", data.session.user.id);
      if (updateError) {
        console.error("[cooperativas/auth/callback] update perfil:", updateError);
        await supabase.auth.signOut({ scope: "local" });
        return NextResponse.redirect(falloOAuthUrl);
      }
    }
    return NextResponse.redirect(`${origin}/cooperativas/registro`);
  }

  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(`${origin}${RUTAS_PASAJERO.ingresar}?motivo=sin-acceso`);
}
