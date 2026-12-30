// ─── Extracción y normalización de datos de paquetes desde flyer o texto ─────
// Convierte texto leído por OCR offline (Tesseract.js), texto promocional pegado
// de WhatsApp/Instagram o salida de IA en campos 100 % compatibles con el esquema
// de `paquetes` y `paquete_salidas` de EnBus.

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

export type FuenteExtraccionFlyer = "ocr_local" | "documento_local" | "texto_local" | "ia";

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
  fuente: FuenteExtraccionFlyer;
  texto_ocr?: string | null;
  confianza_ocr?: number | null;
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

/**
 * Alias turísticos frecuentes que mapean a estado/ciudad del catálogo oficial.
 * Los nombres largos y distintivos prescinden de `\b` estricto al inicio para
 * tolerar caracteres pegados por OCR (ej. `XCHICHIRIVICHE`).
 */
const ALIAS_DESTINOS_TURISTICOS: ReadonlyArray<{
  patron: RegExp;
  estado: string;
  ciudad: string;
  nombreBonito: string;
}> = [
  {
    patron: /(chichiriviche|cayo\s+sal|cayo\s+muerto|cayo\s+peraza|cayo\s+pelon|las\s+cuevas|los\s+juanes)/i,
    estado: "falcon",
    ciudad: "chichiriviche",
    nombreBonito: "Chichiriviche",
  },
  {
    patron: /(tucacas|cayo\s+sombrero|playuela|boca\s+seca|morrocoy)/i,
    estado: "falcon",
    ciudad: "chichiriviche",
    nombreBonito: "Morrocoy",
  },
  {
    patron: /(adicora|paraguana|cabo\s+san\s+roman)/i,
    estado: "falcon",
    ciudad: "adicora",
    nombreBonito: "Adícora",
  },
  {
    patron: /(medanos|\bcoro\b)/i,
    estado: "falcon",
    ciudad: "coro",
    nombreBonito: "Coro",
  },
  {
    patron: /(choroni|puerto\s+colombia|playa\s+grande|\bchuao\b|\bcepe\b)/i,
    estado: "aragua",
    ciudad: "choroni",
    nombreBonito: "Choroní",
  },
  {
    patron: /(ocumare\s+de\s+la\s+costa|bahia\s+de\s+cata|\bcata\b|cuyagua|la\s+cienaga)/i,
    estado: "aragua",
    ciudad: "ocumare_de_la_costa",
    nombreBonito: "Ocumare de la Costa",
  },
  {
    patron: /(colonia\s+tovar)/i,
    estado: "aragua",
    ciudad: "la_victoria",
    nombreBonito: "Colonia Tovar",
  },
  {
    patron: /(margarita|porlamar|playa\s+el\s+agua|parguito|el\s+yaque|isla\s+de\s+coche)/i,
    estado: "nueva_esparta",
    ciudad: "porlamar",
    nombreBonito: "Isla de Margarita",
  },
  {
    patron: /(pampatar)/i,
    estado: "nueva_esparta",
    ciudad: "pampatar",
    nombreBonito: "Pampatar",
  },
  {
    patron: /(juan\s+griego)/i,
    estado: "nueva_esparta",
    ciudad: "juan_griego",
    nombreBonito: "Juan Griego",
  },
  {
    patron: /(mochima|puerto\s+la\s+cruz|lecheria|isla\s+de\s+plata)/i,
    estado: "anzoategui",
    ciudad: "puerto_la_cruz",
    nombreBonito: "Mochima",
  },
  {
    patron: /(merida|mukumbari|teleferico|pico\s+espejo|pico\s+bolivar|mucubaji)/i,
    estado: "merida",
    ciudad: "merida",
    nombreBonito: "Mérida",
  },
  {
    patron: /(apartaderos|pico\s+el\s+aguila)/i,
    estado: "merida",
    ciudad: "apartaderos",
    nombreBonito: "Apartaderos",
  },
  {
    patron: /(mucuchies)/i,
    estado: "merida",
    ciudad: "mucuchies",
    nombreBonito: "Mucuchíes",
  },
  {
    patron: /(gran\s+sabana|roraima|santa\s+elena)/i,
    estado: "bolivar",
    ciudad: "santa_elena_de_uairen",
    nombreBonito: "La Gran Sabana",
  },
  {
    patron: /(canaima|salto\s+angel)/i,
    estado: "bolivar",
    ciudad: "ciudad_bolivar",
    nombreBonito: "Canaima",
  },
  {
    patron: /(patanemo|isla\s+larga|puerto\s+cabello)/i,
    estado: "carabobo",
    ciudad: "puerto_cabello",
    nombreBonito: "Puerto Cabello",
  },
  {
    patron: /(higuerote|rio\s+chico|buche|totumo)/i,
    estado: "miranda",
    ciudad: "rio_chico",
    nombreBonito: "Higuerote",
  },
  {
    patron: /(chuspa|caruao|los\s+caracas)/i,
    estado: "la_guaira",
    ciudad: "chuspa",
    nombreBonito: "Chuspa",
  },
  {
    patron: /(playa\s+colorada|arapito|santa\s+fe|cumana)/i,
    estado: "sucre",
    ciudad: "cumana",
    nombreBonito: "Playa Colorada",
  },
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

/**
 * Elimina frases de origen ("Salidas desde Caracas, Maracay..." o "Caracas nos vamos a")
 * para no confundir la ciudad de salida con el destino del paquete.
 */
function quitarFrasesDeOrigen(texto: string): string {
  return texto
    .replace(/salidas?\s+desde[^\n.]+/gi, " ")
    .replace(/saliendo\s+desde[^\n.]+/gi, " ")
    .replace(/punto\s+de\s+encuentro[^\n.]+/gi, " ")
    .replace(/\b[a-z\s]{3,25}\bnos\s+vamos\s+a\b/gi, " ");
}

function resolverEstadoYCiudad(
  estadoRaw: string | null | undefined,
  ciudadRaw: string | null | undefined,
  textoContexto = ""
): { estado: string | null; ciudad: string | null; nombreBonito: string | null } {
  const contextoDestino = quitarFrasesDeOrigen(quitarTildes(textoContexto));
  const combinado = quitarTildes([ciudadRaw, estadoRaw, contextoDestino].filter(Boolean).join(" "));

  // 1. Si vino ciudad concreta, buscarla primero en el catálogo oficial.
  if (ciudadRaw?.trim()) {
    const porCatalogo = ciudadVE(ciudadRaw.trim(), estadoRaw ?? undefined) ?? ciudadVE(ciudadRaw.trim());
    if (porCatalogo) {
      return {
        estado: porCatalogo.estado.clave,
        ciudad: porCatalogo.ciudad.clave,
        nombreBonito: porCatalogo.ciudad.nombre,
      };
    }
  }

  // 2. Alias turísticos venezolanos (Chichiriviche, Morrocoy, Choroní, Margarita, etc.).
  for (const alias of ALIAS_DESTINOS_TURISTICOS) {
    if (alias.patron.test(combinado)) {
      if (/tucacas/i.test(combinado) && !/chichiriviche/i.test(combinado) && alias.estado === "falcon") {
        return { estado: "falcon", ciudad: "tucacas", nombreBonito: "Tucacas" };
      }
      return { estado: alias.estado, ciudad: alias.ciudad, nombreBonito: alias.nombreBonito };
    }
  }

  // 3. Buscar coincidencia directa con cualquier ciudad del catálogo en el contexto sin orígenes.
  const normContexto = ` ${combinado.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  for (const est of ESTADOS_VE) {
    for (const ciu of est.ciudades) {
      const nombreNorm = quitarTildes(ciu.nombre).toLowerCase();
      if (nombreNorm.length >= 4 && normContexto.includes(` ${nombreNorm} `)) {
        return { estado: est.clave, ciudad: ciu.clave, nombreBonito: ciu.nombre };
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
      return {
        estado: estEncontrado.value,
        ciudad: ciudades[0]?.value ?? null,
        nombreBonito: ciudades[0]?.label ?? estEncontrado.label,
      };
    }
  }

  return { estado: null, ciudad: null, nombreBonito: null };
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

function construirFechaFutura(dia: number, mes: number, anioExplicito?: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const hoy = hoyVE();
  const anioActual = Number.parseInt(hoy.slice(0, 4), 10);
  let anio = anioExplicito && anioExplicito >= 2024 && anioExplicito <= 2035 ? anioExplicito : anioActual;
  let iso = `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  if (!fechaIsoValida(iso)) return null;
  if (!anioExplicito && iso < hoy) {
    anio += 1;
    iso = `${anio}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  }
  return fechaIsoValida(iso);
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

function construirCamposDetectados(
  d: Omit<DatosPaqueteExtraidos, "campos_detectados" | "fuente" | "texto_ocr" | "confianza_ocr">
): string[] {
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
  if (d.no_incluye.length > 0) lista.push(`${d.no_incluye.length} no incluidos`);
  if (d.itinerario.length > 0) lista.push(`Itinerario (${d.itinerario.length})`);
  if (d.recomendaciones) lista.push("Recomendaciones");
  if (d.politica_cancelacion) lista.push("Política de cancelación");
  if (d.salida_sugerida) lista.push(`Salida ${d.salida_sugerida.fecha_inicio.split("-").reverse().join("/")}`);
  return lista;
}

/** Limpia ruido típico de OCR de una línea y decide si es texto legible útil. */
function limpiarLineaOCR(linea: string): string {
  return linea
    .replace(/^[\s•✓✔✅⭐🌴☀️🏖️🚌📌👉\-_=|><~—–\[\](){}.,:;"'`]+/, "")
    .replace(/[\s_=|><~—–\[\](){}]+$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function esLineaLegible(linea: string): boolean {
  if (linea.length < 4) return false;
  const letras = (linea.match(/[a-záéíóúñü]/gi) ?? []).length;
  const digitos = (linea.match(/\d/g) ?? []).length;
  const utiles = letras + digitos;
  if (utiles < 4) return false;
  // Descartar líneas con demasiados símbolos raros de fotos/fondos
  const sinEspacios = linea.replace(/\s+/g, "").length;
  if (sinEspacios === 0 || utiles / sinEspacios < 0.62) return false;
  // Descartar basura tipo "PE UU E. NACHA des" (muchas palabras de 1-2 letras)
  const palabras = linea.split(/\s+/).filter(Boolean);
  const palabrasLargas = palabras.filter((p) => p.replace(/[^a-záéíóúñü0-9]/gi, "").length >= 3);
  if (palabras.length >= 4 && palabrasLargas.length / palabras.length < 0.45) return false;
  return true;
}

/** Normaliza la respuesta cruda (OCR, texto local o JSON de IA) al contrato estricto de EnBus. */
export function normalizarDatosExtraidos(
  raw: Record<string, unknown>,
  fuente: FuenteExtraccionFlyer,
  textoContexto = "",
  meta?: { texto_ocr?: string | null; confianza_ocr?: number | null }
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

  let duracion_dias: number | null =
    diasRaw !== null && diasRaw >= 1 && diasRaw <= LIMITES_PAQUETE.MAX_DIAS ? diasRaw : null;
  let duracion_noches: number | null =
    nochesRaw !== null && nochesRaw >= 0 && nochesRaw <= LIMITES_PAQUETE.MAX_NOCHES ? nochesRaw : null;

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
    texto_ocr: meta?.texto_ocr ?? null,
    confianza_ocr: meta?.confianza_ocr ?? null,
  };
}

/**
 * Parser determinístico local y offline para texto de OCR (Tesseract.js) o
 * mensajes promocionales pegados de WhatsApp / Instagram.
 */
export function extraerDesdeTextoLocal(
  texto: string,
  opciones?: { fuente?: FuenteExtraccionFlyer; confianzaOcr?: number | null }
): DatosPaqueteExtraidos {
  const fuente: FuenteExtraccionFlyer = opciones?.fuente ?? "texto_local";
  const limpio = texto.trim();
  const sinTildes = quitarTildes(limpio);

  const lineasRaw = limpio.split(/\r?\n/).map(limpiarLineaOCR).filter(Boolean);
  const lineasLimpias = lineasRaw.filter(esLineaLegible);

  // 1. Destino primero (nos ayuda a construir un título limpio si el OCR tuvo ruido)
  const destinoResuelto = resolverEstadoYCiudad(null, null, limpio);

  // 2. Precio en USD (tolerante a espacios de OCR como "$ 99", "$ 99 99", "USD 45", "65$")
  let precio_usd: number | null = null;
  const patronesPrecio = [
    /(?:\$|USD|US\$)\s*(\d{1,4})(?:\s*[.,]\s*(\d{2}))?/i,
    /(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:\$|USD|d[oó]lares)/i,
    /(?:precio(?:\s+especial)?|inversi[oó]n|costo|tarifa|desde)\s*[:\-]?\s*\$?\s*(\d{1,4})(?:[.,](\d{2}))?/i,
  ];
  for (const rx of patronesPrecio) {
    const m = rx.exec(limpio);
    if (m) {
      const candidato = m[2] ? `${m[1]}.${m[2]}` : m[1];
      const num = aNumeroPositivo(candidato);
      if (num !== null && num >= 5 && num <= 9999 && !(num >= 2024 && num <= 2035)) {
        precio_usd = num;
        break;
      }
    }
  }

  // 3. Duración (ej. "2 Días y 1 noche", "3D/2N", "Full Day", "Fin de semana")
  let tipo_duracion: TipoDuracionPaquete | null = null;
  let duracion_dias: number | null = null;
  let duracion_noches: number | null = null;

  const multiMatch =
    /(\d{1,2})\s*d[ií]as?(?:\s*(?:y|\/|\+)\s*(\d{1,2})\s*noches?)?/i.exec(limpio) ??
    /\b(\d{1,2})\s*d\s*[/+y]\s*(\d{1,2})\s*n\b/i.exec(sinTildes);

  if (multiMatch) {
    const d = Number.parseInt(multiMatch[1], 10);
    const n = multiMatch[2] ? Number.parseInt(multiMatch[2], 10) : Math.max(0, d - 1);
    if (d >= 2 && d <= LIMITES_PAQUETE.MAX_DIAS) {
      tipo_duracion = "MULTI_DIA";
      duracion_dias = d;
      duracion_noches = Math.min(d, n);
    } else if (d === 1) {
      tipo_duracion = "FULL_DAY";
      duracion_dias = 1;
      duracion_noches = 0;
    }
  } else if (/full\s*day|ida\s+y\s+vuelta\s+el\s+mismo\s+d[ií]a/i.test(limpio)) {
    tipo_duracion = "FULL_DAY";
    duracion_dias = 1;
    duracion_noches = 0;
  } else if (/fin\s+de\s+semana/i.test(sinTildes)) {
    tipo_duracion = "MULTI_DIA";
    duracion_dias = 2;
    duracion_noches = 1;
  }

  // 4. Fechas de salida (texto español o DD/MM/YYYY)
  let fecha_inicio: string | null = null;
  let fecha_fin: string | null = null;

  const rangoEs =
    /(?:del\s+)?(\d{1,2})\s*(?:al|a|y|-)\s*(\d{1,2})\s*de\s*([a-z]+)(?:\s*(?:de\s*|del\s*)?(\d{4}))?/i.exec(
      sinTildes
    );
  if (rangoEs) {
    const d1 = Number.parseInt(rangoEs[1], 10);
    const d2 = Number.parseInt(rangoEs[2], 10);
    const mes = MESES_ES[rangoEs[3].toLowerCase()];
    const anio = rangoEs[4] ? Number.parseInt(rangoEs[4], 10) : undefined;
    if (mes) {
      fecha_inicio = construirFechaFutura(d1, mes, anio);
      if (fecha_inicio) {
        const anioResuelto = Number.parseInt(fecha_inicio.slice(0, 4), 10);
        fecha_fin = construirFechaFutura(d2, mes, anioResuelto) ?? fecha_inicio;
        if (!tipo_duracion && d2 > d1) {
          tipo_duracion = "MULTI_DIA";
          duracion_dias = d2 - d1 + 1;
          duracion_noches = d2 - d1;
        }
      }
    }
  } else {
    const fechaUnica =
      /(\d{1,2})\s*de\s*([a-z]+)(?:\s*(?:de\s*|del\s*)?(\d{4}))?/i.exec(sinTildes);
    if (fechaUnica) {
      const d1 = Number.parseInt(fechaUnica[1], 10);
      const mes = MESES_ES[fechaUnica[2].toLowerCase()];
      const anio = fechaUnica[3] ? Number.parseInt(fechaUnica[3], 10) : undefined;
      if (mes) {
        fecha_inicio = construirFechaFutura(d1, mes, anio);
      }
    } else {
      const numFecha = /\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/.exec(sinTildes);
      if (numFecha) {
        const d1 = Number.parseInt(numFecha[1], 10);
        const mes = Number.parseInt(numFecha[2], 10);
        let anio = numFecha[3] ? Number.parseInt(numFecha[3], 10) : undefined;
        if (anio !== undefined && anio < 100) anio += 2000;
        fecha_inicio = construirFechaFutura(d1, mes, anio);
      }
    }
  }

  // 5. Hora de salida y nota de horario (tolerante a OCR tipo "Saliendo los vienes a las 11:00 My")
  let hora_salida: string | null = null;
  const horaExplicita =
    /(?:saliendo|salida|hora(?:\s+de\s+salida)?)[^\n\d]{0,30}(\d{1,2}(?::\d{2})?\s*(?:a\.?\s*m\.?|p\.?\s*m\.?)|\d{1,2}:\d{2})/i.exec(
      limpio
    );
  if (horaExplicita) {
    hora_salida = normalizarHoraHHMM(horaExplicita[1]);
    // Si el OCR mutiló "PM" en "11:00 My" junto a "saliendo" + viernes/noche/retornando
    if (
      hora_salida &&
      !/a\.?\s*m\.?|p\.?\s*m\.?/i.test(horaExplicita[1]) &&
      /(?:viernes|noche|nocturn|my\b)/i.test(horaExplicita[0] + limpio.slice(horaExplicita.index, horaExplicita.index + 65))
    ) {
      const h = Number.parseInt(hora_salida.slice(0, 2), 10);
      if (h >= 7 && h <= 11) {
        hora_salida = `${String(h + 12).padStart(2, "0")}${hora_salida.slice(2)}`;
      }
    }
  } else {
    const primeraHora = /(\d{1,2}:\d{2}\s*(?:a\.?\s*m\.?|p\.?\s*m\.?))/i.exec(limpio);
    if (primeraHora) hora_salida = normalizarHoraHHMM(primeraHora[1]);
  }

  const lineasHorario = lineasLimpias.filter((l) =>
    /(?:saliendo|retornando|regreso|hora\s+de\s+salida)/i.test(l)
  );
  const notaSalida =
    lineasHorario.length > 0
      ? lineasHorario
          .join(" · ")
          .replace(/\bvienes\b/gi, "viernes")
          .replace(/(\d{1,2}:\d{2})\s*My\b/g, "$1 PM")
          .slice(0, LIMITES_PAQUETE.MAX_NOTAS_SALIDA)
      : null;

  // 6. Ciudad de salida / punto de encuentro
  let ciudad_salida: string | null = null;
  let punto_encuentro: string | null = null;
  const salidaMatch = /salidas?\s+desde\s+([^\n.]+)/i.exec(limpio);
  if (salidaMatch) {
    const listaOrigen = salidaMatch[1].trim();
    punto_encuentro = `Salidas desde ${listaOrigen}`;
    ciudad_salida = listaOrigen.split(/[,/|·]/)[0]?.trim() ?? null;
  } else {
    const vamosMatch = /\b(caracas|valencia|maracay|barquisimeto|maracaibo|merida|san\s+cristobal|puerto\s+ordaz|puerto\s+la\s+cruz|maturin|los\s+teques|guarenas|guatire)\b[^\n]{0,18}nos\s+vamos\s+a/i.exec(
      sinTildes
    );
    if (vamosMatch) {
      ciudad_salida = vamosMatch[1].trim();
    }
  }

  // 7. Servicios incluidos (catálogo turístico venezolano + sección explícita)
  // Separar texto antes de "No incluye" para no mezclar exclusiones en "Incluye"
  const idxNoIncluye = limpio.search(/\bno\s+incluye\b|\bexcluye\b|\bno\s+incluido\b/i);
  const textoParaIncluye = idxNoIncluye > 0 ? limpio.slice(0, idxNoIncluye) : limpio;
  const incluyeDetectado: string[] = [];
  const CATALOGO_INCLUYE: Array<[RegExp, string]> = [
    [/transporte.*wifi|a\/a.*wifi|wifi/i, "Transporte A/A con WiFi"],
    [/transporte|bus|autobus|unidad|traslado\s+terrestre/i, "Transporte ida y vuelta"],
    [/hospedaje|posada|hotel|alojamiento/i, "Hospedaje"],
    [/comidas|alimentaci[oó]n/i, "Comidas"],
    [/desayuno/i, "Desayuno"],
    [/almuerzo/i, "Almuerzo"],
    [/cena\b/i, "Cena"],
    [/lancha|pe[ñn]ero|traslado\s+mar[ií]timo/i, "Traslado en lancha"],
    [/cayos|cayo\s+/i, "Ida a los cayos"],
    [/gu[ií]a/i, "Guía turístico"],
    [/animaci[oó]n|recreaci[oó]n|m[uú]sica/i, "Animación"],
    [/hidrataci[oó]n|agua|bebidas/i, "Hidratación"],
    [/toldo|silla/i, "Toldos y sillas"],
    [/foto|dron|fotograf/i, "Fotografías del recorrido"],
    [/seguro/i, "Seguro de viaje"],
    [/entrada|brazalete|acceso/i, "Entradas incluidas"],
    [/snack|refrigerio|merienda/i, "Refrigerio"],
  ];
  for (const [rx, label] of CATALOGO_INCLUYE) {
    if (rx.test(textoParaIncluye)) {
      // Evitar duplicar "Transporte ida y vuelta" si ya se agregó "Transporte A/A con WiFi"
      if (label === "Transporte ida y vuelta" && incluyeDetectado.includes("Transporte A/A con WiFi")) {
        continue;
      }
      incluyeDetectado.push(label);
    }
  }

  // 7b. Servicios NO incluidos (muy común en contratos Word/PDF)
  const noIncluyeDetectado: string[] = [];
  if (idxNoIncluye >= 0) {
    const bloqueNoInc = limpio.slice(idxNoIncluye);
    const finBloque = bloqueNoInc.search(
      /\n\s*(?:d[ií]a\s*\d+|itinerario|recomendaciones|qu[eé]\s+llevar|pol[ií]tica|cancelaci[oó]n|condiciones|cl[aá]usula|observaciones|notas|firma)\b/i
    );
    const seccionNoInc = (finBloque > 0 ? bloqueNoInc.slice(0, finBloque) : bloqueNoInc.slice(0, 600))
      .replace(/^(?:no\s+incluye|no\s+incluido|excluye)\s*[:\-–.]?\s*/i, "");
    const itemsNoInc = seccionNoInc
      .split(/\r?\n|;|•|\u2022|,(?=\s*[A-Za-zÁÉÍÓÚÑáéíóúñ])/)
      .map((s) => limpiarLineaOCR(s))
      .filter((s) => s.length >= 3 && s.length <= 100 && !/^(?:no\s+incluye|excluye)$/i.test(s));
    for (const item of itemsNoInc.slice(0, LIMITES_PAQUETE.MAX_NO_INCLUYE)) {
      noIncluyeDetectado.push(item);
    }
  }

  // 7c. Política de cancelación y recomendaciones (cláusulas de contrato Word/PDF)
  let politica_cancelacion: string | null = null;
  const idxPolitica = limpio.search(
    /(?:pol[ií]tica\s+de\s+cancelaci[oó]n|cancelaciones?\s+y\s+reembolsos?|condiciones\s+de\s+cancelaci[oó]n|reembolsos?\s+y\s+reprogramaci[oó]n|cl[aá]usula\s+de\s+cancelaci[oó]n)/i
  );
  if (idxPolitica >= 0) {
    const resto = limpio.slice(idxPolitica);
    const fin = resto.search(
      /\n\s*(?:recomendaciones|qu[eé]\s+llevar|itinerario|incluye|no\s+incluye|firma|datos\s+del\s+pasajero|anexo)\b/i
    );
    const bloque = (fin > 0 ? resto.slice(0, fin) : resto.slice(0, 750))
      .replace(/^[^\n:]{0,60}:\s*/i, "")
      .trim();
    if (bloque.length >= 12) {
      politica_cancelacion = bloque.slice(0, LIMITES_PAQUETE.MAX_POLITICA);
    }
  } else {
    const lineasPol = lineasLimpias.filter((l) =>
      /(?:cancelaci[oó]n|reembolso|no\s+reembolsable|penalidad|reprogramaci[oó]n|no\s*show)/i.test(l)
    );
    if (lineasPol.length > 0) {
      politica_cancelacion = lineasPol.join(" ").slice(0, LIMITES_PAQUETE.MAX_POLITICA);
    }
  }

  let recomendaciones: string | null = null;
  const idxRec = limpio.search(
    /(?:recomendaciones|qu[eé]\s+llevar|requisitos\s+del\s+viaje|indumentaria\s+recomendada)/i
  );
  if (idxRec >= 0) {
    const resto = limpio.slice(idxRec);
    const fin = resto.search(
      /\n\s*(?:pol[ií]tica|cancelaci[oó]n|condiciones|cl[aá]usula|itinerario|no\s+incluye|firma|datos\s+del\s+pasajero)\b/i
    );
    const bloque = (fin > 0 ? resto.slice(0, fin) : resto.slice(0, 650))
      .replace(/^[^\n:]{0,50}:\s*/i, "")
      .trim();
    if (bloque.length >= 10) {
      recomendaciones = bloque.slice(0, LIMITES_PAQUETE.MAX_RECOMENDACIONES);
    }
  }

  // 8. Itinerario sugerido desde bloques "Día N:" o lugares/paradas mencionados
  const itinerario: ItemItinerario[] = [];
  const diasExplicitos = lineasLimpias.filter((l) => /^d[ií]a\s*\d+\b/i.test(l));
  if (diasExplicitos.length > 0) {
    for (const lineaDia of diasExplicitos.slice(0, LIMITES_PAQUETE.MAX_ITINERARIO)) {
      const mDia = /^d[ií]a\s*(\d+)\s*[:\-–.]?\s*(.+)$/i.exec(lineaDia);
      if (mDia) {
        const diaNum = Math.max(1, Math.min(30, Number.parseInt(mDia[1], 10) || 1));
        const partes = mDia[2].split(/\s+[—–-]\s+|\.\s+/);
        itinerario.push({
          dia: diaNum,
          titulo: (partes[0] ?? mDia[2]).trim().slice(0, 90),
          detalle: partes.slice(1).join(". ").trim().slice(0, 300),
        });
      }
    }
  } else {
    const lineasParadas = lineasLimpias.filter(
      (l) =>
        /(?:cayo\s+|playa\s+|paseo\s+a|isla\s+|laguna\s+|cascada\s+|telef[eé]rico|mirador|salto\s+)/i.test(
          l
        ) && !/precio|incluye|saliendo|retornando|salidas\s+desde|cancelaci[oó]n|reembolso/i.test(l)
    );
    lineasParadas.slice(0, 6).forEach((parada, idx) => {
      const limpiaParada = parada
        .replace(/^[^a-z0-9áéíóúñ]+/i, "")
        .replace(/^mii\s*\+?\s*/i, "")
        .trim();
      if (limpiaParada.length >= 4) {
        const diaEstimado =
          duracion_dias && duracion_dias >= 2 ? Math.min(duracion_dias, idx + 1) : 1;
        itinerario.push({
          dia: diaEstimado,
          titulo: limpiaParada.slice(0, 90),
          detalle: "",
        });
      }
    });
  }

  // 9. Título inteligente y limpio (evita ruido OCR como "E XCHICHIRIVICHE <=")
  let titulo: string | null = null;
  const esFullDay = tipo_duracion === "FULL_DAY" || /full\s*day/i.test(limpio);
  const mencionaParque = /parque\s+nacional\s+([a-záéíóúñ\s]{3,30})/i.exec(limpio);

  if (destinoResuelto.nombreBonito) {
    const prefijo = esFullDay ? "Full Day" : "Tour";
    const subtituloParque =
      mencionaParque &&
      !quitarTildes(mencionaParque[1]).toLowerCase().includes(quitarTildes(destinoResuelto.nombreBonito).toLowerCase())
        ? ` · Parque Nacional ${mencionaParque[1].trim().replace(/[:.,;]+$/, "")}`
        : "";
    titulo = `${prefijo} ${destinoResuelto.nombreBonito}${subtituloParque}`.slice(
      0,
      LIMITES_PAQUETE.MAX_TITULO
    );
  } else {
    const lineaTitulo =
      lineasLimpias.find(
        (l) =>
          l.length >= 8 &&
          l.length <= 90 &&
          !/(?:precio|incluye|saliendo|retornando|\$|usd)/i.test(l)
      ) ?? lineasLimpias[0];
    titulo = lineaTitulo ? lineaTitulo.slice(0, LIMITES_PAQUETE.MAX_TITULO) : null;
  }

  // 10. Descripciones limpias (solo líneas legibles)
  const lineasDesc = lineasLimpias.filter(
    (l) => !/^(?:incluye|precio\s+especial|\$\s*\d+)$/i.test(l)
  );
  const descripcion_corta =
    lineasDesc.slice(0, 3).join(" · ").slice(0, LIMITES_PAQUETE.MAX_DESC_CORTA) || null;
  const descripcion =
    lineasDesc.join("\n").slice(0, LIMITES_PAQUETE.MAX_DESC) || null;

  return normalizarDatosExtraidos(
    {
      titulo,
      estado_destino: destinoResuelto.estado,
      ciudad_destino: destinoResuelto.ciudad,
      ciudad_salida,
      punto_encuentro,
      tipo_duracion,
      duracion_dias,
      duracion_noches,
      precio_usd,
      descripcion_corta,
      descripcion,
      incluye: incluyeDetectado,
      no_incluye: noIncluyeDetectado,
      itinerario,
      recomendaciones,
      politica_cancelacion,
      salida_sugerida: fecha_inicio
        ? {
            fecha_inicio,
            fecha_fin: fecha_fin ?? fecha_inicio,
            hora_salida,
            cupos_totales: 20,
            notas: notaSalida,
          }
        : null,
    },
    fuente,
    limpio,
    {
      texto_ocr: fuente === "ocr_local" || fuente === "documento_local" ? limpio : null,
      confianza_ocr: opciones?.confianzaOcr ?? null,
    }
  );
}
