// Arma el índice de ciudades con ruta a partir de las filas de `rutas` (sin dependencias del servidor).

import { normalizarCiudad } from "@/lib/ve.generated";
import type { CiudadConRuta, CorredorEnvio, RutasEnvio } from "@/components/pasajero/encomienda/tipos";

type Fila = Record<string, unknown>;

const MAX_CORREDORES_ACTIVOS = 8;

function lugar(ciudad: unknown, estado: unknown): CiudadConRuta | null {
  const c = normalizarCiudad(typeof ciudad === "string" ? ciudad : "");
  const e = normalizarCiudad(typeof estado === "string" ? estado : "");
  return c ? { ciudad: c, estado: e } : null;
}

function cooperativaIdDe(fila: Fila): string | null {
  if (typeof fila.cooperativa_id === "string" && fila.cooperativa_id.trim()) {
    return fila.cooperativa_id.trim();
  }
  const coopRaw = fila.cooperativas;
  const coop = Array.isArray(coopRaw) ? coopRaw[0] : coopRaw;
  if (coop && typeof coop === "object") {
    const id = (coop as Record<string, unknown>).id;
    if (typeof id === "string" && id.trim()) return id.trim();
  }
  return null;
}

export function rutasEnLimpio(filas: Fila[]): RutasEnvio {
  const origenes = new Map<string, CiudadConRuta>();
  const destinos = new Map<string, Map<string, CiudadConRuta>>();
  const corredores = new Map<string, { origen: string; destino: string; cooperativas: Set<string> }>();

  for (let i = 0; i < filas.length; i++) {
    const f = filas[i];
    const o = lugar(f.ciudad_origen, f.estado_origen);
    const d = lugar(f.ciudad_destino, f.estado_destino);
    if (!o || !d || o.ciudad === d.ciudad) continue;
    origenes.set(o.ciudad, o);
    const lista = destinos.get(o.ciudad) ?? new Map<string, CiudadConRuta>();
    lista.set(d.ciudad, d);
    destinos.set(o.ciudad, lista);

    const claveCorredor = `${o.ciudad}|${d.ciudad}`;
    const corredor = corredores.get(claveCorredor) ?? {
      origen: o.ciudad,
      destino: d.ciudad,
      cooperativas: new Set<string>(),
    };
    corredor.cooperativas.add(cooperativaIdDe(f) ?? `__fila_${i}`);
    corredores.set(claveCorredor, corredor);
  }

  const porNombre = (a: CiudadConRuta, b: CiudadConRuta) => a.ciudad.localeCompare(b.ciudad, "es");
  const corredoresActivos: CorredorEnvio[] = [...corredores.values()]
    .map((c) => ({
      origen: c.origen,
      destino: c.destino,
      cooperativas: c.cooperativas.size,
    }))
    .sort(
      (a, b) =>
        b.cooperativas - a.cooperativas ||
        a.origen.localeCompare(b.origen, "es") ||
        a.destino.localeCompare(b.destino, "es")
    )
    .slice(0, MAX_CORREDORES_ACTIVOS);

  return {
    origenes: [...origenes.values()].sort(porNombre),
    destinosPorOrigen: Object.fromEntries(
      [...destinos.entries()].map(([o, lista]) => [o, [...lista.values()].sort(porNombre)])
    ),
    corredoresActivos,
  };
}
