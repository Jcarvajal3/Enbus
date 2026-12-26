import { NextRequest, NextResponse } from "next/server";
import { insertLeadsDeduplicated } from "@/lib/db";
import { scrapeGoogleMaps } from "@/lib/scraper";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const query = String(body.query || "").trim();
    const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 100);

    if (!query || query.length < 3) {
      return NextResponse.json(
        { error: "Ingresa una búsqueda válida (ej: 'agencia de viajes Mérida')." },
        { status: 400 }
      );
    }

    const scraped = await scrapeGoogleMaps(query, limit);
    const { inserted, duplicates } = insertLeadsDeduplicated(scraped, "Google Maps");

    return NextResponse.json({
      ok: true,
      query,
      scraped: scraped.length,
      inserted,
      duplicates,
    });
  } catch (error) {
    console.error("POST /api/scrape error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `Error ejecutando scraper de Google Maps: ${error.message}`
            : "Error ejecutando scraper de Google Maps",
      },
      { status: 500 }
    );
  }
}
