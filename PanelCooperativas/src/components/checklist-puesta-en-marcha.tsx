// ─── Puesta en marcha (#38, P-15) ────────────────────────────────────────────
// Tarjeta del Resumen con los pasos para empezar a vender (datos de
// fn_checklist_cooperativa). Se oculta cuando todo está listo y la cooperativa
// ya está ACTIVA. Componente de servidor: solo enlaces, sin estado.

import Link from "next/link";
import { ArrowRight, CheckCircle, Circle } from "@phosphor-icons/react/dist/ssr";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Respuesta de `fn_checklist_cooperativa()`. */
export type ChecklistCooperativa = {
  estado: string | null;
  motivo_estado: string | null;
  estado_cambiado_at: string | null;
  sucursales: number;
  metodos_pago: number;
  metodos_digitales: number;
  rutas: number;
  /** Tarifas activas de la cooperativa. */
  tarifas_activas?: number;
  /** Buses activos (desde 20261109000001; ausente si la migración no está aplicada). */
  buses?: number;
  viajes_proximos: number;
  taquilleros: number;
  invitaciones_pendientes: number;
  /** Campos opcionales para agencias de viajes (paquetes turísticos). */
  datos_ok?: boolean;
  datos_completos?: boolean;
  metodos_ok?: boolean;
  paquetes_ok?: boolean;
  paquetes?: number;
  paquetes_publicados?: number;
  salidas_proximas_paquetes?: number;
};

type Paso = { titulo: string; ayuda: string; href: string; hecho: boolean; opcional?: boolean };

function pasos(c: ChecklistCooperativa): Paso[] {
  return [
    {
      titulo: "Crea tu primera sucursal",
      ayuda: "Cada empleado y cada encomienda pertenecen a una sucursal.",
      href: "/cooperativas/configuracion?tab=sucursales",
      hecho: Number(c.sucursales) > 0,
    },
    {
      titulo: "Agrega un método de pago digital",
      ayuda: "Pago Móvil, transferencia o Zelle: así te pagan desde la app.",
      href: "/cooperativas/configuracion?tab=metodos-pago",
      hecho: Number(c.metodos_digitales) > 0,
    },
    {
      titulo: "Crea una ruta con su precio",
      ayuda: "El precio va en USD; el pasajero paga en Bs a la tasa BCV del día.",
      href: "/cooperativas/rutas",
      hecho: Number(c.rutas) > 0,
    },
    {
      titulo: "Configura tus tarifas de encomiendas",
      ayuda: "Precio por kilo, recargo por distancia, peso y medida máxima.",
      href: "/cooperativas/tarifas",
      hecho: typeof c.tarifas_activas !== "number" || c.tarifas_activas > 0,
    },
    {
      titulo: "Registra tus buses",
      ayuda: "Unidad, asientos y chofer: luego solo eliges el bus al programar un viaje.",
      href: "/cooperativas/buses",
      // Sin el dato (función anterior a los buses) no se bloquea la puesta en marcha.
      hecho: typeof c.buses !== "number" || c.buses > 0,
    },
    {
      titulo: "Programa tu primer viaje",
      ayuda: "Sin viajes próximos, la app no muestra tu cooperativa.",
      href: "/cooperativas/viajes",
      hecho: Number(c.viajes_proximos) > 0,
    },
    {
      titulo: "Invita a tus taquilleros",
      ayuda:
        Number(c.invitaciones_pendientes) > 0 && Number(c.taquilleros) === 0
          ? "Tienes invitaciones pendientes: recuérdales crear su cuenta."
          : "Cada uno entra con su propia cuenta.",
      href: "/cooperativas/empleados",
      hecho: Number(c.taquilleros) > 0,
      opcional: true,
    },
  ];
}

function pasosAgencia(c: ChecklistCooperativa, paquetesPublicadosFallback?: number): Paso[] {
  const publicados =
    typeof c.paquetes_publicados === "number"
      ? c.paquetes_publicados
      : typeof c.paquetes === "number"
        ? c.paquetes
        : (paquetesPublicadosFallback ?? 0);
  const datosListos =
    typeof c.datos_ok === "boolean"
      ? c.datos_ok
      : typeof c.datos_completos === "boolean"
        ? c.datos_completos
        : true;
  const metodosListos =
    typeof c.metodos_ok === "boolean" ? c.metodos_ok : Number(c.metodos_digitales) > 0;
  const paquetesListos =
    typeof c.paquetes_ok === "boolean" ? c.paquetes_ok : Number(publicados) > 0;
  return [
    {
      titulo: "Completa los datos de tu agencia",
      ayuda: "Nombre comercial, contacto y dirección visible para tus clientes.",
      href: "/cooperativas/configuracion",
      hecho: datosListos,
    },
    {
      titulo: "Agrega un método de pago digital",
      ayuda: "Pago Móvil, transferencia o Zelle para recibir reservas.",
      href: "/cooperativas/configuracion?tab=metodos-pago",
      hecho: metodosListos,
    },
    {
      titulo: "Publica tu primer paquete turístico",
      ayuda: "Con al menos una salida disponible para que los clientes puedan reservar.",
      href: "/cooperativas/paquetes",
      hecho: paquetesListos,
    },
    {
      titulo: "Invita a tus asesores de ventas",
      ayuda:
        Number(c.invitaciones_pendientes) > 0 && Number(c.taquilleros) === 0
          ? "Tienes invitaciones pendientes: recuérdales crear su cuenta."
          : "Cada uno entra con su propia cuenta.",
      href: "/cooperativas/empleados",
      hecho: Number(c.taquilleros) > 0,
      opcional: true,
    },
  ];
}

export function ChecklistPuestaEnMarcha({
  checklist,
  soloAgencia = false,
  paquetesPublicados,
}: {
  checklist: ChecklistCooperativa;
  soloAgencia?: boolean;
  /** Respaldo si `fn_checklist_cooperativa()` aún no devuelve `paquetes_publicados`. */
  paquetesPublicados?: number;
}) {
  const lista = soloAgencia ? pasosAgencia(checklist, paquetesPublicados) : pasos(checklist);
  const obligatorios = lista.filter((p) => !p.opcional);
  const hechos = obligatorios.filter((p) => p.hecho).length;
  const completo = hechos === obligatorios.length;

  if (completo && checklist.estado === "ACTIVA") return null;

  return (
    <Card id="puesta-en-marcha" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>
          Puesta en marcha ({hechos}/{obligatorios.length})
        </CardTitle>
        <CardDescription>
          {completo
            ? `Listo para vender. Te avisaremos por correo cuando aprobemos tu ${soloAgencia ? "agencia" : "cooperativa"}.`
            : "Completa estos pasos para empezar a vender."}
        </CardDescription>
        <div
          className="mt-2 h-2 w-full overflow-hidden rounded-full bg-surface-dark"
          role="progressbar"
          aria-label="Pasos completados"
          aria-valuemin={0}
          aria-valuemax={obligatorios.length}
          aria-valuenow={hechos}
        >
          <div
            className="h-full rounded-full bg-primary motion-safe:transition-all"
            style={{ width: `${(hechos / obligatorios.length) * 100}%` }}
          />
        </div>
      </CardHeader>
      <CardContent>
        <ol className="divide-y divide-border overflow-hidden rounded-md bg-surface">
          {lista.map((p) => (
            <li key={p.href}>
              <Link
                href={p.href}
                className="group flex items-center gap-3 p-4 outline-none hover:bg-surface-dark focus-visible:bg-surface-dark focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset motion-safe:transition-colors"
              >
                {p.hecho ? (
                  <CheckCircle className="size-5 shrink-0 text-success-text" weight="fill" aria-hidden />
                ) : (
                  <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[15px] font-medium", p.hecho ? "text-muted-foreground" : "text-foreground")}>
                    {p.titulo}
                    {p.opcional && <span className="font-normal text-muted-foreground"> (opcional)</span>}
                  </span>
                  <span className="block text-[13px] text-muted-foreground">{p.ayuda}</span>
                  <span className="sr-only">{p.hecho ? "Hecho." : "Pendiente."}</span>
                </span>
                {!p.hecho && (
                  <ArrowRight
                    className="size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5"
                    aria-hidden
                  />
                )}
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
