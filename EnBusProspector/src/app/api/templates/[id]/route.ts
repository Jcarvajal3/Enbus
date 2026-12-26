import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const tplId = Number(id);
    if (!Number.isInteger(tplId) || tplId <= 0) {
      return NextResponse.json({ error: "ID de plantilla inválido" }, { status: 400 });
    }

    const body = await request.json();
    const name = String(body.name || "").trim();
    const text = String(body.body || "").trim();

    if (!name || !text) {
      return NextResponse.json(
        { error: "Nombre y contenido de plantilla son obligatorios" },
        { status: 400 }
      );
    }

    const db = getDb();
    db.prepare(
      "UPDATE templates SET name = ?, body = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(name, text, tplId);

    const updated = db.prepare("SELECT * FROM templates WHERE id = ?").get(tplId);
    return NextResponse.json({ template: updated });
  } catch (error) {
    console.error("PUT /api/templates/[id] error:", error);
    return NextResponse.json({ error: "Error guardando plantilla" }, { status: 500 });
  }
}
