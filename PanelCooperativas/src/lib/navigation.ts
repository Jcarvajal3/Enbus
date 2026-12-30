import {
  ChartBar, Package, Ticket, TruckTrailer,
  MapTrifold, Users, Gear, CalendarBlank,
  DownloadSimple, Handshake, Receipt, ArrowCounterClockwise, Printer,
  Bus, QrCode, UserCheck, Buildings, CurrencyDollar,
  SuitcaseRolling, CalendarCheck, Tag,
} from "@phosphor-icons/react/dist/ssr";
// Iconos de la entrada SSR: este módulo lo importan el proxy y los Server Components,
// donde la entrada normal (con React context) no se puede evaluar.
import type { Icon } from "@phosphor-icons/react";
import {
  ETIQUETA_TIPO_ALIADO_CORTO,
  MODULOS_POR_DEFECTO,
  esSoloAgencia,
  tieneModulo,
  type ModuloAliado,
  type TipoAliado,
} from "@/lib/aliados";

// ─── Mapa del panel de cooperativas (Amanecer, §2) ───────────────────────────
// Una sola fuente para el menú, la miga de la barra superior, la pestaña del
// navegador y los iconos de cada sección. El nombre de una sección es el mismo
// en el menú, la miga, el H1 y el <title> ("<Sección> · EnBus"), con una excepción
// declarada con `tituloPagina`.

export type RolPanel = "admin_cooperativa" | "taquillero";

/** Inicio del panel para ambos roles (PN-04): login, invitación, 404, error y `/cooperativas`. */
export const INICIO = "/cooperativas/dashboard";

/** Claves de `fn_bandeja_cooperativa()` que se cuentan en el menú. */
export type ClaveContador =
  | "pagos_por_verificar"
  | "reembolsos_por_devolver"
  | "encomiendas_en_camino"
  | "encomiendas_por_vencer";

export type NavItem = {
  /** Texto del menú y de la miga; también el H1 y la pestaña salvo que haya `tituloPagina`. */
  title: string;
  /** Solo si el H1 y la pestaña del navegador deben decir otra cosa que el menú. */
  tituloPagina?: string;
  href: string;
  icon: Icon;
  roles: RolPanel[];
  /** Módulo requerido para ver este ítem (omitido = transversal). */
  modulo?: ModuloAliado;
  contador?: ClaveContador;
  tonoContador?: "neutro" | "aviso";
};

/**
 * Bloque del menú. `directo`: enlace suelto (un solo ítem, sin plegar y sin grupo en la miga).
 * Si no, grupo plegable con su icono; la miga muestra "Grupo › Sección".
 */
export type NavGrupo = {
  id: string;
  titulo: string;
  icon: Icon;
  directo?: boolean;
  /** Módulo requerido para mostrar el grupo (omitido = transversal). */
  modulo?: ModuloAliado;
  items: NavItem[];
};

/** Un icono por sección, repetido en todo lo que lleve a ella y no usado para otra cosa. */
export const ICONO_SECCION = {
  resumen: ChartBar,
  taquillaBoletos: Ticket,
  taquillaEncomiendas: Package,
  pagos: Receipt,
  reembolsos: ArrowCounterClockwise,
  despacho: TruckTrailer,
  recepcion: DownloadSimple,
  entrega: Handshake,
  viajes: CalendarBlank,
  rutas: MapTrifold,
  empleados: Users,
  configuracion: Gear,
  cooperativa: Buildings,
  impresora: Printer,
  unidad: Bus,
  escanear: QrCode,
  embarque: UserCheck,
  buses: Bus,
  tarifas: CurrencyDollar,
  paquetes: SuitcaseRolling,
  reservasPaquetes: CalendarCheck,
  venderPaquete: Tag,
} satisfies Record<string, Icon>;

const AMBOS: RolPanel[] = ["admin_cooperativa", "taquillero"];
const ADMIN: RolPanel[] = ["admin_cooperativa"];

const ITEM_PAGOS_POR_VERIFICAR: NavItem = {
  title: "Pagos por verificar",
  href: "/cooperativas/pagos",
  icon: ICONO_SECCION.pagos,
  roles: AMBOS,
  contador: "pagos_por_verificar",
};

/**
 * Menú del panel por bloques: Resumen y grupos plegables según rol y módulos del aliado.
 * Un grupo sin ítems visibles para el contexto no se muestra.
 */
export const NAV_GRUPOS: NavGrupo[] = [
  {
    id: "resumen",
    titulo: "Resumen",
    icon: ChartBar,
    directo: true,
    items: [{ title: "Resumen", href: "/cooperativas/dashboard", icon: ICONO_SECCION.resumen, roles: AMBOS }],
  },
  {
    id: "boletos",
    titulo: "Boletos",
    icon: Ticket,
    modulo: "boletos_bus",
    items: [
      { title: "Taquilla de boletos", href: "/cooperativas/taquilla/boletos", icon: ICONO_SECCION.taquillaBoletos, roles: AMBOS, modulo: "boletos_bus" },
      ITEM_PAGOS_POR_VERIFICAR,
      { title: "Embarque", href: "/cooperativas/embarque", icon: ICONO_SECCION.embarque, roles: AMBOS, modulo: "boletos_bus" },
      { title: "Viajes", href: "/cooperativas/viajes", icon: ICONO_SECCION.viajes, roles: AMBOS, modulo: "boletos_bus" },
    ],
  },
  {
    id: "encomiendas",
    titulo: "Encomiendas",
    icon: Package,
    modulo: "encomiendas",
    items: [
      { title: "Taquilla de encomiendas", href: "/cooperativas/taquilla/encomiendas", icon: ICONO_SECCION.taquillaEncomiendas, roles: AMBOS, modulo: "encomiendas" },
      { title: "Despacho", href: "/cooperativas/despacho", icon: ICONO_SECCION.despacho, roles: AMBOS, modulo: "encomiendas" },
      { title: "Recepción en destino", href: "/cooperativas/recepcion-destino", icon: ICONO_SECCION.recepcion, roles: AMBOS, modulo: "encomiendas", contador: "encomiendas_en_camino" },
      { title: "Entrega", href: "/cooperativas/entrega", icon: ICONO_SECCION.entrega, roles: AMBOS, modulo: "encomiendas", contador: "encomiendas_por_vencer", tonoContador: "aviso" },
      // Las tarifas son solo de encomiendas (el pasaje se fija en cada ruta).
      { title: "Tarifas", href: "/cooperativas/tarifas", icon: ICONO_SECCION.tarifas, roles: ADMIN, modulo: "encomiendas" },
    ],
  },
  {
    id: "paquetes",
    titulo: "Paquetes",
    icon: ICONO_SECCION.paquetes,
    modulo: "paquetes_turisticos",
    items: [
      { title: "Paquetes", href: "/cooperativas/paquetes", icon: ICONO_SECCION.paquetes, roles: AMBOS, modulo: "paquetes_turisticos" },
      { title: "Reservas", href: "/cooperativas/reservas-paquetes", icon: ICONO_SECCION.reservasPaquetes, roles: AMBOS, modulo: "paquetes_turisticos" },
    ],
  },
  {
    id: "configuracion",
    titulo: "Configuración",
    icon: Gear,
    items: [
      { title: "Buses", href: "/cooperativas/buses", icon: ICONO_SECCION.buses, roles: ADMIN, modulo: "boletos_bus" },
      { title: "Rutas", href: "/cooperativas/rutas", icon: ICONO_SECCION.rutas, roles: ADMIN, modulo: "boletos_bus" },
      { title: "Empleados", href: "/cooperativas/empleados", icon: ICONO_SECCION.empleados, roles: ADMIN },
      // Abarca boletos, encomiendas y reservas de paquetes.
      { title: "Reembolsos", href: "/cooperativas/reembolsos", icon: ICONO_SECCION.reembolsos, roles: AMBOS, contador: "reembolsos_por_devolver" },
      // En el menú muestra el tipo corto de aliado ("Cooperativa" / "Agencia" / "Posada");
      // la página sigue titulándose "Configuración" en su H1 y en la pestaña del navegador.
      { title: "Cooperativa", tituloPagina: "Configuración", href: "/cooperativas/configuracion", icon: ICONO_SECCION.cooperativa, roles: ADMIN },
      { title: "Impresora y lector", href: "/cooperativas/hardware", icon: ICONO_SECCION.impresora, roles: AMBOS, modulo: "boletos_bus" },
    ],
  },
];

/**
 * Grupos del menú visibles para el rol, los módulos habilitados y el tipo de aliado.
 * - Un grupo o ítem sin `modulo` es transversal.
 * - Si el aliado no tiene `boletos_bus` pero sí `paquetes_turisticos`, `Pagos por verificar`
 *   se incluye dentro del grupo `Paquetes`.
 * - El ítem `/cooperativas/configuracion` adapta su etiqueta al tipo corto de aliado.
 */
export function navParaContexto(
  rol: RolPanel,
  modulos: readonly ModuloAliado[] | null | undefined,
  tipo?: TipoAliado
): NavGrupo[] {
  const mods = modulos ?? MODULOS_POR_DEFECTO[tipo ?? "COOPERATIVA"];
  const tieneBoletos = tieneModulo(mods, "boletos_bus");
  const tienePaquetes = tieneModulo(mods, "paquetes_turisticos");
  const etiquetaAliado = ETIQUETA_TIPO_ALIADO_CORTO[tipo ?? "COOPERATIVA"];

  // Agencias de viajes (solo paquetes turísticos): arquitectura plana para que las
  // 4 tareas operativas diarias estén a 1 clic en escritorio y 1 toque en móvil.
  if (esSoloAgencia(mods)) {
    const todosGestion: NavItem[] = [
      {
        title: "Reembolsos",
        href: "/cooperativas/reembolsos",
        icon: ICONO_SECCION.reembolsos,
        roles: AMBOS,
        contador: "reembolsos_por_devolver",
      },
      {
        title: "Empleados",
        href: "/cooperativas/empleados",
        icon: ICONO_SECCION.empleados,
        roles: ADMIN,
      },
      {
        title: etiquetaAliado,
        tituloPagina: "Configuración",
        href: "/cooperativas/configuracion",
        icon: ICONO_SECCION.cooperativa,
        roles: ADMIN,
      },
    ];
    const gestionItems = todosGestion.filter((i) => i.roles.includes(rol));

    const gruposAgencia: NavGrupo[] = [
      {
        id: "resumen",
        titulo: "Resumen",
        icon: ICONO_SECCION.resumen,
        directo: true,
        items: [{ title: "Resumen", href: "/cooperativas/dashboard", icon: ICONO_SECCION.resumen, roles: AMBOS }],
      },
      {
        id: "reservas",
        titulo: "Reservas",
        icon: ICONO_SECCION.reservasPaquetes,
        directo: true,
        modulo: "paquetes_turisticos",
        items: [
          {
            title: "Reservas",
            href: "/cooperativas/reservas-paquetes",
            icon: ICONO_SECCION.reservasPaquetes,
            roles: AMBOS,
            modulo: "paquetes_turisticos",
          },
        ],
      },
      {
        id: "paquetes",
        titulo: "Paquetes",
        icon: ICONO_SECCION.paquetes,
        directo: true,
        modulo: "paquetes_turisticos",
        items: [
          {
            title: "Paquetes",
            href: "/cooperativas/paquetes",
            icon: ICONO_SECCION.paquetes,
            roles: AMBOS,
            modulo: "paquetes_turisticos",
          },
        ],
      },
      {
        id: "pagos",
        titulo: "Pagos",
        icon: ICONO_SECCION.pagos,
        directo: true,
        items: [
          {
            ...ITEM_PAGOS_POR_VERIFICAR,
            title: "Pagos",
            tituloPagina: "Pagos por verificar",
          },
        ],
      },
    ];

    if (gestionItems.length > 0) {
      gruposAgencia.push({
        id: "configuracion",
        titulo: "Gestión",
        icon: Gear,
        items: gestionItems,
      });
    }

    return gruposAgencia;
  }

  return NAV_GRUPOS.filter((g) => !g.modulo || tieneModulo(mods, g.modulo))
    .map((g) => {
      let items = g.items
        .filter((i) => i.roles.includes(rol) && (!i.modulo || tieneModulo(mods, i.modulo)))
        .map((i) =>
          i.href === "/cooperativas/configuracion"
            ? { ...i, title: etiquetaAliado }
            : i
        );

      if (g.id === "paquetes" && !tieneBoletos && tienePaquetes && ITEM_PAGOS_POR_VERIFICAR.roles.includes(rol)) {
        items = [...items, ITEM_PAGOS_POR_VERIFICAR];
      }

      return { ...g, items };
    })
    .filter((g) => g.items.length > 0);
}

/** Grupos del menú visibles para el rol de una cooperativa estándar (wrapper retrocompatible). */
export function navParaRol(rol: RolPanel): NavGrupo[] {
  return navParaContexto(rol, MODULOS_POR_DEFECTO.COOPERATIVA, "COOPERATIVA");
}

/** true si `pathname` está dentro de la sección `href` (la sección y sus subrutas). */
export function esRutaActiva(pathname: string, href: string): boolean {
  const base = href.split("?")[0];
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * Sección (y su grupo) a la que pertenece `pathname`, o null fuera del menú.
 * Un enlace directo no tiene grupo. Si se pasan `grupos` filtrados por contexto,
 * la miga refleja el grupo y las etiquetas del aliado actual.
 */
export function seccionDe(
  pathname: string,
  grupos: NavGrupo[] = NAV_GRUPOS
): { grupo?: string; item: NavItem } | null {
  for (const g of grupos) {
    const item = g.items.find((i) => esRutaActiva(pathname, i.href));
    if (item) return { grupo: g.directo ? undefined : g.titulo, item };
  }
  if (grupos !== NAV_GRUPOS) {
    for (const g of NAV_GRUPOS) {
      const item = g.items.find((i) => esRutaActiva(pathname, i.href));
      if (item) return { grupo: g.directo ? undefined : g.titulo, item };
    }
  }
  return null;
}

/** Nombre de la sección con ese `href` (para `metadata.title` de su layout: "<Sección> · EnBus"). */
export function tituloSeccion(href: string): string {
  const item = NAV_GRUPOS.flatMap((g) => g.items).find((i) => i.href === href);
  if (!item) throw new Error(`Sección desconocida: ${href}`);
  return item.tituloPagina ?? item.title;
}
