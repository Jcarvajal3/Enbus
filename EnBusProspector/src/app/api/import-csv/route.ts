import { NextRequest, NextResponse } from "next/server";
import { mapCsvToLeads } from "@/lib/csv";
import { insertLeadsDeduplicated } from "@/lib/db";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const csvText = String(body.csvText || "");
    const defaultCity = String(body.defaultCity || "").trim();

    if (!csvText.trim()) {
      return NextResponse.json({ error: "El archivo CSV está vacío." }, { status: 400 });
    }

    const parsed = mapCsvToLeads(csvText, defaultCity);
    if (parsed.length === 0) {
      return NextResponse.json(
        { error: "No se detectaron filas válidas en el CSV. Verifica los encabezados." },
        { status: 400 }
      );
    }

    const { inserted, duplicates } = insertLeadsDeduplicated(parsed, "CSV");

    return NextResponse.json({
      ok: true,
      parsed: parsed.length,
      inserted,
      duplicates,
    });
  } catch (error) {
    console.error("POST /api/import-csv error:", error);
    return NextResponse.json({ error: "Error importando CSV" }, { status: 500 });
  }
}
