# Paquete Completo: Base de Datos y Activos del Boleto Viral 9:16 (`EnBus`)

Carpeta en el repositorio: `shared/boleto-viral/`

## Archivos incluidos
1. **`shared/boleto-viral/venezuela_destinos_db.json` (v3.0 — Fuente Única de Verdad / API JSON):**
   - `assets_globales`: rutas a `base_mockup.jpg`, `hand_foreground.png` (HD 2× `1152×2048`) y colores oficiales de marca.
   - `rutas_google_maps`: matriz de 38 rutas con distancias reales por carretera, tiempos estimados en autobús, corredores viales y frases personalizadas congruentes.
   - `destinos` (**12 ciudades completas** — 8 ubicaciones activas en `enbusve.com` y 4 de expansión): `slug`, `localidad_clave` (compatible con `normalizarCiudad` en `shared/ve.ts` y `public.normalizar_localidad` en SQL), coordenadas, altitud real (`msnm`), temperatura promedio, clima, terminal principal, ruta a su **ilustración flat/vector única**, **5 fotografías reales verificadas** (Wikimedia Commons y respaldo Unsplash donde aplica), captions, nota de diario y **sitios recomendados para explorar**.
2. **`supabase/datos/boleto_viral_destinos_seed.sql` (PostgreSQL / Supabase idempotente con RLS):**
   - Crea e inicializa de forma re-ejecutable las 3 tablas relacionales (`public.destinos_geograficos`, `public.rutas_referencia` y `public.sitios_explorar`) con Row Level Security (lectura pública `SELECT` para `anon`/`authenticated`, escritura restringida a `service_role`) y todos los datos sincronizados con `venezuela_destinos_db.json`.
3. **`shared/boleto-viral/index.html`:** Prototipo interactivo autónomo (se puede abrir directamente en el navegador o servir localmente con `npx serve shared/boleto-viral`).
4. **`shared/boleto-viral/assets/`:**
   - `assets/base_mockup.jpg` — Fondo base fotográfico 9:16.
   - `assets/hand_foreground.png` — Capa de mano y dedos con transparencia alfa HD 2× (`1152×2048`).
   - `assets/illustrations/` — **12 ilustraciones flat/vector únicas** (`acarigua.jpg`, `barquisimeto.jpg`, `caracas.jpg`, `choroni.jpg`, `coro.jpg`, `guanare.jpg`, `maracaibo.jpg`, `maracay.jpg`, `merida.jpg`, `morrocoy.jpg`, `puerto_ordaz.jpg`, `valencia.jpg`).

## Cómo integrarlo en `enbusve.com` (Next.js)
1. Copia la carpeta `shared/boleto-viral/assets/` dentro de `PanelCooperativas/public/assets/boleto-viral/` (o sirve los activos desde Supabase Storage).
2. Ejecuta `supabase/datos/boleto_viral_destinos_seed.sql` (o pásalo a una migración en `supabase/migrations/` cuando se active en producción), o consume directamente `venezuela_destinos_db.json` desde un Server Component / Route Handler.
3. Al emitir un boleto con `ciudad_origen` y `ciudad_destino`, cruza mediante `localidad_clave` (= `normalizarCiudad(ciudad)`) + `rutas_referencia` y renderiza el boleto operativo (con QR real) y la versión compartible 9:16 (con el QR oculto por privacidad).
