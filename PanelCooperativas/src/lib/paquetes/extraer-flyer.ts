// ─── Extracción y normalización de datos de paquetes desde flyer o texto ─────
// Convierte la salida de IA (Gemini / OpenAI) o un texto promocional pegado por
// la agencia en campos 100 % compatibles con el esquema de `paquetes` y
// `paquete_salidas` de EnBus.

import { ciudadVE, normalizarCiudad } from "@/lib/ciudades";
import { CIUDADES_POR_ESTADO, ESTADOS_VENEZUELA } from "@/lib/data/venezuela";
import { hoyVE } from "@/lib/fechas";
import { calcularFechaFin, limpiarListaTextos } from "@/lib/paquetes/validacion";
import {
  LIMITES_PAQUETE,
  normalizarItinerario,
  type ItemItinerario,
  type TipoDuracionPaquete,
} from "@/lib/types/paquetes";
import { ESTADOS_VE } from "@/lib/ve.generated";

export interface SalidaSugeridaFlyer {
  fecha_inicio: string;
  fecha_fin: string;
  hora_salida: string | null;
  cupos_totales: number;
  notas: string | null;
}

export interface DatosPaqueteExtraidos {
  titulo: string | null;
  estado_destino: string | null;
  ciudad_destino: string | null;
  ciudad_salida: string | null;
  punto_encuentro: string | null;
  tipo_duracion: TipoDuracionPaquete | null;
  duracion_dias: number | null;
  duracion_noches: number | null;
  precio_usd: number | null;
  descripcion_corta: string | null;
  descripcion: string | null;
  incluye: string[];
  no_incluye: string[];
  itinerario: ItemItinerario[];
  recomendaciones: string | null;
  politica_cancelacion: string | null;
  salida_sugerida: SalidaSugeridaFlyer | null;
  campos_detectados: string[];
  fuente: "ia" | "texto_local";
}

/** Destinos turísticos frecuentes en Venezuela para selección en 1 clic. */
export const DESTINOS_RAPIDOS_VE: ReadonlyArray<{
  etiqueta: string;
  estado: string;
  ciudad: string;
}> = [
  { etiqueta: "Chichiriviche / Morrocoy", estado: "falcon", ciudad: "chichiriviche" },
  { etiqueta: "Tucacas", estado: "falcon", ciudad: "tucacas" },
  { etiqueta: "Choroní", estado: "aragua", ciudad: "choroni" },
  { etiqueta: "Mérida", estado: "merida", ciudad: "merida" },
  { etiqueta: "Margarita", estado: "nueva_esparta", ciudad: "porlamar" },
  { etiqueta: "Puerto La Cruz / Mochima", estado: "anzoategui", ciudad: "puerto_la_cruz" },
  { etiqueta: "Adícora", estado: "falcon", ciudad: "adicora" },
];

/** Alias turísticos frecuentes que mapean a estado/ciudad del catálogo oficial. */
const ALIAS_DESTINOS_TURISTICOS: ReadonlyArray<{
  patron: RegExp;
  estado: string;
  ciudad: string;
}> = [
  { patron: /\b(chichiriviche|cayo\s+sal|cayo\s+muerto|cayo\s+peraza|cayo\s+pelon|las\s+cuevas|los\s+juanes)\b/i, estado: "falcon", ciudad: "chichiriviche" },
  { patron: /\b(tucacas|cayo\s+sombrero|playuela|boca\s+seca|morrocoy)\b/i, estado: "falcon", ciudad: "chichiriviche" },
  { patron: /\b(adicora|paraguana|cabo\s+san\s+roman)\b/i, estado: "falcon", ciudad: "adicora" },
  { patron: /\b(medanos|coro)\b/i, estado: "falcon", ciudad: "coro" },
  { patron: /\b(choroni|puerto\s+colombia|playa\s+grande|chuao|cepe)\b/i, estado: "aragua", ciudad: "choroni" },
  { patron: /\b(ocumare\s+de\s+la\s+costa|bahia\s+de\s+cata|cata|cuyagua|la\s+cienaga)\b/i, estado: "aragua", ciudad: "ocumare_de_la_costa" },
  { patron: /\b(colonia\s+tovar)\b/i, estado: "aragua", ciudad: "la_victoria" },
  { patron: /\b(margarita|porlamar|playa\s+el\s+agua|parguito|el\s+yaque|isla\s+de\s+coche|coche)\b/i, estado: "nueva_esparta", ciudad: "porlamar" },
  { patron: /\b(pampatar)\b/i, estado: "nueva_esparta", ciudad: "pampatar" },
  { patron: /\b(juan\s+griego)\b/i, estado: "nueva_esparta", ciudad: "juan_griego" },
  { patron: /\b(mochima|puerto\s+la\s+cruz|lecheria|el\s+faro|isla\s+de\s+plata)\b/i, estado: "anzoategui", ciudad: "puerto_la_cruz" },
  { patron: /\b(merida|mukumbari|teleferico|pico\s+espejo|pico\s+bolivar|laguna\s+de\s+mucubaji)\b/i, estado: "merida", ciudad: "merida" },
  { patron: /\b(apartaderos|pico\s+el\s+aguila)\b/i, estado: "merida", ciudad: "apartaderos" },
  { patron: /\b(mucuchies)\b/i, estado: "merida", ciudad: "mucuchies" },
  { patron: /\b(gran\s+sabana|roraima|santa\s+elena)\b/i, estado: "bolivar", ciudad: "santa_elena_de_uairen" },
  { patron: /\b(canaima|salto\s+angel)\b/i, estado: "bolivar", ciudad: "ciudad_bolivar" },
  { patron: /\b(patanemo|isla\s+larga|puerto\s+cabello)\b/i, estado: "carabobo", ciudad: "puerto_cabello" },
  { patron: /\b(higuerote|rio\s+chico|buche|totumo)\b/i, estado: "miranda", ciudad: "rio_chico" },
  { patron: /\b(chuspa|caruao|la\s+sabana|los\s+caracas)\b/i, estado: "la_guaira", ciudad: "chuspa" },
];

const MESES_ES: Record<string, number> = {
  enero: 1, ene: 1,
  febrero: 2, feb: 2,
  marzo: 3, mar: 3,
  abril: 4, abr: 4,
  mayo: 5, may: 5,
  junio: 6, jun: 6,
  julio: 7, jul: 7,
  agosto: 8, ago: 8,
  septiembre: 9, setiembre: 9, sep: 9, sept: 9,
  octubre: 10, oct: 10,
  noviembre: 11, nov: 11,
  diciembre: 12, dic: 12,
};

function quitarTildes(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function recorte(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.replace(/\s+/g, " ").trim();
  return limpio ? limpio.slice(0, max) : null;
}

function recorteMultilinea(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio.slice(0, max) : null;
}

function resolverEstadoYCiudad(
  estadoRaw: string | null | undefined,
  ciudadRaw: string | null | undefined,
  textoContexto = ""
): { estado: string | null; ciudad: string | null } {
  const combinado = quitarTildes([ciudadRaw, estadoRaw, textoContexto].filter(Boolean).join(" "));

  // 1. Si vino ciudad concreta, buscarla primero en el catálogo oficial.
  if (ciudadRaw?.trim()) {
    const porCatalogo = ciudadVE(ciudadRaw.trim(), estadoRaw ?? undefined) ?? ciudadVE(ciudadRaw.trim());
    if (porCatalogo) {
      return { estado: porCatalogo.estado.clave, ciudad: porCatalogo.ciudad.clave };
    }
  }

  // 2. Alias turísticos venezolanos (Chichiriviche, Morrocoy, Choroní, Margarita, etc.).
  for (const alias of ALIAS_DESTINOS_TURISTICOS) {
    if (alias.patron.test(combinado)) {
      if (/\btucacas\b/i.test(combinado) && alias.estado === "falcon") {
        return { estado: "falcon", ciudad: "tucacas" };
      }
      return { estado: alias.estado, ciudad: alias.ciudad };
    }
  }

  // 3. Buscar coincidencia directa con cualquier ciudad del catálogo en el contexto.
  const normContexto = ` ${combinado.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  for (const est of ESTADOS_VE) {
    for (const ciu of est.ciudades) {
      const nombreNorm = quitarTildes(ciu.nombre).toLowerCase();
      if (nombreNorm.length >= 4 && normContexto.includes(` ${nombreNorm} `)) {
        return { estado: est.clave, ciudad: ciu.clave };
      }
    }
  }

  // 4. Solo estado si se pudo resolver.
  if (estadoRaw?.trim()) {
    const normEst = normalizarCiudad(estadoRaw);
    const estEncontrado = ESTADOS_VENEZUELA.find(
      (e) => e.value === normEst || normalizarCiudad(e.label) === normEst
    );
    if (estEncontrado) {
      const ciudades = CIUDADES_POR_ESTADO[estEncontrado.value] ?? [];
      return { estado: estEncontrado.value, ciudad: ciudades[0]?.value ?? null };
    }
  }

  return { estado: null, ciudad: null };
}

function normalizarHoraHHMM(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const limpio = raw.trim().toLowerCase();
  if (!limpio) return null;

  const ampm = /(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?)/i.exec(limpio);
  if (ampm) {
    let h = Number.parseInt(ampm[1], 10);
    const m = ampm[2] ? Number.parseInt(ampm[2], 10) : 0;
    const esPm = ampm[3].toLowerCase().startsWith("p");
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (esPm && h < 12) h += 12;
      if (!esPm && h === 12) h = 0;
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }

  const h24 = /^([01]?\d|2[0-3]):([0-5]\d)(?::\d{2})?$/.exec(limpio);
  if (h24) {
    return `${h24[1].padStart(2, "0")}:${h24[2]}`;
  }
  return null;
}

function fechaIsoValida(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const limpio = v.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limpio)) return null;
  const [y, m, d] = limpio.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return limpio;
}

function aNumeroPositivo(v: unknown): number | null {
  if (typeof v === "number") {
    return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  }
  if (typeof v === "string") {
    const limpio = v.replace(/[^\d.,]/g, "").trim();
    if (!limpio) return null;
    const normalizado =
      limpio.includes(",") && !limpio.includes(".")
        ? limpio.replace(",", ".")
        : limpio.replace(/,/g, "");
    const n = Number(normalizado);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
  }
  return null;
}

function aEntero(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number.parseInt(v.trim(), 10);
  return null;
}

function construirCamposDetectados(d: Omit<DatosPaqueteExtraidos, "campos_detectados" | "fuente">): string[] {
  const lista: string[] = [];
  if (d.titulo) lista.push("Título");
  if (d.estado_destino && d.ciudad_destino) lista.push("Destino");
  if (d.precio_usd) lista.push(`Precio (USD ${d.precio_usd.toFixed(2).replace(".", ",")})`);
  if (d.tipo_duracion) {
    lista.push(
      d.tipo_duracion === "FULL_DAY"
        ? "Full day"
        : `${d.duracion_dias ?? 2} días / ${d.duracion_noches ?? 1} noches`
    );
  }
  if (d.ciudad_salida) lista.push("Ciudad de salida");
  if (d.incluye.length > 0) lista.push(`${d.incluye.length} incluidos`);
  if (d.itinerario.length > 0) lista.push(`Itinerario (${d.itinerario.length})`);
  if (d.salida_sugerida) lista.push(`Salida ${d.salida_sugerida.fecha_inicio.split("-").reverse().join("/")}`);
  return lista;
}

/** Normaliza la respuesta cruda (JSON de IA o parser local) al contrato estricto de EnBus. */
export function normalizarDatosExtraidos(
  raw: Record<string, unknown>,
  fuente: "ia" | "texto_local",
  textoContexto = ""
): DatosPaqueteExtraidos {
  const titulo = recorte(raw.titulo, LIMITES_PAQUETE.MAX_TITULO);
  const { estado: estado_destino, ciudad: ciudad_destino } = resolverEstadoYCiudad(
    typeof raw.estado_destino === "string" ? raw.estado_destino : null,
    typeof raw.ciudad_destino === "string" ? raw.ciudad_destino : null,
    [titulo, typeof raw.descripcion_corta === "string" ? raw.descripcion_corta : "", textoContexto]
      .filter(Boolean)
      .join(" ")
  );

  let ciudad_salida: string | null = null;
  if (typeof raw.ciudad_salida === "string" && raw.ciudad_salida.trim()) {
    const primera = raw.ciudad_salida.split(/[,/|·]/)[0]?.trim() ?? "";
    const encontrada = ciudadVE(primera);
    ciudad_salida = encontrada ? encontrada.ciudad.clave : normalizarCiudad(primera) || null;
  }

  const punto_encuentro = recorte(raw.punto_encuentro, LIMITES_PAQUETE.MAX_PUNTO_ENCUENTRO);
  const precio_usd = aNumeroPositivo(raw.precio_usd);

  const diasRaw = aEntero(raw.duracion_dias);
  const nochesRaw = aEntero(raw.duracion_noches);
  let tipo_duracion: TipoDuracionPaquete | null =
    raw.tipo_duracion === "FULL_DAY" || raw.tipo_duracion === "MULTI_DIA"
      ? raw.tipo_duracion
      : null;

  let duracion_dias: number | null = diasRaw !== null && diasRaw >= 1 && diasRaw <= LIMITES_PAQUETE.MAX_DIAS ? diasRaw : null;
  let duracion_noches: number | null = nochesRaw !== null && nochesRaw >= 0 && nochesRaw <= LIMITES_PAQUETE.MAX_NOCHES ? nochesRaw : null;

  if (duracion_dias !== null && duracion_dias >= 2) {
    tipo_duracion = "MULTI_DIA";
    if (duracion_noches === null || duracion_noches > duracion_dias) {
      duracion_noches = Math.max(0, duracion_dias - 1);
    }
  } else if (tipo_duracion === "FULL_DAY" || duracion_dias === 1) {
    tipo_duracion = "FULL_DAY";
    duracion_dias = 1;
    duracion_noches = 0;
  } else if (tipo_duracion === "MULTI_DIA") {
    duracion_dias = Math.max(2, duracion_dias ?? 2);
    duracion_noches = Math.min(duracion_dias, Math.max(0, duracion_noches ?? duracion_dias - 1));
  }

  const incluye = limpiarListaTextos(
    Array.isArray(raw.incluye) ? raw.incluye.filter((x): x is string => typeof x === "string") : [],
    LIMITES_PAQUETE.MAX_INCLUYE
  );
  const no_incluye = limpiarListaTextos(
    Array.isArray(raw.no_incluye) ? raw.no_incluye.filter((x): x is string => typeof x === "string") : [],
    LIMITES_PAQUETE.MAX_NO_INCLUYE
  );
  const itinerario = normalizarItinerario(raw.itinerario).slice(0, LIMITES_PAQUETE.MAX_ITINERARIO);

  const descripcion_corta = recorte(raw.descripcion_corta, LIMITES_PAQUETE.MAX_DESC_CORTA);
  const descripcion = recorteMultilinea(raw.descripcion, LIMITES_PAQUETE.MAX_DESC);
  const recomendaciones = recorteMultilinea(raw.recomendaciones, LIMITES_PAQUETE.MAX_RECOMENDACIONES);
  const politica_cancelacion = recorteMultilinea(raw.politica_cancelacion, LIMITES_PAQUETE.MAX_POLITICA);

  // Salida sugerida (solo si la fecha es válida y >= hoy)
  let salida_sugerida: SalidaSugeridaFlyer | null = null;
  const salRaw = raw.salida_sugerida;
  if (salRaw && typeof salRaw === "object" && !Array.isArray(salRaw)) {
    const s = salRaw as Record<string, unknown>;
    const fInicio = fechaIsoValida(s.fecha_inicio);
    const hoy = hoyVE();
    if (fInicio && fInicio >= hoy) {
      const fFinRaw = fechaIsoValida(s.fecha_fin);
      const diasEfectivos = duracion_dias ?? 1;
      const fFin = fFinRaw && fFinRaw >= fInicio ? fFinRaw : calcularFechaFin(fInicio, diasEfectivos);
      const cuposRaw = aEntero(s.cupos_totales);
      const cupos =
        cuposRaw !== null && cuposRaw >= LIMITES_PAQUETE.MIN_CUPOS_SALIDA && cuposRaw <= LIMITES_PAQUETE.MAX_CUPOS_SALIDA
          ? cuposRaw
          : 20;
      salida_sugerida = {
        fecha_inicio: fInicio,
        fecha_fin: fFin,
        hora_salida: normalizarHoraHHMM(s.hora_salida),
        cupos_totales: cupos,
        notas: recorte(s.notas, LIMITES_PAQUETE.MAX_NOTAS_SALIDA),
      };
    }
  }

  const base = {
    titulo,
    estado_destino,
    ciudad_destino,
    ciudad_salida,
    punto_encuentro,
    tipo_duracion,
    duracion_dias,
    duracion_noches,
    precio_usd,
    descripcion_corta,
    descripcion,
    incluye,
    no_incluye,
    itinerario,
    recomendaciones,
    politica_cancelacion,
    salida_sugerida,
  };

  return {
    ...base,
    campos_detectados: construirCamposDetectados(base),
    fuente,
  };
}

/**
 * Parser determinístico local para textos promocionales (WhatsApp / Instagram).
 * Funciona al instante sin claves de IA externas y sirve de respaldo automático.
 */
export function extraerDesdeTextoLocal(texto: string): DatosPaqueteExtraidos {
  const limpio = texto.trim();
  const sinTildes = quitarTildes(limpio);
  const lineas = limpio
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•✓✔✅⭐🌴☀️🏖️🚌📌👉-]+/, "").trim())
    .filter(Boolean);

  // 1. Precio en USD
  let precio_usd: number | null = null;
  const precioMatch =
    /(?:\$|USD\s*|US\$\s*)(\d{1,4}(?:[.,]\d{1,2})?)|(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:\$|USD|dolares|dólares)/i.exec(
      limpio
    );
  if (precioMatch) {
    precio_usd = aNumeroPositivo(precioMatch[1] ?? precioMatch[2]);
  }

  // 2. Duración
  let tipo_duracion: TipoDuracionPaquete | null = null;
  let duracion_dias: number | null = null;
  let duracion_noches: number | null = null;
  const multiMatch = /(\d{1,2})\s*d[ií]as?(?:\s*(?:y|\/|\+)\s*(\d{1,2})\s*noches?)?/i.exec(limpio);
  if (multiMatch) {
    const d = Number.parseInt(multiMatch[1], 10);
    const n = multiMatch[2] ? Number.parseInt(multiMatch[2], 10) : Math.max(0, d - 1);
    if (d >= 2) {
      tipo_duracion = "MULTI_DIA";
      duracion_dias = d;
      duracion_noches = n;
    } else if (d === 1) {
      tipo_duracion = "FULL_DAY";
      duracion_dias = 1;
      duracion_noches = 0;
    }
  } else if (/full\s*day|ida\s+y\s+vuelta\s+el\s+mismo\s+d[ií]a/i.test(limpio)) {
    tipo_duracion = "FULL_DAY";
    duracion_dias = 1;
    duracion_noches = 0;
  }

  // 3. Fechas y hora de salida
  const anioActual = Number.parseInt(hoyVE().slice(0, 4), 10);
  let fecha_inicio: string | null = null;
  let fecha_fin: string | null = null;
  const rangoEs =
    /(?:del\s+)?(\d{1,2})\s*(?:al|a|y|-)\s*(\d{1,2})\s*de\s*([a-záéíóú]+)(?:\s*(?:de\s*)?(\d{4}))?/i.exec(
      sinTildes
    );
  if (rangoEs) {
    const d1 = Number.parseInt(rangoEs[1], 10);
    const d2 = Number.parseInt(rangoEs[2], 10);
    const mes = MESES_ES[rangoEs[3].toLowerCase()];
    const anio = rangoEs[4] ? Number.parseInt(rangoEs[4], 10) : anioActual;
    if (mes && d1 >= 1 && d1 <= 31 && d2 >= 1 && d2 <= 31) {
      fecha_inicio = `${anio}-${String(mes).padStart(2, "0")}-${String(d1).padStart(2, "0")}`;
      fecha_fin = `${anio}-${String(mes).padStart(2, "0")}-${String(d2).padStart(2, "0")}`;
      if (!tipo_duracion && d2 > d1) {
        tipo_duracion = "MULTI_DIA";
        duracion_dias = d2 - d1 + 1;
        duracion_noches = d2 - d1;
      }
    }
  } else {
    const fechaUnica = /(\d{1,2})\s*de\s*([a-záéíóú]+)(?:\s*(?:de\s*)?(\d{4}))?/i.exec(sinTildes);
    if (fechaUnica) {
      const d1 = Number.parseInt(fechaUnica[1], 10);
      const mes = MESES_ES[fechaUnica[2].toLowerCase()];
      const anio = fechaUnica[3] ? Number.parseInt(fechaUnica[3], 10) : anioActual;
      if (mes && d1 >= 1 && d1 <= 31) {
        fecha_inicio = `${anio}-${String(mes).padStart(2, "0")}-${String(d1).padStart(2, "0")}`;
      }
    }
  }

  const horaMatch = /(?:saliendo|salida|hora)[^0-9]{0,25}(\d{1,2}(?::\d{2})?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?)|\d{1,2}:\d{2})/i.exec(limpio)
    ?? /(\d{1,2}:\d{2}\s*(?:a\.?\s*m\.?|p\.?\s*m\.?))/i.exec(limpio);
  const hora_salida = horaMatch ? normalizarHoraHHMM(horaMatch[1]) : null;

  // 4. Ciudad de salida / punto de encuentro
  let ciudad_salida: string | null = null;
  let punto_encuentro: string | null = null;
  const salidaMatch = /salidas?\s+desde\s+([^\n.]+)/i.exec(limpio);
  if (salidaMatch) {
    const listaOrigen = salidaMatch[1].trim();
    punto_encuentro = `Salidas desde ${listaOrigen}`;
    ciudad_salida = listaOrigen.split(/[,/|·]/)[0]?.trim() ?? null;
  }

  // 5. Incluye (keywords + lista tras "Incluye")
  const incluyeDetectado: string[] = [];
  const CATALOGO_INCLUYE: Array<[RegExp, string]> = [
    [/transporte|bus|autobus|unidad|traslado\s+terrestre/i, "Transporte ida y vuelta"],
    [/hospedaje|posada|hotel|alojamiento/i, "Hospedaje"],
    [/comidas|alimentaci[oó]n/i, "Comidas"],
    [/desayuno/i, "Desayuno"],
    [/almuerzo/i, "Almuerzo"],
    [/lancha|pe[ñn]ero|traslado\s+mar[ií]timo|cayos/i, "Traslado en lancha a los cayos"],
    [/gu[ií]a/i, "Guía turístico"],
    [/animaci[oó]n|recreaci[oó]n|m[uú]sica/i, "Animación y recreación"],
    [/hidrataci[oó]n|agua|bebidas/i, "Hidratación"],
    [/wifi/i, "Transporte con A/A y WiFi"],
    [/seguro/i, "Seguro de viaje"],
  ];
  for (const [rx, label] of CATALOGO_INCLUYE) {
    if (rx.test(limpio)) incluyeDetectado.push(label);
  }

  // 6. Título y descripción
  const titulo = lineas[0] ? lineas[0].slice(0, LIMITES_PAQUETE.MAX_TITULO) : null;
  const descripcion_corta =
    lineas.slice(0, 3).join(" · ").slice(0, LIMITES_PAQUETE.MAX_DESC_CORTA) || null;

  return normalizarDatosExtraidos(
    {
      titulo,
      ciudad_salida,
      punto_encuentro,
      tipo_duracion,
      duracion_dias,
      duracion_noches,
      precio_usd,
      descripcion_corta,
      descripcion: limpio.slice(0, LIMITES_PAQUETE.MAX_DESC),
      incluye: incluyeDetectado,
      no_incluye: [],
      itinerario: [],
      salida_sugerida: fecha_inicio
        ? {
            fecha_inicio,
            fecha_fin: fecha_fin ?? fecha_inicio,
            hora_salida,
            cupos_totales: 20,
            notas: null,
          }
        : null,
    },
    "texto_local",
    limpio
  );
}
