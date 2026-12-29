# EnBus · Monitor de Salidas en Vivo (FIDS) & Flujo de Reserva Ultra-Claro

Prototipo interactivo modular que rediseña la experiencia de punta a punta de **enbusve.com** en armonía con su sistema visual oficial (`#f6f4ef`, `#0c1730`, `#ffc757`, `#ff7648`, tipografía `Onest` + `JetBrains Mono`) y reutiliza directamente la fuente única de verdad en [`shared/boleto-viral/`](../../shared/boleto-viral/).

## Diagnóstico y Mejoras Clave (Antes vs. Después)

| Flujo | Sistema Actual | Flujo Optimizado en este PR |
| :--- | :--- | :--- |
| **Búsqueda de Pasajes** | Formulario rígido con botón obligatorio "Buscar" que termina en pantallas vacías; sin salidas visibles al entrar. | **Solo 3 campos puros** (`Origen`, `Destino`, `Fecha opcional`) que filtran en tiempo real (`160 ms`) un **Monitor de Salidas estilo FIDS** con todas las salidas próximas visibles desde el segundo 0. Si una ciudad no tiene ruta activa, ofrece recuperación en 1 clic + alerta WhatsApp validada. |
| **Selección de Asiento y Pasajeros** | Muro de login obligatorio (`/ingresar`) antes de ver asientos + 2 pasos separados. | **Guest-First sin login obligatorio** y **vista unificada en 2 columnas**: Mapa del Bus realista (`CHOFER · FRENTE`, `VENTANA / PASILLO / VENTANA`) a la izquierda + ficha de pasajero por asiento a la derecha (Nombre, Cédula `V/E/P` y 1 WhatsApp por compra). |
| **Pago (BCV / Taquilla)** | 3 métodos reales (`Pago Móvil`, `Zelle`, `Apartar en taquilla`), propenso a errores al copiar datos bancarios. | Conserva los **3 métodos reales y la cuenta regresiva de 30 minutos**, añade **copiado en 1 clic** del monto exacto a pagar hoy (total o inicial de cuotas en Bs BCV), validaciones completas, **Contrato de Términos y Condiciones** con consentimiento explícito y **0 campos extra** para *Pagar en taquilla*. |
| **Confirmación y Boleto** | Lista plana de códigos sin QR inmediato ni atractivo visual. | **Línea de tiempo de 3 hitos** + **Boleto Viral 9:16** consumiendo los activos HD y `venezuela_destinos_db.json` desde `shared/boleto-viral/` (sin duplicar 9,5 MB de binarios), con respaldo local ante fallo de red, **Modo Privacidad** para Instagram Stories y soporte de impresión limpia (`@media print`). |
| **Paquetes Turísticos** | Teaser básico sin catálogo visual, sin detalle ni checkout integrado. | **6 experiencias verificadas**, campo de **ciudad o municipio de origen** editable, chips de categoría, vista de detalle con galería + itinerario paso a paso + Incluye/No incluye, **Plan de Pago en Cuotas** (`Semanales` o `Quincenales`, inicial libre en USD con mínimo 30% y última cuota ≥ 7 días antes del viaje) y checkout unificado con **Boleto Viral 9:16**. |
| **Encomiendas y `/ayuda`** | Rutas sin cobertura sin salida, `/ayuda` en 404 y baja de cuenta dependiente de app móvil. | Recuperación automática en 1 clic en encomiendas, módulos *Próximamente* claros antes del clic y `/ayuda` + baja de cuenta 100% web. |

## Estructura Modular

- `index.html` — Estructura semántica limpia, símbolo SVG reutilizable y controles accesibles (`ARIA`).
- `styles.css` — Hoja de estilos responsiva (incluye `@media print` y `prefers-reduced-motion`).
- `src/utils.js` — Escape HTML/XSS, fechas en zona horaria Venezuela (`America/Caracas`), formatos `USD`/`Bs` y validadores.
- `src/installments.js` — Motor exacto en centavos para cuotas semanales/quincenales (`≥ 7 días` antes del viaje).
- `src/data.js` — Catálogo FIDS, paquetes, rutas de referencia y resolución de municipios de origen.
- `src/boarding-pass.js` — Renderizador del Boleto Viral 9:16 conectado a `../../shared/boleto-viral/`.
- `src/app.js` — Controlador de estado y delegación de eventos (sin manejadores inline).
- `tests/core.test.js` — Pruebas unitarias y de integridad con `node --test`.

## Cómo probarlo localmente

Desde la **raíz del repositorio** (para compartir los activos de `shared/boleto-viral/`):

```bash
npx serve . -p 3005
```

Luego abre **[http://localhost:3005/tools/enbus-fids-flujo-optimizado/](http://localhost:3005/tools/enbus-fids-flujo-optimizado/)**.

Para ejecutar las pruebas unitarias e integridad de activos:

```bash
cd tools/enbus-fids-flujo-optimizado
npm test
```
