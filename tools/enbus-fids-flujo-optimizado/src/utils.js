const MESES_CORTOS_UPPER = [
  "ENE", "FEB", "MAR", "ABR", "MAY", "JUN",
  "JUL", "AGO", "SEP", "OCT", "NOV", "DIC",
];

const MESES_CORTOS_TITLE = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapa texto arbitrario para inserción segura en HTML o atributos. */
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export const escapeAttr = escapeHtml;

/** Normaliza texto eliminando diacríticos y espacios sobrantes para búsqueda. */
export function norm(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Devuelve una fecha YYYY-MM-DD en zona horaria de Venezuela (America/Caracas, UTC-4),
 * evitando desfases nocturnos producidos por Date.prototype.toISOString() en UTC.
 */
export function getVenezuelaIsoDate(offsetDays = 0, now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const baseIso = formatter.format(now);
  if (!offsetDays) return baseIso;
  const [y, m, d] = baseIso.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + offsetDays, 12, 0, 0));
  return shifted.toISOString().slice(0, 10);
}

export function futureIso(daysAhead, now = new Date()) {
  return getVenezuelaIsoDate(daysAhead, now);
}

export function fmtUsd(amount) {
  return (
    "USD " +
    Number(amount || 0).toLocaleString("es-VE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function fmtBs(usd, tasaBcv) {
  return (
    "Bs " +
    (Number(usd || 0) * tasaBcv).toLocaleString("es-VE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function fmtShortDate(iso) {
  const parts = String(iso || "").split("-");
  if (parts.length !== 3) return "HOY";
  const monthIdx = Number(parts[1]) - 1;
  return `${parts[2]} ${MESES_CORTOS_UPPER[monthIdx] || "DIC"}`;
}

export function fmtDayMonthEs(iso) {
  const parts = String(iso || "").split("-");
  if (parts.length !== 3) return String(iso || "");
  const monthIdx = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${MESES_CORTOS_TITLE[monthIdx] || "Ene"}`;
}

export function isValidPassengerName(name) {
  const cleaned = String(name || "").trim();
  if (cleaned.length < 3) return false;
  return /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/.test(cleaned);
}

export function isValidCedula(letra, cedula) {
  const raw = String(cedula || "").trim();
  if (letra === "P") {
    return /^[A-Za-z0-9-]{5,14}$/.test(raw);
  }
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 6 && digits.length <= 9;
}

export function isValidVePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  // Acepta 04121234567 (11 dígitos), 4121234567 (10 dígitos) o 584121234567 (12 dígitos)
  if (/^04(12|14|16|24|26)\d{7}$/.test(digits)) return true;
  if (/^4(12|14|16|24|26)\d{7}$/.test(digits)) return true;
  if (/^584(12|14|16|24|26)\d{7}$/.test(digits)) return true;
  return false;
}

export function isValidPagoMovilRef(ref) {
  const cleaned = String(ref || "").replace(/\s+/g, "");
  return /^\d{4,12}$/.test(cleaned);
}

export function isValidZelleRef(ref) {
  return String(ref || "").trim().length >= 4;
}

export function generateBoardingCode(prefix, isoDate, index = 0) {
  const parts = String(isoDate || "").split("-");
  const ddmm = parts.length === 3 ? `${parts[2]}${parts[1]}` : "0101";
  const seq = String(402 + index).padStart(3, "0");
  return `${prefix}-${ddmm}-${seq}`;
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when clipboard API is blocked (e.g. non-secure context)
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
