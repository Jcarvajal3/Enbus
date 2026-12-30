# EnBus Prospector

Aplicación web local y 100% gratuita para prospección B2B de cooperativas de transporte, líneas de autobuses, agencias de viajes y traslados ejecutivos en Venezuela para **enbusve.com**.

## Cómo iniciar
```bash
npm run dev
```
Abre en tu navegador: **http://localhost:3000**

## Módulos incluidos
- **Extractor de Google Maps (Playwright)** + **Importador CSV** compatible con Instant Data Scraper.
- **Limpiador automático de teléfonos venezolanos** (`0412/0414/0424/0416/0426` → `584XXXXXXXXX`, fijos marcados como `Solo llamada`, deduplicación automática).
- **Segmentación inteligente** (`Mérida` / `Barinas` → `Presencial`, resto de Venezuela → `Videollamada`, editable manualmente).
- **Plantillas dinámicas de WhatsApp** (`{{empresa}}`, `{{ciudad}}`, `{{link_agenda}}`, `{{mi_nombre}}`) + **Envío a 1 clic** con registro automático de estado `Contactado` y fecha/hora.
- **Mini-CRM local con SQLite** (`data/enbus-prospector.db`), filtros, notas rápidas, alertas rojas de seguimientos vencidos, configuración de enlaces de agenda y exportación completa a CSV.
