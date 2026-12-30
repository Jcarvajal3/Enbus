import { DatabaseSync } from "node:sqlite";
import fs from "fs";
import path from "path";
import { cleanVenezuelanPhone, detectMeetingType, type MeetingType, type PhoneType } from "./phone";

export type LeadStatus =
  | "Nuevo"
  | "Contactado"
  | "Interesado"
  | "Reunión Agendada"
  | "Piloto Activo"
  | "Descartado";

export interface Lead {
  id: number;
  company: string;
  category: string;
  phone_raw: string;
  phone_clean: string;
  phone_type: PhoneType;
  address: string;
  city: string;
  website: string;
  rating: string;
  meeting_type: MeetingType;
  status: LeadStatus;
  notes: string;
  next_follow_up: string | null;
  contacted_at: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface MessageTemplate {
  id: number;
  key: string;
  name: string;
  target_type: string;
  body: string;
  updated_at: string;
}

export interface AppSettings {
  mi_nombre: string;
  link_agenda_presencial: string;
  link_agenda_videollamada: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "enbus-prospector.db");

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      company TEXT NOT NULL,
      category TEXT DEFAULT '',
      phone_raw TEXT DEFAULT '',
      phone_clean TEXT DEFAULT '',
      phone_type TEXT NOT NULL DEFAULT 'sin_telefono',
      address TEXT DEFAULT '',
      city TEXT DEFAULT 'Venezuela',
      website TEXT DEFAULT '',
      rating TEXT DEFAULT '',
      meeting_type TEXT NOT NULL DEFAULT 'Videollamada',
      status TEXT NOT NULL DEFAULT 'Nuevo',
      notes TEXT DEFAULT '',
      next_follow_up TEXT,
      contacted_at TEXT,
      source TEXT DEFAULT 'Manual',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_leads_phone_clean ON leads(phone_clean);
    CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);
    CREATE INDEX IF NOT EXISTS idx_leads_city ON leads(city);

    CREATE TABLE IF NOT EXISTS templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      target_type TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  seedInitialData(db);
  dbInstance = db;
  return db;
}

function seedInitialData(db: DatabaseSync) {
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)"
  );
  insertSetting.run("mi_nombre", "Adrian");
  insertSetting.run(
    "link_agenda_presencial",
    "https://cal.com/adrian-enbus/reunion-presencial"
  );
  insertSetting.run(
    "link_agenda_videollamada",
    "https://cal.com/adrian-enbus/videollamada-15min"
  );

  const insertTpl = db.prepare(
    "INSERT OR IGNORE INTO templates (key, name, target_type, body) VALUES (?, ?, ?, ?)"
  );

  insertTpl.run(
    "cooperativa_presencial",
    "Cooperativas / Líneas de Transporte (Presencial Mérida/Barinas)",
    "Presencial · Transporte",
    "Hola equipo de {{empresa}}, soy {{mi_nombre}} de EnBus (enbusve.com). Estamos activando un piloto gratuito de 15 días en una ruta para líneas de {{ciudad}}: vendan boletos online con mapa de asientos en tiempo real y control de encomiendas sin recargos al pasajero (los pagos van directo a su cuenta a tasa BCV). ¿Me regalan 10 minutos presenciales esta semana en su oficina o taquilla del terminal para mostrárselo? Pueden elegir horario aquí: {{link_agenda}}"
  );

  insertTpl.run(
    "agencia_presencial",
    "Agencias de Viajes y Turismo (Presencial Mérida/Barinas)",
    "Presencial · Turismo",
    "Hola equipo de {{empresa}}, les saluda {{mi_nombre}} de EnBus (enbusve.com). Queremos invitarlos a publicar sus paquetes turísticos y traslados ejecutivos desde {{ciudad}} en nuestra plataforma sin costo de implementación, recibiendo pagos directos a tasa BCV y reservas organizadas. ¿Podemos hacer una visita rápida de 10 minutos en su oficina para activar sus primeros paquetes? Aquí pueden agendar el día que mejor les quede: {{link_agenda}}"
  );

  insertTpl.run(
    "nacional_videollamada",
    "Nacional (Videollamada 15 min)",
    "Videollamada · Nacional",
    "Hola equipo de {{empresa}} en {{ciudad}}, soy {{mi_nombre}} de EnBus (enbusve.com). Ayudamos a líneas de transporte, agencias y traslados en Venezuela a vender boletos, paquetes y encomiendas online sin sobreventa, sin recargos al pasajero y con cobro directo a su cuenta a tasa BCV (piloto gratuito de 15 días sin costo de implementación). ¿Agendamos una videollamada breve de 15 minutos para mostrarles el panel en vivo? {{link_agenda}}"
  );

  const countRow = db.prepare("SELECT COUNT(*) as total FROM leads").get() as { total: number };
  if (countRow.total === 0) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const inTwoDays = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

    const seedLeads = [
      {
        company: "Expresos Los Andes C.A.",
        category: "Línea de autobuses",
        phone_raw: "0414-742-8810",
        address: "Terminal de Pasajeros José Antonio Paredes, Taquilla 14, Mérida",
        city: "Mérida",
        website: "https://expresoslosandes.example.ve",
        rating: "4.6",
        status: "Nuevo" as LeadStatus,
        notes: "Operan salidas diarias Mérida -> Valencia y Caracas. Ideal para piloto de 15 días.",
        next_follow_up: yesterday,
      },
      {
        company: "Sierra Nevada Tours & Traslados",
        category: "Agencia de viajes",
        phone_raw: "+58 424 718 3392",
        address: "Av. Las Américas, C.C. Yuan Lin, Nivel PB, Mérida",
        city: "Mérida",
        website: "https://sierranevadatours.example.ve",
        rating: "4.8",
        status: "Interesado" as LeadStatus,
        notes: "Ofrecen Full Days al Páramo y traslados al aeropuerto El Vigía.",
        next_follow_up: inTwoDays,
      },
      {
        company: "Transporte Llano Alto Barinas",
        category: "Cooperativa de transporte",
        phone_raw: "0416-573-4421",
        address: "Terminal Nuestra Señora del Pilar, Módulo B, Barinas",
        city: "Barinas",
        website: "",
        rating: "4.3",
        status: "Nuevo" as LeadStatus,
        notes: "Manejan alto volumen de encomiendas Barinas <-> Valencia y Barquisimeto.",
        next_follow_up: null,
      },
      {
        company: "Caracas Executive Transfers",
        category: "Transporte ejecutivo",
        phone_raw: "0412-289-6504",
        address: "Av. Francisco de Miranda, Chacao, Caracas",
        city: "Caracas",
        website: "https://caracasexecutive.example.ve",
        rating: "4.9",
        status: "Contactado" as LeadStatus,
        notes: "Flota de vans ejecutivas aeropuerto Maiquetía - Caracas. Interesados en videollamada.",
        next_follow_up: inTwoDays,
      },
      {
        company: "Viajes & Paquetes Carabobo Express",
        category: "Agencia de viajes",
        phone_raw: "(0424) 419-7720",
        address: "Urb. El Viñedo, Calle 138, Valencia, Carabobo",
        city: "Valencia",
        website: "https://caraboboexpress.example.ve",
        rating: "4.5",
        status: "Nuevo" as LeadStatus,
        notes: "Venden paquetes semanales a Morrocoy y Choroní desde Big Low Center.",
        next_follow_up: null,
      },
    ];

    const stmt = db.prepare(`
      INSERT INTO leads (
        company, category, phone_raw, phone_clean, phone_type,
        address, city, website, rating, meeting_type, status,
        notes, next_follow_up, contacted_at, source
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Seed')
    `);

    for (const item of seedLeads) {
      const cleaned = cleanVenezuelanPhone(item.phone_raw);
      stmt.run(
        item.company,
        item.category,
        item.phone_raw,
        cleaned.normalized,
        cleaned.type,
        item.address,
        item.city,
        item.website,
        item.rating,
        detectMeetingType(item.address, item.city),
        item.status,
        item.notes,
        item.next_follow_up,
        item.status === "Contactado" ? new Date().toISOString() : null
      );
    }
  }
}

export function getSettings(): AppSettings {
  const db = getDb();
  const rows = db.prepare("SELECT key, value FROM settings").all() as Array<{
    key: string;
    value: string;
  }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    mi_nombre: map.mi_nombre || "Adrian",
    link_agenda_presencial:
      map.link_agenda_presencial || "https://cal.com/adrian-enbus/reunion-presencial",
    link_agenda_videollamada:
      map.link_agenda_videollamada || "https://cal.com/adrian-enbus/videollamada-15min",
  };
}

export function insertLeadsDeduplicated(
  items: Array<{
    company: string;
    category: string;
    phone_raw: string;
    phone_clean: string;
    phone_type: PhoneType;
    address: string;
    city: string;
    website: string;
    rating: string;
    meeting_type: MeetingType;
  }>,
  source: string
): { inserted: number; duplicates: number } {
  const db = getDb();
  const checkByPhone = db.prepare(
    "SELECT id FROM leads WHERE phone_clean != '' AND phone_clean = ? LIMIT 1"
  );
  const checkByCompanyCity = db.prepare(
    "SELECT id FROM leads WHERE LOWER(company) = LOWER(?) AND LOWER(city) = LOWER(?) LIMIT 1"
  );
  const insertStmt = db.prepare(`
    INSERT INTO leads (
      company, category, phone_raw, phone_clean, phone_type,
      address, city, website, rating, meeting_type, status, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Nuevo', ?)
  `);

  let inserted = 0;
  let duplicates = 0;

  db.exec("BEGIN");
  try {
    for (const item of items) {
      if (item.phone_clean) {
        const exists = checkByPhone.get(item.phone_clean);
        if (exists) {
          duplicates++;
          continue;
        }
      } else {
        const exists = checkByCompanyCity.get(item.company, item.city);
        if (exists) {
          duplicates++;
          continue;
        }
      }

      insertStmt.run(
        item.company,
        item.category,
        item.phone_raw,
        item.phone_clean,
        item.phone_type,
        item.address,
        item.city,
        item.website,
        item.rating,
        item.meeting_type,
        source
      );
      inserted++;
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { inserted, duplicates };
}
