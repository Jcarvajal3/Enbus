import { cleanVenezuelanPhone, detectMeetingType, extractCity, normalizeText } from "./phone";

export interface ParsedLeadInput {
  company: string;
  category: string;
  phone_raw: string;
  phone_clean: string;
  phone_type: "whatsapp" | "solo_llamada" | "sin_telefono";
  address: string;
  city: string;
  website: string;
  rating: string;
  meeting_type: "Presencial" | "Videollamada";
}

/**
 * Parser CSV compatible con RFC-4180 e Instant Data Scraper (comas o punto y coma, comillas y BOM).
 */
export function parseCsvRows(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  // Detectar delimitador en la primera línea
  const firstLine = clean.split(/\r?\n/)[0] || "";
  const delimiter =
    (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field.trim());
        field = "";
      } else if (ch === "\n") {
        row.push(field.trim());
        if (row.some((cell) => cell.length > 0)) rows.push(row);
        row = [];
        field = "";
      } else if (ch !== "\r") {
        field += ch;
      }
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) rows.push(row);

  return rows;
}

function findHeaderIndex(headers: string[], candidates: string[]): number {
  const normHeaders = headers.map((h) => normalizeText(h));
  for (const cand of candidates) {
    const idx = normHeaders.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Convierte filas de CSV (estándar o Instant Data Scraper) en leads limpios de Venezuela.
 */
export function mapCsvToLeads(csvText: string, defaultCity?: string): ParsedLeadInput[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];

  const headers = rows[0];
  const idxCompany = findHeaderIndex(headers, [
    "empresa",
    "nombre",
    "company",
    "title",
    "name",
    "qbf1pd",
    "negocio",
  ]);
  const idxCategory = findHeaderIndex(headers, [
    "categoria",
    "category",
    "rubro",
    "tipo",
    "w4efsd",
  ]);
  const idxPhone = findHeaderIndex(headers, [
    "telefono",
    "phone",
    "whatsapp",
    "celular",
    "movil",
    "usdlk",
    "contacto",
  ]);
  const idxAddress = findHeaderIndex(headers, [
    "direccion",
    "address",
    "ubicacion",
    "location",
    "domicilio",
  ]);
  const idxCity = findHeaderIndex(headers, ["ciudad", "city", "estado", "municipio"]);
  const idxWebsite = findHeaderIndex(headers, [
    "sitio web",
    "website",
    "web",
    "url",
    "enlace",
    "href",
  ]);
  const idxRating = findHeaderIndex(headers, [
    "calificacion",
    "rating",
    "estrellas",
    "stars",
    "mw4etd",
  ]);

  const leads: ParsedLeadInput[] = [];

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const company =
      (idxCompany >= 0 ? cols[idxCompany] : cols[0])?.trim() || "";
    if (!company || company.length < 2) continue;

    let phoneRaw = idxPhone >= 0 ? cols[idxPhone] || "" : "";
    // Respaldo Instant Data Scraper: buscar patrón de teléfono venezolano en cualquier celda
    if (!phoneRaw) {
      for (const cell of cols) {
        if (/(?:\+?58|0)(?:412|414|424|416|426|2\d{2})[\s.-]?\d{3}[\s.-]?\d{4}/.test(cell)) {
          phoneRaw = cell;
          break;
        }
      }
    }

    const cleaned = cleanVenezuelanPhone(phoneRaw);
    const address = idxAddress >= 0 ? cols[idxAddress] || "" : "";
    const explicitCity = idxCity >= 0 ? cols[idxCity] || "" : "";
    const city = explicitCity || extractCity(address, `${company} ${defaultCity ?? ""}`);
    const category = (idxCategory >= 0 ? cols[idxCategory] : "") || "Transporte / Turismo";
    const website = idxWebsite >= 0 ? cols[idxWebsite] || "" : "";
    const rating = idxRating >= 0 ? cols[idxRating] || "" : "";

    leads.push({
      company,
      category,
      phone_raw: phoneRaw,
      phone_clean: cleaned.normalized,
      phone_type: cleaned.type,
      address,
      city,
      website,
      rating,
      meeting_type: detectMeetingType(address, city),
    });
  }

  return leads;
}

export function escapeCsvCell(value: unknown): string {
  const s = value == null ? "" : String(value);
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
