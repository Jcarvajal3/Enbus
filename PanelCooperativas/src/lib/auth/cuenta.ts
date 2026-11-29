import "server-only";

import { createClient } from "@/lib/supabase/server";

export type CuentaActual =
  | { estado: "sin_sesion" }
  /** Sesión válida, pero sin perfil legible o con la cuenta eliminada. */
  | { estado: "sin_perfil"; email: string | null }
  | { estado: "ok"; email: string | null; rol: string; cooperativaId: string | null };

/**
 * Sesión verificada (firma del JWT) y lo mínimo del perfil para decidir adónde entra
 * la cuenta en /ingresar. No autoriza nada: eso lo hacen los layouts y las RPC.
 */
export async function leerCuentaActual(): Promise<CuentaActual> {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const claims = claimsError ? null : claimsData?.claims;
  const id = claims?.sub;
  if (typeof id !== "string" || !id) return { estado: "sin_sesion" };
  const email = typeof claims?.email === "string" ? claims.email : null;

  const { data: perfil, error } = await supabase
    .from("profiles")
    .select("role, cooperativa_id, eliminada_at")
    .eq("id", id)
    .maybeSingle();

  if (error) console.error("[leerCuentaActual] No se pudo leer el perfil:", error.code, error.message);
  if (error || !perfil || perfil.eliminada_at || typeof perfil.role !== "string") {
    return { estado: "sin_perfil", email };
  }
  return { estado: "ok", email, rol: perfil.role, cooperativaId: perfil.cooperativa_id ?? null };
}
