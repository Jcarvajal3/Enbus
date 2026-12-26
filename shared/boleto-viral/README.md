# Paquete Completo: Base de Datos y Activos del Boleto Viral 9:16 (`EnBusVE`)

Carpeta del proyecto: `C:\Users\adria\.gemini\antigravity\scratch\enbusve-boarding-pass\`

## Archivos incluidos
1. **`venezuela_destinos_db.json` (v3.0 — Fuente Única de Verdad / API JSON):**
   - `assets_globales`: rutas a `base_mockup.jpg`, `hand_foreground.png` (HD 2× `1152×2048`) y colores oficiales de marca.
   - `rutas_google_maps`: matriz bidireccional de distancias reales por carretera, tiempos estimados en autobús, corredores viales y frases personalizadas congruentes.
   - `destinos` (9 ciudades completas): coordenadas, altitud real (`msnm`), temperatura promedio, clima, terminal principal, ruta a su **ilustración flat/vector única**, **5 fotografías reales verificadas de Venezuela** (Wikimedia Commons), captions sin cortes, nota de diario y **sitios recomendados para explorar**.
2. **`enbusve_destinos_schema.sql` (PostgreSQL / Supabase listo para ejecutar):**
   - Crea e inicializa las 3 tablas relacionales: `destinos_geograficos`, `rutas_referencia` y `sitios_explorar`.
3. **`index.html`:** Prototipo interactivo funcionando en `http://localhost:8765/`.
4. **`assets/`:**
   - `assets/base_mockup.jpg` — Fondo base fotográfico 9:16.
   - `assets/hand_foreground.png` — Capa de mano y dedos con transparencia alfa HD 2× (`1152×2048`).
   - `assets/illustrations/` — 9 ilustraciones flat/vector únicas (`merida.jpg`, `caracas.jpg`, `morrocoy.jpg`, `choroni.jpg`, `valencia.jpg`, `barquisimeto.jpg`, `maracaibo.jpg`, `coro.jpg`, `puerto_ordaz.jpg`).

## Cómo integrarlo en `enbusve.com` (Next.js)
1. Copia la carpeta `assets/` dentro de `public/assets/` en tu proyecto Next.js.
2. Importa `enbusve_destinos_schema.sql` en tu base de datos PostgreSQL / Supabase (o consume directamente `venezuela_destinos_db.json` desde un Server Component / API Route).
3. Al emitir un boleto con `origen_slug` y `destino_slug`, consulta ambos registros + `rutas_referencia` y renderiza el boleto operativo (con QR real) y la versión compartible 9:16 (con el QR oculto por privacidad).
