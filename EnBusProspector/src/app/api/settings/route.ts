import { NextRequest, NextResponse } from "next/server";
import { getDb, getSettings } from "@/lib/db";

export async function GET() {
  try {
    return NextResponse.json({ settings: getSettings() });
  } catch (error) {
    console.error("GET /api/settings error:", error);
    return NextResponse.json({ error: "Error cargando configuración" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const db = getDb();
    const upsert = db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    );

    if (typeof body.mi_nombre === "string") {
      upsert.run("mi_nombre", body.mi_nombre.trim() || "Adrian");
    }
    if (typeof body.link_agenda_presencial === "string") {
      upsert.run("link_agenda_presencial", body.link_agenda_presencial.trim());
    }
    if (typeof body.link_agenda_videollamada === "string") {
      upsert.run("link_agenda_videollamada", body.link_agenda_videollamada.trim());
    }

    return NextResponse.json({ settings: getSettings() });
  } catch (error) {
    console.error("PUT /api/settings error:", error);
    return NextResponse.json({ error: "Error guardando configuración" }, { status: 500 });
  }
}
