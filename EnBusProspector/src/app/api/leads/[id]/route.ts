import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

const ALLOWED_STATUSES = new Set([
  "Nuevo",
  "Contactado",
  "Interesado",
  "Reunión Agendada",
  "Piloto Activo",
  "Descartado",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId) || leadId <= 0) {
      return NextResponse.json({ error: "ID inválido" }, { status: 400 });
    }

    const body = await request.json();
    const updates: string[] = [];
    const params: unknown[] = [];

    if (typeof body.status === "string" && ALLOWED_STATUSES.has(body.status)) {
      updates.push("status = ?");
      params.push(body.status);
    }
    if (body.meeting_type === "Presencial" || body.meeting_type === "Videollamada") {
      updates.push("meeting_type = ?");
      params.push(body.meeting_type);
    }
    if (typeof body.notes === "string") {
      updates.push("notes = ?");
      params.push(body.notes);
    }
    if (body.next_follow_up === null || typeof body.next_follow_up === "string") {
      updates.push("next_follow_up = ?");
      params.push(body.next_follow_up || null);
    }
    if (typeof body.contacted_at === "string") {
      updates.push("contacted_at = ?");
      params.push(body.contacted_at);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: "Sin campos válidos para actualizar" }, { status: 400 });
    }

    updates.push("updated_at = datetime('now')");
    params.push(leadId);

    const db = getDb();
    db.prepare(`UPDATE leads SET ${updates.join(", ")} WHERE id = ?`).run(...params);
    const updated = db.prepare("SELECT * FROM leads WHERE id = ?").get(leadId);

    if (!updated) {
      return NextResponse.json({ error: "Prospecto no encontrado" }, { status: 404 });
    }

    return NextResponse.json({ lead: updated });
  } catch (error) {
    console.error("PATCH /api/leads/[id] error:", error);
    return NextResponse.json({ error: "Error actualizando prospecto" }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId) || leadId <= 0) {
      return NextResponse.json({ error: "ID inválido" }, { status: 400 });
    }
    const db = getDb();
    db.prepare("DELETE FROM leads WHERE id = ?").run(leadId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("DELETE /api/leads/[id] error:", error);
    return NextResponse.json({ error: "Error eliminando prospecto" }, { status: 500 });
  }
}
