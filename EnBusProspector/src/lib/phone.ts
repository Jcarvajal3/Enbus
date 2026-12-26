export type PhoneType = "whatsapp" | "solo_llamada" | "sin_telefono";
export type MeetingType = "Presencial" | "Videollamada";

export interface CleanedPhone {
  normalized: string; // e.g. 584141234567 or 582742521234 or ""
  display: string;
  type: PhoneType;
}

const VE_MOBILE_PREFIXES = new Set(["412", "414", "424", "416", "426"]);

/**
 * Limpia y normaliza cualquier teléfono venezolano al formato internacional `584XXXXXXXXX`.
 * - Móviles (0412, 0414, 0424, 0416, 0426) -> `whatsapp`
 * - Fijos (02XX...) -> `solo_llamada`
 * - Vacío o inválido -> `sin_telefono`
 */
export function cleanVenezuelanPhone(raw?: string | null): CleanedPhone {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { normalized: "", display: "", type: "sin_telefono" };
  }

  let digits = trimmed.replace(/\D/g, "");
  if (!digits) {
    return { normalized: "", display: trimmed, type: "sin_telefono" };
  }

  // Quitar prefijo internacional 0058 o 58
  if (digits.startsWith("0058")) {
    digits = digits.slice(4);
  } else if (digits.startsWith("58") && digits.length >= 11) {
    digits = digits.slice(2);
  }

  // Quitar 0 inicial local (ej. 0414 -> 414, 0274 -> 274)
  if (digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  // Validar móvil venezolano: 10 dígitos empezando por 412/414/424/416/426
  if (digits.length === 10 && VE_MOBILE_PREFIXES.has(digits.slice(0, 3))) {
    const normalized = `58${digits}`;
    const display = `+58 ${digits.slice(0, 3)}-${digits.slice(3)}`;
    return { normalized, display, type: "whatsapp" };
  }

  // Validar teléfono fijo venezolano: 10 dígitos empezando por 2 (ej. 212, 274, 273, 241)
  if (digits.length === 10 && digits.startsWith("2")) {
    const normalized = `58${digits}`;
    const display = `0${digits.slice(0, 3)}-${digits.slice(3)}`;
    return { normalized, display, type: "solo_llamada" };
  }

  // Si tiene 7 dígitos locales sin código de área, asumir fijo solo llamada
  if (digits.length === 7) {
    return { normalized: digits, display: trimmed, type: "solo_llamada" };
  }

  // Caso raro: intentar detectar un número móvil embebido dentro de una cadena larga
  const embeddedMobile = trimmed.replace(/\D/g, "").match(/(?:58)?0?(412|414|424|416|426)(\d{7})/);
  if (embeddedMobile) {
    const normalized = `58${embeddedMobile[1]}${embeddedMobile[2]}`;
    const display = `+58 ${embeddedMobile[1]}-${embeddedMobile[2]}`;
    return { normalized, display, type: "whatsapp" };
  }

  return { normalized: digits, display: trimmed, type: "solo_llamada" };
}

export function normalizeText(str: string): string {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Segmentación inteligente:
 * - Si dirección o ciudad contiene "Mérida" o "Barinas" -> Presencial
 * - Cualquier otra ciudad -> Videollamada
 */
export function detectMeetingType(address?: string | null, city?: string | null): MeetingType {
  const combined = normalizeText(`${city ?? ""} ${address ?? ""}`);
  if (combined.includes("merida") || combined.includes("barinas")) {
    return "Presencial";
  }
  return "Videollamada";
}

const KNOWN_VE_CITIES: Array<{ key: string; label: string }> = [
  { key: "merida", label: "Mérida" },
  { key: "barinas", label: "Barinas" },
  { key: "caracas", label: "Caracas" },
  { key: "valencia", label: "Valencia" },
  { key: "maracay", label: "Maracay" },
  { key: "barquisimeto", label: "Barquisimeto" },
  { key: "maracaibo", label: "Maracaibo" },
  { key: "san cristobal", label: "San Cristóbal" },
  { key: "puerto la cruz", label: "Puerto La Cruz" },
  { key: "barcelona", label: "Barcelona" },
  { key: "lecheria", label: "Lechería" },
  { key: "puerto ordaz", label: "Puerto Ordaz" },
  { key: "ciudad bolivar", label: "Ciudad Bolívar" },
  { key: "maturin", label: "Maturín" },
  { key: "cumana", label: "Cumaná" },
  { key: "coro", label: "Coro" },
  { key: "punto fijo", label: "Punto Fijo" },
  { key: "acarigua", label: "Acarigua" },
  { key: "guanare", label: "Guanare" },
  { key: "valera", label: "Valera" },
  { key: "trujillo", label: "Trujillo" },
  { key: "el vigia", label: "El Vigía" },
  { key: "tucacas", label: "Tucacas" },
  { key: "choroni", label: "Choroní" },
  { key: "porlamar", label: "Porlamar" },
  { key: "margarita", label: "Margarita" },
];

export function extractCity(address?: string | null, fallbackText?: string | null): string {
  const normAddr = normalizeText(address ?? "");
  for (const c of KNOWN_VE_CITIES) {
    if (normAddr.includes(c.key)) return c.label;
  }
  const normFallback = normalizeText(fallbackText ?? "");
  for (const c of KNOWN_VE_CITIES) {
    if (normFallback.includes(c.key)) return c.label;
  }
  return "Venezuela";
}

export function suggestTemplateKey(category: string, company: string, meetingType: MeetingType): string {
  if (meetingType === "Videollamada") {
    return "nacional_videollamada";
  }
  const combined = normalizeText(`${category} ${company}`);
  if (
    combined.includes("agencia") ||
    combined.includes("turismo") ||
    combined.includes("viaje") ||
    combined.includes("tour") ||
    combined.includes("posada") ||
    combined.includes("excursion")
  ) {
    return "agencia_presencial";
  }
  return "cooperativa_presencial";
}

export function buildWhatsAppMessage(
  templateBody: string,
  params: {
    empresa: string;
    ciudad: string;
    meetingType: MeetingType;
    miNombre: string;
    linkPresencial: string;
    linkVideollamada: string;
  }
): string {
  const linkAgenda =
    params.meetingType === "Presencial" ? params.linkPresencial : params.linkVideollamada;

  return templateBody
    .replace(/\{\{\s*empresa\s*\}\}/gi, params.empresa)
    .replace(/\{\{\s*ciudad\s*\}\}/gi, params.ciudad || "Venezuela")
    .replace(/\{\{\s*link_agenda\s*\}\}/gi, linkAgenda || "https://enbusve.com")
    .replace(/\{\{\s*mi_nombre\s*\}\}/gi, params.miNombre || "Adrian");
}

export function buildWhatsAppUrl(phoneClean: string, message: string): string {
  return `https://wa.me/${phoneClean}?text=${encodeURIComponent(message)}`;
}
