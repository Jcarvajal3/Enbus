import { NextResponse } from "next/server";
import { tieneModulo } from "@/lib/aliados";
import { hoyVE } from "@/lib/fechas";
import {
  extraerDesdeTextoLocal,
  normalizarDatosExtraidos,
  type DatosPaqueteExtraidos,
} from "@/lib/paquetes/extraer-flyer";
import { getUserProfile } from "@/lib/supabase/cached";
import { MIMES_FOTO_PAQUETE } from "@/lib/types/paquetes";

const MAX_BYTES_FLYER = 6 * 1024 * 1024;
const MAX_CARACTERES_TEXTO = 4000;
const MIMES_PERMITIDOS = new Set<string>(MIMES_FOTO_PAQUETE);

function construirPromptExtraccion(): string {
  const hoy = hoyVE();
  return `Eres un extractor experto de flyers y anuncios de paquetes turísticos en Venezuela para la plataforma EnBus.
Fecha actual de referencia (Venezuela): ${hoy}.

Analiza la imagen del flyer y/o el texto adjunto y devuelve ÚNICAMENTE un objeto JSON válido (sin markdown, sin comentarios) con esta estructura exacta:
{
  "titulo": "Título atractivo y claro del paquete (ej. 'Tour Chichiriviche · Parque Nacional Morrocoy', máx 120 chars)",
  "estado_destino": "Nombre del estado de Venezuela (ej. 'Falcón', 'Aragua', 'Mérida', 'Nueva Esparta', 'Anzoátegui', 'Bolívar')",
  "ciudad_destino": "Ciudad o pueblo destino en Venezuela (ej. 'Chichiriviche', 'Tucacas', 'Choroní', 'Mérida', 'Porlamar')",
  "ciudad_salida": "Primera ciudad de origen mencionada (ej. 'Caracas'), o null si no se indica",
  "punto_encuentro": "Resumen de ciudades de salida o punto de encuentro si se indica (ej. 'Salidas desde Caracas, Los Teques, Maracay y Valencia'), o null",
  "tipo_duracion": "FULL_DAY" o "MULTI_DIA",
  "duracion_dias": número entero (1 para FULL_DAY, >= 2 para MULTI_DIA),
  "duracion_noches": número entero (0 para FULL_DAY, noches para MULTI_DIA),
  "precio_usd": número decimal en dólares estadounidenses (ej. 99.99) o null si no aparece,
  "descripcion_corta": "Resumen comercial atractivo de 1-2 frases (máx 220 chars)",
  "descripcion": "Descripción completa bien redactada con los lugares a visitar y detalles del viaje (máx 1500 chars)",
  "incluye": ["Lista clara y limpia de cada servicio incluido (ej. 'Transporte A/A con WiFi', 'Hospedaje', 'Comidas', 'Lanchas a los cayos', 'Animación')"],
  "no_incluye": ["Servicios explícitamente excluidos si se mencionan, o []"],
  "itinerario": [
    { "dia": 1, "titulo": "Actividad o lugar principal", "detalle": "Detalle breve" }
  ],
  "recomendaciones": "Recomendaciones o condiciones útiles si aparecen, o null",
  "politica_cancelacion": "Política de cancelación/reprogramación si aparece, o null",
  "salida_sugerida": {
    "fecha_inicio": "YYYY-MM-DD (si aparece una fecha de salida en el flyer)",
    "fecha_fin": "YYYY-MM-DD (si aparece rango o calcular según duración)",
    "hora_salida": "HH:MM en formato 24 horas (ej. '23:00' para 11:00 PM, '05:00' para 5:00 AM) o null",
    "cupos_totales": 20,
    "notas": "Horario de salida/retorno u observaciones de la salida (ej. 'Salida viernes 11:00 PM · Retorno domingo 5:00 PM') o null"
  }
}

Reglas:
- Si no aparece una fecha concreta en el flyer, pon "salida_sugerida": null.
- Si aparece fecha sin año, asume el año más próximo igual o posterior a ${hoy}.
- Extrae TODOS los ítems visuales/iconos del bloque "Incluye" y los cayos/lugares mencionados para armar un itinerario útil.
- Nunca inventes precios ni fechas que no estén en el flyer o texto.`;
}

function parsearJsonRespuesta(texto: string): Record<string, unknown> | null {
  const limpio = texto
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed: unknown = JSON.parse(limpio);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const inicio = limpio.indexOf("{");
    const fin = limpio.lastIndexOf("}");
    if (inicio >= 0 && fin > inicio) {
      try {
        const parsed: unknown = JSON.parse(limpio.slice(inicio, fin + 1));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

async function extraerConGemini(args: {
  apiKey: string;
  texto: string;
  imagenBase64: string | null;
  imagenMime: string | null;
}): Promise<Record<string, unknown> | null> {
  const partes: Array<Record<string, unknown>> = [{ text: construirPromptExtraccion() }];
  if (args.texto) {
    partes.push({ text: `Texto promocional proporcionado por la agencia:\n${args.texto}` });
  }
  if (args.imagenBase64 && args.imagenMime) {
    partes.push({
      inline_data: {
        mime_type: args.imagenMime,
        data: args.imagenBase64,
      },
    });
  }

  const modelo = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(args.apiKey)}`;

  const respuesta = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: partes }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(35_000),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    console.error("[extraer-flyer] Gemini error:", respuesta.status, detalle.slice(0, 300));
    return null;
  }

  const json = (await respuesta.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const contenido = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  return parsearJsonRespuesta(contenido);
}

async function extraerConOpenAI(args: {
  apiKey: string;
  texto: string;
  imagenBase64: string | null;
  imagenMime: string | null;
}): Promise<Record<string, unknown> | null> {
  const content: Array<Record<string, unknown>> = [{ type: "text", text: construirPromptExtraccion() }];
  if (args.texto) {
    content.push({ type: "text", text: `Texto promocional proporcionado por la agencia:\n${args.texto}` });
  }
  if (args.imagenBase64 && args.imagenMime) {
    content.push({
      type: "image_url",
      image_url: { url: `data:${args.imagenMime};base64,${args.imagenBase64}` },
    });
  }

  const respuesta = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${args.apiKey}`,
    },
    body: JSON.stringify({
      model: process.env.OPENAI_VISION_MODEL?.trim() || "gpt-4o-mini",
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content }],
    }),
    signal: AbortSignal.timeout(35_000),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => "");
    console.error("[extraer-flyer] OpenAI error:", respuesta.status, detalle.slice(0, 300));
    return null;
  }

  const json = (await respuesta.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const contenido = json.choices?.[0]?.message?.content ?? "";
  return parsearJsonRespuesta(contenido);
}

export async function POST(request: Request) {
  const user = await getUserProfile();
  if (!user || !user.cooperativa_id) {
    return NextResponse.json({ ok: false, error: "Inicia sesión para usar esta herramienta." }, { status: 401 });
  }
  if (user.role !== "admin_cooperativa" || !tieneModulo(user.cooperativa_modulos, "paquetes_turisticos")) {
    return NextResponse.json(
      { ok: false, error: "Solo el administrador de la agencia puede crear paquetes." },
      { status: 403 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "Envía una imagen de flyer o un texto promocional." }, { status: 400 });
  }

  const archivoRaw = formData.get("imagen");
  const textoRaw = formData.get("texto");
  const texto = typeof textoRaw === "string" ? textoRaw.trim().slice(0, MAX_CARACTERES_TEXTO) : "";

  let imagenBase64: string | null = null;
  let imagenMime: string | null = null;

  if (archivoRaw instanceof File && archivoRaw.size > 0) {
    const mime = archivoRaw.type.trim().toLowerCase();
    if (!MIMES_PERMITIDOS.has(mime)) {
      return NextResponse.json(
        { ok: false, error: "Formato de imagen no válido. Usa JPG, PNG o WebP." },
        { status: 400 }
      );
    }
    if (archivoRaw.size > MAX_BYTES_FLYER) {
      return NextResponse.json(
        { ok: false, error: "El flyer pesa más de 6 MB. Sube una imagen más liviana." },
        { status: 400 }
      );
    }
    const buffer = Buffer.from(await archivoRaw.arrayBuffer());
    imagenBase64 = buffer.toString("base64");
    imagenMime = mime;
  }

  if (!imagenBase64 && !texto) {
    return NextResponse.json(
      { ok: false, error: "Sube una imagen del flyer o pega el texto de tu tour." },
      { status: 400 }
    );
  }

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || "").trim();
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();

  let datos: DatosPaqueteExtraidos | null = null;

  try {
    if (geminiKey) {
      const raw = await extraerConGemini({ apiKey: geminiKey, texto, imagenBase64, imagenMime });
      if (raw) {
        datos = normalizarDatosExtraidos(raw, "ia", texto);
      }
    }

    if (!datos && openaiKey) {
      const raw = await extraerConOpenAI({ apiKey: openaiKey, texto, imagenBase64, imagenMime });
      if (raw) {
        datos = normalizarDatosExtraidos(raw, "ia", texto);
      }
    }
  } catch (err) {
    console.error("[extraer-flyer] Excepción llamando al motor IA:", err);
  }

  // Fallback local instantáneo cuando hay texto promocional
  if (!datos && texto) {
    datos = extraerDesdeTextoLocal(texto);
  }

  if (!datos) {
    const sinClave = !geminiKey && !openaiKey;
    return NextResponse.json(
      {
        ok: false,
        requiereConfiguracionIA: sinClave,
        error: sinClave
          ? "La lectura automática de imágenes requiere configurar GEMINI_API_KEY en el servidor (Vercel). Puedes pegar el texto del anuncio para autocompletar al instante o llenar los 4 campos rápidos."
          : "No pudimos leer los datos de esta imagen. Intenta con un flyer más nítido o pega el texto del tour.",
      },
      { status: sinClave ? 503 : 422 }
    );
  }

  return NextResponse.json({ ok: true, data: datos });
}
