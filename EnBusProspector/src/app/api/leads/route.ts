import { NextRequest, NextResponse } from "next/server";
import { getDb, insertLeadsDeduplicated, type Lead } from "@/lib/db";
import { cleanVenezuelanPhone, detectMeetingType, extractCity } from "@/lib/phone";

export async function GET(request: NextRequest) {
  try {
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status") || "";
    const meetingType = searchParams.get("meeting_type") || "";
    const city = searchParams.get("city") || "";
    const q = (searchParams.get("q") || "").trim();

    const where: string[] = [];
    const params: unknown[] = [];

    if (status && status !== "Todos") {
      where.push("status = ?");
      params.push(status);
    }
    if (meetingType && meetingType !== "Todos") {
      where.push("meeting_type = ?");
      params.push(meetingType);
    }
    if (city && city !== "Todas") {
      where.push("city = ?");
      params.push(city);
    }
    if (q) {
      where.push(
        "(company LIKE ? OR category LIKE ? OR city LIKE ? OR address LIKE ? OR phone_clean LIKE ? OR notes LIKE ?)"
      );
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern, pattern, pattern);
    }

    const sql = `SELECT * FROM leads ${
      where.length ? "WHERE " + where.join(" AND ") : ""
    } ORDER BY id DESC`;

    const leads = db.prepare(sql).all(...params) as Lead[];
    const cities = (
      db
        .prepare("SELECT DISTINCT city FROM leads WHERE city != '' ORDER BY city ASC")
        .all() as Array<{ city: string }>
    ).map((r) => r.city);

    const allLeads = db.prepare("SELECT status, meeting_type, phone_type, next_follow_up FROM leads").all() as Array<{
      status: string;
      meeting_type: string;
      phone_type: string;
      next_follow_up: string | null;
    }>;

    const today = new Date().toISOString().slice(0, 10);
    const stats = {
      total: allLeads.length,
      whatsapp: allLeads.filter((l) => l.phone_type === "whatsapp").length,
      presencial: allLeads.filter((l) => l.meeting_type === "Presencial").length,
      videollamada: allLeads.filter((l) => l.meeting_type === "Videollamada").length,
      contactados: allLeads.filter((l) => l.status !== "Nuevo" && l.status !== "Descartado").length,
      vencidos: allLeads.filter(
        (l) =>
          l.next_follow_up &&
          l.next_follow_up < today &&
          l.status !== "Descartado" &&
          l.status !== "Piloto Activo"
      ).length,
    };

    return NextResponse.json({ leads, cities, stats });
  } catch (error) {
    console.error("GET /api/leads error:", error);
    return NextResponse.json(
      { error: "Error consultando prospectos" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const company = String(body.company || "").trim();
    if (!company) {
      return NextResponse.json(
        { error: "El nombre de la empresa es obligatorio" },
        { status: 400 }
      );
    }

    const phoneRaw = String(body.phone_raw || "").trim();
    const cleaned = cleanVenezuelanPhone(phoneRaw);
    const address = String(body.address || "").trim();
    const city = String(body.city || "").trim() || extractCity(address, company);
    const meetingType =
      body.meeting_type === "Presencial" || body.meeting_type === "Videollamada"
        ? body.meeting_type
        : detectMeetingType(address, city);

    const res = insertLeadsDeduplicated(
      [
        {
          company,
          category: String(body.category || "Transporte / Turismo").trim(),
          phone_raw: phoneRaw,
          phone_clean: cleaned.normalized,
          phone_type: cleaned.type,
          address,
          city,
          website: String(body.website || "").trim(),
          rating: String(body.rating || "").trim(),
          meeting_type: meetingType,
        },
      ],
      "Manual"
    );

    if (res.inserted === 0) {
      return NextResponse.json(
        { error: "Ya existe un prospecto con ese teléfono o empresa en esa ciudad." },
        { status: 409 }
      );
    }

    return NextResponse.json({ ok: true, ...res }, { status: 201 });
  } catch (error) {
    console.error("POST /api/leads error:", error);
    return NextResponse.json(
      { error: "Error guardando prospecto" },
      { status: 500 }
    );
  }
}
