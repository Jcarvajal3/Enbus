// ─── Rutas del área del pasajero (sitio público) ─────────────────────────────
// Única fuente de las URL del pasajero: portada, búsqueda, compra, encomiendas y cuenta.
// Plan: Specs/05_Web_Landing_Page/Compra_Web_Pasajero.md

export const RUTAS_PASAJERO = {
  inicio: "/",
  viajes: "/viajes",
  paquetes: "/paquetes",
  enviar: "/enviar",
  ingresar: "/ingresar",
  crearCuenta: "/crear-cuenta",
  recuperarClave: "/recuperar-clave",
  restablecerClave: "/restablecer-clave",
  authCallback: "/auth/callback",
  cuenta: "/cuenta",
  misBoletos: "/cuenta/boletos",
  misEncomiendas: "/cuenta/encomiendas",
  misPaquetes: "/cuenta/paquetes",
  configuracion: "/cuenta/configuracion",
} as const;

/** Prefijos que exigen sesión de pasajero (el proxy redirige a /ingresar?next=…). */
export const PREFIJOS_CON_SESION = ["/cuenta", "/comprar/paquete"] as const;

function conQuery(base: string, params: Record<string, string | number | null | undefined>) {
  const q = new URLSearchParams();
  for (const [clave, valor] of Object.entries(params)) {
    if (valor !== null && valor !== undefined && valor !== "") q.set(clave, String(valor));
  }
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** `/viajes?origen=&destino=&fecha=` (fecha `YYYY-MM-DD` en America/Caracas). */
export function urlViajes(p: { origen?: string | null; destino?: string | null; fecha?: string | null }) {
  return conQuery(RUTAS_PASAJERO.viajes, { origen: p.origen, destino: p.destino, fecha: p.fecha });
}

/** Compra de boletos de un viaje, opcionalmente en un paso y con asientos preseleccionados. */
export function urlComprarBoleto(
  viajeId: string,
  paso?: "asientos" | "pasajeros" | "cuenta" | "pago" | "listo",
  opciones?: { asientos?: readonly string[] }
) {
  const asientos = opciones?.asientos?.length ? opciones.asientos.join(",") : null;
  return conQuery(`/comprar/boleto/${encodeURIComponent(viajeId)}`, { paso, asientos });
}

/** `/enviar?origen=&destino=&peso=` */
export function urlEnviar(p: { origen?: string | null; destino?: string | null; peso?: number | string | null } = {}) {
  return conQuery(RUTAS_PASAJERO.enviar, { origen: p.origen, destino: p.destino, peso: p.peso });
}

export function urlBoleto(id: string) {
  return `${RUTAS_PASAJERO.misBoletos}/${encodeURIComponent(id)}`;
}

export function urlEncomienda(id: string) {
  return `${RUTAS_PASAJERO.misEncomiendas}/${encodeURIComponent(id)}`;
}

/** `/paquetes?destino=&tipo=&fecha=&orden=` (fecha `YYYY-MM-DD` en America/Caracas). */
export function urlPaquetes(
  p: { destino?: string | null; tipo?: string | null; fecha?: string | null; orden?: string | null } = {}
) {
  return conQuery(RUTAS_PASAJERO.paquetes, {
    destino: p.destino,
    tipo: p.tipo,
    fecha: p.fecha,
    orden: p.orden,
  });
}

/** Detalle público de un paquete turístico. */
export function urlPaquete(slug: string) {
  return `${RUTAS_PASAJERO.paquetes}/${encodeURIComponent(slug)}`;
}

/** Flujo de compra/reserva de una salida específica de un paquete. */
export function urlComprarPaquete(salidaId: string, personas?: number | null) {
  return conQuery(`/comprar/paquete/${encodeURIComponent(salidaId)}`, {
    personas: typeof personas === "number" && Number.isFinite(personas) && personas > 0 ? Math.trunc(personas) : null,
  });
}

/** Detalle de una reserva de paquete del pasajero autenticado. */
export function urlReservaPaquete(id: string) {
  return `${RUTAS_PASAJERO.misPaquetes}/${encodeURIComponent(id)}`;
}

/**
 * `next` si es una ruta interna de este sitio (relativa, sin protocolo ni `//`), de
 * cualquier zona: pasajero, panel o admin. Quien la use decide si sirve para la cuenta
 * (`destinoAlIngresar` en lib/auth/destino).
 */
export function rutaInterna(next: string | null | undefined): string | null {
  if (!next || next.length > 2048 || !next.startsWith("/") || next.startsWith("//")) return null;
  // Tab, salto de línea y otros controles los quita el parser de URL ("/\t/evil.com" → "//evil.com").
  if (/[\u0000-\u001f\u007f\\]/.test(next)) return null;
  try {
    if (new URL(next, "http://enbus.local").origin !== "http://enbus.local") return null;
  } catch {
    return null;
  }
  return next;
}

/**
 * true si `next` es una ruta interna segura del sitio del pasajero: relativa, sin
 * protocolo ni `//`, y fuera del panel (/cooperativas/…) y del admin.
 */
export function nextSeguro(next: string | null | undefined): string | null {
  const segura = rutaInterna(next);
  if (!segura) return null;
  const ruta = segura.split(/[?#]/)[0];
  if (ruta.startsWith("/admin") || (ruta.startsWith("/cooperativas/") && ruta !== "/cooperativas/")) return null;
  return segura;
}

/**
 * `/ingresar?next=…`: el login único de pasajeros, cooperativas y admin. `next` puede ser
 * de cualquier zona; /ingresar solo lo sigue si es de la zona de la cuenta que entra.
 */
export function urlIngresar(next?: string | null) {
  return conQuery(RUTAS_PASAJERO.ingresar, { next: rutaInterna(next) });
}

export function urlCrearCuenta(next?: string | null) {
  return conQuery(RUTAS_PASAJERO.crearCuenta, { next: nextSeguro(next) });
}
