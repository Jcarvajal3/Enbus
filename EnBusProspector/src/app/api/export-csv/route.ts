import { NextResponse } from "next/server";
import { escapeCsvCell } from "@/lib/csv";
import { getDb, type Lead } from "@/lib/db";

export async function GET() {
  try {
    const db = getDb();
    const leads = db.prepare("SELECT * FROM leads ORDER BY id DESC").all() as Lead[];

    const headers = [
      "ID",
      "Empresa",
      "Categoría",
      "Teléfono Original",
      "Teléfono Limpio",
      "Tipo Teléfono",
      "Ciudad",
      "Dirección",
      "Sitio Web",
      "Calificación",
      "Tipo Reunión",
      "Estado",
      "Notas",
      "Próximo Seguimiento",
      "Fecha Contactado",
      "Fuente",
      "Creado",
    ];

    const lines = [
      headers.map(escapeCsvCell).join(","),
      ...leads.map((l) =>
        [
          l.id,
          l.company,
          l.category,
          l.phone_raw,
          l.phone_clean,
          l.phone_type,
          l.city,
          l.address,
          l.website,
          l.rating,
          l.meeting_type,
          l.status,
          l.notes,
          l.next_follow_up || "",
          l.contacted_at || "",
          l.source,
          l.created_at,
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];

    const csvWithBom = "\uFEFF" + lines.join("\r\n");

    return new NextResponse(csvWithBom, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="enbus-prospector-leads-${new Date()
          .toISOString()
          .slice(0, 10)}.csv"`,
      },
    });
  } catch (error) {
    console.error("GET /api/export-csv error:", error);
    return NextResponse.json({ error: "Error exportando CSV" }, { status: 500 });
  }
}
