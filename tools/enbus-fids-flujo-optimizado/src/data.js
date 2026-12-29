import { fmtDayMonthEs, futureIso, getVenezuelaIsoDate, norm } from "./utils.js";

/** Ruta relativa a la fuente única de verdad en shared/boleto-viral/ */
export const SHARED_BOLETO_BASE = "../../shared/boleto-viral";

export const TASA_BCV = 948.97;

export const TAKEN_SEATS = new Set(["1A", "1B", "2C", "3B", "4D", "5A", "6C"]);

export const DEMO_PASSENGERS = [
  { nombre: "Alejandra Mendoza", letra: "V", cedula: "24.123.456" },
  { nombre: "Carlos Rivas", letra: "V", cedula: "26.845.120" },
  { nombre: "María Fernández", letra: "V", cedula: "21.904.331" },
  { nombre: "José Quintero", letra: "V", cedula: "19.512.880" },
];

export const CITY_ART_MAP = {
  merida: `${SHARED_BOLETO_BASE}/assets/illustrations/merida.jpg`,
  caracas: `${SHARED_BOLETO_BASE}/assets/illustrations/caracas.jpg`,
  barquisimeto: `${SHARED_BOLETO_BASE}/assets/illustrations/barquisimeto.jpg`,
  maracaibo: `${SHARED_BOLETO_BASE}/assets/illustrations/maracaibo.jpg`,
  tucacas: `${SHARED_BOLETO_BASE}/assets/illustrations/morrocoy.jpg`,
  coro: `${SHARED_BOLETO_BASE}/assets/illustrations/coro.jpg`,
  "puerto-ordaz": `${SHARED_BOLETO_BASE}/assets/illustrations/puerto_ordaz.jpg`,
  choroni: `${SHARED_BOLETO_BASE}/assets/illustrations/choroni.jpg`,
  valencia: `${SHARED_BOLETO_BASE}/assets/illustrations/valencia.jpg`,
  acarigua: `${SHARED_BOLETO_BASE}/assets/illustrations/acarigua.jpg`,
  guanare: `${SHARED_BOLETO_BASE}/assets/illustrations/guanare.jpg`,
  maracay: `${SHARED_BOLETO_BASE}/assets/illustrations/maracay.jpg`,
  barinas: `${SHARED_BOLETO_BASE}/assets/illustrations/guanare.jpg`,
};

export function getCityArt(slug) {
  return CITY_ART_MAP[slug] || CITY_ART_MAP.caracas;
}

/** Rutas adicionales usadas por el monitor FIDS y los paquetes turísticos que complementan el SSOT. */
export const EXTRA_ROUTES = {
  "barinas-valencia": {
    km: 334,
    mins: 345,
    frase: "“Saliendo de los llanos de Barinas rumbo a la vibrante Valencia. ¡Feliz viaje!”",
  },
  "barinas-barquisimeto": {
    km: 286,
    mins: 270,
    frase: "“De los llanos de Barinas hacia los crepúsculos de Barquisimeto. ¡Feliz viaje!”",
  },
  "valencia-maracay": {
    km: 52,
    mins: 65,
    frase: "“De Carabobo hacia la selva nublada y el aroma a cacao de Aragua. ¡Feliz viaje!”",
  },
  "maracay-choroni": {
    km: 56,
    mins: 115,
    frase: "“Cruzando el Parque Henri Pittier rumbo a Playa Grande y Choroní. ¡Feliz viaje!”",
  },
  "valencia-tucacas": {
    km: 105,
    mins: 105,
    frase: "“Saliendo de Valencia directo al azul turquesa de Morrocoy. ¡Feliz viaje!”",
  },
  "barquisimeto-coro": {
    km: 255,
    mins: 255,
    frase: "“De los crepúsculos de Lara hacia las dunas doradas de Coro. ¡Feliz viaje!”",
  },
};

export const BARINAS_FALLBACK = {
  slug: "barinas",
  nombre: "Barinas",
  codigo: "BNS",
  estado: "Barinas",
  altitud_m: 187,
  temp_promedio_c: 29,
  clima: "Llanero",
  ilustracion_vector: { archivo: "assets/illustrations/guanare.jpg" },
  frases: {
    como_origen: "Saliendo de los llanos de Barinas",
    como_destino: "rumbo al llano abierto de Barinas",
  },
  nota_diario: "Desde Barinas",
  captions: ["Barinas", "Llano venezolano", "Barinas, tierra llanera"],
  fotos_reales_collage: {
    backdrop: "https://commons.wikimedia.org/wiki/Special:FilePath/Los_Llanos_Venezuela.jpg?width=900",
    rightStrip: "https://commons.wikimedia.org/wiki/Special:FilePath/Atardecer_en_los_llanos_venezolanos.jpg?width=600",
    pol1: "https://commons.wikimedia.org/wiki/Special:FilePath/Plaza_Bol%C3%ADvar_de_Barinas.jpg?width=600",
    pol2: "https://commons.wikimedia.org/wiki/Special:FilePath/Los_Llanos_Venezuela.jpg?width=600",
    pol3: "https://commons.wikimedia.org/wiki/Special:FilePath/Atardecer_en_los_llanos_venezolanos.jpg?width=600",
  },
};

const MUNICIPALITY_TO_CITY = [
  { tokens: ["merida", "ejido", "campo elias", "vigia", "alberto adriani", "tabay", "mucuchies"], slug: "merida", code: "MRD" },
  { tokens: ["valencia", "naguanagua", "san diego", "guacara", "carabobo", "tocuyito"], slug: "valencia", code: "VLN" },
  { tokens: ["maracay", "girardot", "turmero", "cagua", "el limon", "aragua"], slug: "maracay", code: "MAR" },
  { tokens: ["caracas", "chacao", "baruta", "el hatillo", "sucre", "miranda", "petare"], slug: "caracas", code: "CCS" },
  { tokens: ["barquisimeto", "iribarren", "cabudare", "lara"], slug: "barquisimeto", code: "BRM" },
  { tokens: ["barinas", "barinitas", "socopo"], slug: "barinas", code: "BNS" },
  { tokens: ["maracaibo", "san francisco", "zulia"], slug: "maracaibo", code: "MCB" },
  { tokens: ["puerto ordaz", "caroni", "san felix", "ciudad guayana", "bolivar"], slug: "puerto-ordaz", code: "PZO" },
  { tokens: ["coro", "punto fijo", "la vela", "falcon"], slug: "coro", code: "CZE" },
  { tokens: ["tucacas", "chichiriviche", "morrocoy"], slug: "tucacas", code: "TUC" },
  { tokens: ["choroni", "puerto colombia"], slug: "choroni", code: "CHR" },
  { tokens: ["acarigua", "araure", "portuguesa"], slug: "acarigua", code: "AGV" },
  { tokens: ["guanare"], slug: "guanare", code: "GUQ" },
];

/**
 * Resuelve la ciudad/municipio que escribió el usuario en una etiqueta corta limpia
 * para el boleto 9:16 y su slug/código IATA-VE correspondiente.
 */
export function resolveOriginMeta(rawText, fallbackSlug, fallbackCode, fallbackName) {
  const cleaned = String(rawText || "").trim();
  if (!cleaned) {
    return {
      fullName: fallbackName,
      shortName: fallbackName,
      slug: fallbackSlug,
      code: fallbackCode,
    };
  }

  // Quitar sufijo entre paréntesis para no desbordar la cabecera del boleto 9:16
  const shortName = cleaned.replace(/\s*\([^)]*\)\s*/g, "").trim() || fallbackName;
  const normalized = norm(cleaned);

  for (const entry of MUNICIPALITY_TO_CITY) {
    if (entry.tokens.some((tk) => normalized.includes(tk))) {
      return {
        fullName: cleaned,
        shortName: shortName.slice(0, 18),
        slug: entry.slug,
        code: entry.code,
      };
    }
  }

  return {
    fullName: cleaned,
    shortName: shortName.slice(0, 18),
    slug: fallbackSlug,
    code: fallbackCode,
  };
}

export function buildTrips(now = new Date()) {
  const today = getVenezuelaIsoDate(0, now);
  const tomorrow = getVenezuelaIsoDate(1, now);
  const day3 = getVenezuelaIsoDate(2, now);

  return [
    { id: "v1", origen: "Mérida", oSlug: "merida", oCode: "MRD", destino: "Valencia", dSlug: "valencia", dCode: "VLN", termO: "Terminal de Mérida", termD: "Big Low Center", hora: "18:00", hora12: "06:00 PM", fecha: today, fechaTxt: "HOY", dur: "8h 30m", operador: "Transporte Barinas C.A.", bus: "Semi-cama · A/C · 2 maletas", usd: 30, libres: 31, anden: "04", estado: "A TIEMPO", stClass: "st-ok" },
    { id: "v2", origen: "Mérida", oSlug: "merida", oCode: "MRD", destino: "Maracay", dSlug: "maracay", dCode: "MAR", termO: "Terminal de Mérida", termD: "Terminal Central", hora: "18:30", hora12: "06:30 PM", fecha: today, fechaTxt: "HOY", dur: "9h 15m", operador: "Transporte Barinas C.A.", bus: "Semi-cama · A/C · USB", usd: 32, libres: 6, anden: "02", estado: "ÚLTIMOS PUESTOS", stClass: "st-warn" },
    { id: "v3", origen: "Barinas", oSlug: "barinas", oCode: "BNS", destino: "Valencia", dSlug: "valencia", dCode: "VLN", termO: "Terminal Ntra. Sra. del Pilar", termD: "Big Low Center", hora: "20:00", hora12: "08:00 PM", fecha: today, fechaTxt: "HOY", dur: "5h 45m", operador: "Transporte Llano Alto", bus: "Ejecutivo · A/C", usd: 22, libres: 19, anden: "07", estado: "A TIEMPO", stClass: "st-ok" },
    { id: "v4", origen: "Mérida", oSlug: "merida", oCode: "MRD", destino: "Barquisimeto", dSlug: "barquisimeto", dCode: "BRM", termO: "Terminal de Mérida", termD: "Terminal Barquisimeto", hora: "07:00", hora12: "07:00 AM", fecha: tomorrow, fechaTxt: "MAÑANA", dur: "6h 00m", operador: "Expresos Los Andes", bus: "Ejecutivo · A/C · Wi-Fi", usd: 20, libres: 18, anden: "01", estado: "PROGRAMADO", stClass: "st-ok" },
    { id: "v5", origen: "Mérida", oSlug: "merida", oCode: "MRD", destino: "Acarigua", dSlug: "acarigua", dCode: "AGV", termO: "Terminal de Mérida", termD: "Terminal Acarigua–Araure", hora: "17:30", hora12: "05:30 PM", fecha: tomorrow, fechaTxt: "MAÑANA", dur: "5h 45m", operador: "Transporte Barinas C.A.", bus: "Semi-cama · A/C", usd: 18, libres: 29, anden: "05", estado: "PROGRAMADO", stClass: "st-ok" },
    { id: "v6", origen: "Barinas", oSlug: "barinas", oCode: "BNS", destino: "Barquisimeto", dSlug: "barquisimeto", dCode: "BRM", termO: "Terminal Ntra. Sra. del Pilar", termD: "Terminal Barquisimeto", hora: "09:00", hora12: "09:00 AM", fecha: tomorrow, fechaTxt: "MAÑANA", dur: "4h 30m", operador: "Transporte Llano Alto", bus: "Ejecutivo · A/C", usd: 16, libres: 22, anden: "03", estado: "PROGRAMADO", stClass: "st-ok" },
    { id: "v7", origen: "Mérida", oSlug: "merida", oCode: "MRD", destino: "Guanare", dSlug: "guanare", dCode: "GUQ", termO: "Terminal de Mérida", termD: "Terminal de Guanare", hora: "17:30", hora12: "05:30 PM", fecha: day3, fechaTxt: "EN 2 DÍAS", dur: "4h 20m", operador: "Transporte Barinas C.A.", bus: "Semi-cama · A/C", usd: 15, libres: 25, anden: "06", estado: "PROGRAMADO", stClass: "st-ok" },
    { id: "v8", origen: "Valencia", oSlug: "valencia", oCode: "VLN", destino: "Mérida", dSlug: "merida", dCode: "MRD", termO: "Big Low Center", termD: "Terminal de Mérida", hora: "19:00", hora12: "07:00 PM", fecha: tomorrow, fechaTxt: "MAÑANA", dur: "8h 30m", operador: "Transporte Barinas C.A.", bus: "Semi-cama · A/C", usd: 30, libres: 4, anden: "11", estado: "ÚLTIMOS PUESTOS", stClass: "st-warn" },
  ];
}

export function buildPackages(now = new Date()) {
  const f = (days) => futureIso(days, now);
  return [
    {
      id: "pkg-morrocoy",
      destino: "tucacas",
      oSlug: "valencia",
      dSlug: "tucacas",
      oName: "Valencia",
      oCode: "VLN",
      dName: "Morrocoy",
      dCode: "TUC",
      label: "Tucacas (Morrocoy), Falcón",
      categoria: "playa",
      tipo: "FULL_DAY",
      tipoTxt: "Full Day · 14h",
      badge: "⭐ Top ventas",
      badgeClass: "pkg-badge-gold",
      rating: 4.9,
      reviews: 218,
      operador: "EnBus Experiencias · Guía certificado",
      titulo: "Full Day Cayo Sombrero — P.N. Morrocoy",
      usd: 45,
      imgFallback: getCityArt("tucacas"),
      imgMain: "https://commons.wikimedia.org/wiki/Special:FilePath/CAYO_MUERTO_-_PARQUE_NACIONAL_MORROCOY.jpg?width=900",
      gallery: [
        "https://commons.wikimedia.org/wiki/Special:FilePath/CAYO_MUERTO_-_PARQUE_NACIONAL_MORROCOY.jpg?width=900",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Morrocoy_Edo_Falcon.jpg?width=600",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Cayo_Sombrero,_Parque_Nacional_Morrocoy,_Estado_Falcon,_Venezuela..jpg?width=600",
      ],
      inclusionsShort: ["🚌 Bus A/C ida y vuelta", "🚤 Lancha a Cayo Sombrero", "🍽️ Almuerzo playero", "⛱️ Toldo y sillas"],
      meetingPoint: "Terminal Big Low Center · Puerta Norte (Valencia)",
      meetingNote: "Encuentro 05:40 AM · Salida puntual 06:00 AM. Retorno 08:00 PM.",
      dates: [
        { iso: f(28), label: `Sáb ${fmtDayMonthEs(f(28))}`, short: fmtDayMonthEs(f(28)).toUpperCase(), hora12: "06:00 AM", cupos: 6 },
        { iso: f(35), label: `Sáb ${fmtDayMonthEs(f(35))}`, short: fmtDayMonthEs(f(35)).toUpperCase(), hora12: "06:00 AM", cupos: 11 },
        { iso: f(42), label: `Sáb ${fmtDayMonthEs(f(42))}`, short: fmtDayMonthEs(f(42)).toUpperCase(), hora12: "06:00 AM", cupos: 14 },
      ],
      itinerary: [
        { time: "06:00 AM", title: "Abordaje en unidad ejecutiva EnBus (Valencia)", desc: "Salida puntual desde Big Low Center con aire acondicionado, hidratación ligera y coordinador a bordo." },
        { time: "08:15 AM", title: "Embarque en lancha deportiva (Tucacas)", desc: "Traslado panorámico por los manglares del Parque Nacional Morrocoy directo a Cayo Sombrero." },
        { time: "09:00 AM – 04:00 PM", title: "Día libre en Cayo Sombrero + Almuerzo", desc: "Toldo reservado, sillas, tiempo libre en las dos playas del cayo y almuerzo tradicional incluido." },
        { time: "04:30 PM – 08:00 PM", title: "Retorno en lancha y bus directo a Valencia", desc: "Llegada al mismo punto de salida con seguimiento en vivo por WhatsApp." },
      ],
      includes: ["Transporte terrestre ejecutivo ida y vuelta desde Valencia", "Traslado marítimo en lancha certificada", "Almuerzo tradicional (pescado o pollo) + bebida", "Toldo compartido y 2 sillas por pareja", "Guía EnBus y seguro de viaje"],
      excludes: ["Desayuno en ruta", "Bebidas alcohólicas o snacks extra", "Equipo de snorkel (alquiler opcional USD 5)"],
    },
    {
      id: "pkg-choroni",
      destino: "choroni",
      oSlug: "maracay",
      dSlug: "choroni",
      oName: "Maracay",
      oCode: "MAR",
      dName: "Choroní",
      dCode: "CHR",
      label: "Choroní, Aragua",
      categoria: "playa",
      tipo: "VARIOS_DIAS",
      tipoTxt: "2D / 1N",
      badge: "Últimos 4 cupos",
      badgeClass: "pkg-badge-coral",
      rating: 4.8,
      reviews: 164,
      operador: "Costa & Cacao Aliado EnBus",
      titulo: "Escapada a Playa Grande, Malecón y Choroní",
      usd: 85,
      imgFallback: getCityArt("choroni"),
      imgMain: "https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=900",
      gallery: [
        "https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=900",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_in_Choroni.jpg?width=600",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande_-_Choroni.JPG?width=600",
      ],
      inclusionsShort: ["🚌 Traslado Henri Pittier", "🏨 Posada colonial 1N", "🍳 Desayuno criollo", "🥁 Tarde de Malecón"],
      meetingPoint: "Terminal Central de Maracay · Andén Costa",
      meetingNote: "Encuentro 07:00 AM · Unidades autorizadas para montaña Henri Pittier.",
      dates: [
        { iso: f(24), label: `Sáb ${fmtDayMonthEs(f(24))} (2D/1N)`, short: fmtDayMonthEs(f(24)).toUpperCase(), hora12: "07:30 AM", cupos: 4 },
        { iso: f(38), label: `Sáb ${fmtDayMonthEs(f(38))} (2D/1N)`, short: fmtDayMonthEs(f(38)).toUpperCase(), hora12: "07:30 AM", cupos: 9 },
      ],
      itinerary: [
        { time: "Día 1 · 07:30 AM", title: "Salida desde Maracay por el P.N. Henri Pittier", desc: "Parada fotográfica en el mirador de la selva nublada y llegada a Puerto Colombia." },
        { time: "Día 1 · 11:00 AM", title: "Check-in en posada + Playa Grande", desc: "Tarde completa entre cocoteros, olas turquesa y atardecer con tambores en el Malecón." },
        { time: "Día 2 · 08:30 AM", title: "Desayuno criollo y ruta del cacao", desc: "Degustación artesanal de chocolate de Chuao/Choroní y paseo por casas coloniales." },
        { time: "Día 2 · 03:00 PM", title: "Retorno garantizado a Maracay", desc: "Llegada estimada a las 05:30 PM al terminal." },
      ],
      includes: ["Traslado ida y vuelta desde Maracay", "1 noche en posada colonial con A/C y piscina", "Desayuno criollo del domingo", "Recorrido guiado por Puerto Colombia y cacao", "Asistencia 24/7 por WhatsApp"],
      excludes: ["Almuerzos y cenas", "Lancha opcional a Chuao (USD 15 ida y vuelta)", "Gastos personales"],
    },
    {
      id: "pkg-merida",
      destino: "merida",
      oSlug: "valencia",
      dSlug: "merida",
      oName: "Valencia",
      oCode: "VLN",
      dName: "Mérida",
      dCode: "MRD",
      label: "Mérida, Mérida",
      categoria: "montana",
      tipo: "VARIOS_DIAS",
      tipoTxt: "3D / 2N",
      badge: "⭐ Favorito Andes",
      badgeClass: "pkg-badge-gold",
      rating: 4.9,
      reviews: 193,
      operador: "Andes Express · Aliado EnBus",
      titulo: "Fin de Semana Andino: Mukumbarí y Mucubají",
      usd: 145,
      imgFallback: getCityArt("merida"),
      imgMain: "https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_M%C3%A9rida_(Venezuela).jpg?width=900",
      gallery: [
        "https://commons.wikimedia.org/wiki/Special:FilePath/Sierra_Nevada_de_M%C3%A9rida_(Venezuela).jpg?width=900",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Teleferico_de_Merida.jpg?width=600",
        "https://commons.wikimedia.org/wiki/Special:FilePath/PicoBolivar.jpg?width=600",
      ],
      inclusionsShort: ["🚌 Bus semi-cama ida/vuelta", "🏨 Hotel céntrico 2N", "🏔️ Tour Páramo Mucubají", "🍽️ 2 desayunos andinos"],
      meetingPoint: "Terminal Big Low Center (Valencia) · Salida nocturna",
      meetingNote: "Salida viernes 07:00 PM en bus semi-cama para amanecer en los Andes.",
      dates: [
        { iso: f(36), label: `Vie ${fmtDayMonthEs(f(36))} (3D/2N)`, short: fmtDayMonthEs(f(36)).toUpperCase(), hora12: "07:00 PM", cupos: 8 },
        { iso: f(45), label: `Vie ${fmtDayMonthEs(f(45))} (3D/2N)`, short: fmtDayMonthEs(f(45)).toUpperCase(), hora12: "07:00 PM", cupos: 12 },
      ],
      itinerary: [
        { time: "Día 1 · Mañana", title: "Llegada a Mérida y desayuno con pizca andina", desc: "Recepción en el terminal, check-in y caminata guiada por el casco histórico y Heladería Coromoto." },
        { time: "Día 2 · 08:00 AM", title: "Expedición Páramo de Mucubají y Collado del Cóndor", desc: "Visita a la laguna glaciar a 3.540 msnm, capilla de piedra de San Rafael y chocolate caliente." },
        { time: "Día 3 · 08:30 AM", title: "Mañana en Teleférico Mukumbarí y Mercado Principal", desc: "Tiempo libre para subir al sistema teleférico más alto del mundo y comprar artesanías." },
        { time: "Día 3 · 06:00 PM", title: "Retorno en bus semi-cama a Valencia", desc: "Viaje nocturno cómodo con 2 maletas incluidas." },
      ],
      includes: ["Pasajes ida y vuelta en bus semi-cama desde Valencia", "2 noches de hospedaje verificado en Mérida", "2 desayunos típicos andinos", "Excursión guiada al Páramo de Mucubají", "Seguro de pasajero y soporte EnBus"],
      excludes: ["Entrada al Teleférico Mukumbarí (se gestiona sin cola)", "Almuerzos y cenas", "Ropa térmica"],
    },
    {
      id: "pkg-coro",
      destino: "coro",
      oSlug: "barquisimeto",
      dSlug: "coro",
      oName: "Barquisimeto",
      oCode: "BRM",
      dName: "Coro",
      dCode: "CZE",
      label: "Coro, Falcón",
      categoria: "cultura",
      tipo: "VARIOS_DIAS",
      tipoTxt: "2D / 1N",
      badge: "Patrimonio UNESCO",
      badgeClass: "pkg-badge-dark",
      rating: 4.7,
      reviews: 88,
      operador: "Falcón Ruta Cultural",
      titulo: "Expedición Médanos de Coro y Casco Histórico",
      usd: 92,
      imgFallback: getCityArt("coro"),
      imgMain: "https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=900",
      gallery: [
        "https://commons.wikimedia.org/wiki/Special:FilePath/MedanosdeCoro.jpg?width=900",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Calle_en_Coro_2.JPG?width=600",
        "https://images.unsplash.com/photo-1509316975850-ff9c5deb0cd9?auto=format&fit=crop&w=600&q=80",
      ],
      inclusionsShort: ["🚌 Bus ejecutivo ida/vuelta", "🏜️ Atardecer en Médanos", "🏨 Posada colonial 1N", "🏛️ Tour UNESCO"],
      meetingPoint: "Terminal de Pasajeros de Barquisimeto · Andén Falcón",
      meetingNote: "Salida sábado 06:30 AM · Retorno domingo 04:00 PM.",
      dates: [
        { iso: f(30), label: `Sáb ${fmtDayMonthEs(f(30))} (2D/1N)`, short: fmtDayMonthEs(f(30)).toUpperCase(), hora12: "06:30 AM", cupos: 10 },
        { iso: f(44), label: `Sáb ${fmtDayMonthEs(f(44))} (2D/1N)`, short: fmtDayMonthEs(f(44)).toUpperCase(), hora12: "06:30 AM", cupos: 14 },
      ],
      itinerary: [
        { time: "Día 1 · 11:00 AM", title: "Llegada a Coro y paseo colonial UNESCO", desc: "Recorrido guiado por las casas de bahareque, Balcón de los Arcaya y Catedral." },
        { time: "Día 1 · 04:30 PM", title: "Atardecer dorado en el P.N. Médanos de Coro", desc: "Sesión fotográfica en las dunas más icónicas de Venezuela con guía local." },
        { time: "Día 2 · 09:00 AM", title: "Visita a La Vela de Coro y retorno a Barquisimeto", desc: "Desayuno incluido, paseo costero en La Vela y regreso directo." },
      ],
      includes: ["Bus ejecutivo ida y vuelta desde Barquisimeto", "1 noche en posada colonial", "Desayuno del domingo", "Tour guiado casco histórico + Médanos"],
      excludes: ["Almuerzos y cenas", "Tablas de sandboard (opcional)"],
    },
    {
      id: "pkg-guayana",
      destino: "puerto-ordaz",
      oSlug: "caracas",
      dSlug: "puerto-ordaz",
      oName: "Caracas",
      oCode: "CCS",
      dName: "Puerto Ordaz",
      dCode: "PZO",
      label: "Puerto Ordaz, Bolívar",
      categoria: "aventura",
      tipo: "VARIOS_DIAS",
      tipoTxt: "2D / 1N",
      badge: "🌿 Naturaleza épica",
      badgeClass: "pkg-badge-dark",
      rating: 4.8,
      reviews: 74,
      operador: "Guayana Aventura · Aliado EnBus",
      titulo: "Aventura Guayana: Salto La Llovizna y Cachamay",
      usd: 115,
      imgFallback: getCityArt("puerto-ordaz"),
      imgMain: "https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=900",
      gallery: [
        "https://commons.wikimedia.org/wiki/Special:FilePath/Parque_La_Llovizna.jpg?width=900",
        "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=600&q=80",
        "https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=600&q=80",
      ],
      inclusionsShort: ["🚌 Bus cama ida/vuelta", "🌊 Parque La Llovizna", "🚤 Paseo Orinoco-Caroní", "🏨 Hotel 1N"],
      meetingPoint: "Terminal de Oriente (Caracas) · Salida nocturna",
      meetingNote: "Encuentro 07:30 PM · Bus gran turismo con Wi-Fi y mantas.",
      dates: [
        { iso: f(32), label: `Vie ${fmtDayMonthEs(f(32))} (2D/1N)`, short: fmtDayMonthEs(f(32)).toUpperCase(), hora12: "08:00 PM", cupos: 7 },
        { iso: f(46), label: `Vie ${fmtDayMonthEs(f(46))} (2D/1N)`, short: fmtDayMonthEs(f(46)).toUpperCase(), hora12: "08:00 PM", cupos: 13 },
      ],
      itinerary: [
        { time: "Día 1 · 08:30 AM", title: "Parque La Llovizna y sus cascadas", desc: "Senderismo ligero por puentes colgantes, miradores y selva de galería." },
        { time: "Día 1 · 02:30 PM", title: "Encuentro del Orinoco y el Caroní", desc: "Navegación guiada por la confluencia de los dos ríos más grandes del país." },
        { time: "Día 2 · 09:00 AM", title: "Parque Cachamay y retorno a Caracas", desc: "Desayuno incluido, visita a los saltos de Cachamay y regreso." },
      ],
      includes: ["Bus Gran Turismo ida y vuelta desde Caracas", "1 noche de hotel 3★ en Puerto Ordaz", "Desayuno incluido", "Paseo fluvial Orinoco–Caroní", "Entradas y guía certificado"],
      excludes: ["Almuerzos y cenas", "Propinas opcionales"],
    },
    {
      id: "pkg-pittier",
      destino: "maracay",
      oSlug: "valencia",
      dSlug: "maracay",
      oName: "Valencia",
      oCode: "VLN",
      dName: "Henri Pittier",
      dCode: "MAR",
      label: "Maracay / Henri Pittier, Aragua",
      categoria: "aventura",
      tipo: "FULL_DAY",
      tipoTxt: "Full Day · 12h",
      badge: "⚡ Nuevo Full Day",
      badgeClass: "pkg-badge-gold",
      rating: 4.8,
      reviews: 112,
      operador: "EcoAndar Venezuela",
      titulo: "Ruta del Cacao, Selva Nublada y Costa",
      usd: 52,
      imgFallback: getCityArt("maracay"),
      imgMain: "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=900&q=80",
      gallery: [
        "https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=900&q=80",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Playa_Grande-Choroni.jpg?width=600",
        "https://commons.wikimedia.org/wiki/Special:FilePath/Teatro_de_la_%C3%93pera_de_Maracay.jpg?width=600",
      ],
      inclusionsShort: ["🚌 Traslado A/C", "🍫 Cata de cacao", "🌿 Senderismo guiado", "🍽️ Almuerzo incluido"],
      meetingPoint: "Redoma de Guaparo / Big Low Center (Valencia)",
      meetingNote: "Salida 06:30 AM · Regreso 06:30 PM el mismo día.",
      dates: [
        { iso: f(22), label: `Dom ${fmtDayMonthEs(f(22))}`, short: fmtDayMonthEs(f(22)).toUpperCase(), hora12: "06:30 AM", cupos: 9 },
        { iso: f(36), label: `Sáb ${fmtDayMonthEs(f(36))}`, short: fmtDayMonthEs(f(36)).toUpperCase(), hora12: "06:30 AM", cupos: 15 },
      ],
      itinerary: [
        { time: "06:30 AM", title: "Salida desde Valencia hacia Maracay", desc: "Ascenso panorámico al Parque Nacional Henri Pittier." },
        { time: "09:00 AM", title: "Senderismo interpretativo en selva nublada", desc: "Avistamiento de aves y parada en Estación Biológica Rancho Grande." },
        { time: "12:30 PM", title: "Hacienda cacaotera + almuerzo tradicional", desc: "Cata de chocolate artesanal venezolano y tarde libre junto al río." },
        { time: "04:30 PM", title: "Retorno directo a Valencia", desc: "Llegada estimada 06:30 PM." },
      ],
      includes: ["Traslado ida y vuelta desde Valencia en unidad con A/C", "Guía naturalista certificado", "Cata de cacao y chocolate artesanal", "Almuerzo tradicional + hidratación"],
      excludes: ["Desayuno", "Compras de artesanía"],
    },
  ];
}

export const FAQS = [
  {
    q: "¿Cómo funciona el pago en bolívares a tasa BCV?",
    a: "El precio está anclado en USD y se convierte automáticamente a tasa oficial BCV del día. Pagas directo a la cooperativa sin recargos de plataforma.",
  },
  {
    q: "¿Cuánto dura la reserva del asiento?",
    a: "Tu puesto se bloquea 30 minutos mientras haces el Pago Móvil o completas tu pago en taquilla.",
  },
  {
    q: "¿Cómo funcionan las cuotas en paquetes turísticos?",
    a: "En salidas con al menos 14 días de anticipación puedes apartar con una inicial desde el 30% y dividir el resto en cuotas semanales o quincenales, siempre con la última cuota 7 días antes del viaje.",
  },
  {
    q: "¿Cómo elimino mi cuenta sin la app móvil?",
    a: "Usa el formulario web de esta misma página: procesamos la baja en 24–48 h con confirmación por correo.",
  },
];
