import { NextResponse } from "next/server";
import { getDb, type MessageTemplate } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const templates = db
      .prepare("SELECT * FROM templates ORDER BY id ASC")
      .all() as MessageTemplate[];
    return NextResponse.json({ templates });
  } catch (error) {
    console.error("GET /api/templates error:", error);
    return NextResponse.json({ error: "Error cargando plantillas" }, { status: 500 });
  }
}
