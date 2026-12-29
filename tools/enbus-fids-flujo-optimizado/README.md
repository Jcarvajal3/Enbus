# EnBus · Monitor de Salidas en Vivo (FIDS) & Flujo de Reserva Ultra-Claro

Prototipo interactivo completo y validado en navegador que rediseña la experiencia de punta a punta de **enbusve.com** en armonía con su sistema visual oficial (`#f6f4ef`, `#0c1730`, `#ffc757`, `#ff7648`, tipografía `Onest` + `JetBrains Mono`).

## Diagnóstico y Mejoras Clave (Antes vs. Después)

| Flujo | Sistema Actual | Flujo Optimizado en este PR |
| :--- | :--- | :--- |
| **Búsqueda de Pasajes** | Formulario rígido con botón obligatorio "Buscar" que termina en pantallas vacías; sin salidas visibles al entrar. | **Solo 3 campos puros** (`Origen`, `Destino`, `Fecha opcional`) que filtran en tiempo real (`160 ms`) un **Monitor de Salidas estilo FIDS** con todas las salidas próximas visibles desde el segundo 0. Si una ciudad no tiene ruta activa, ofrece recuperación en 1 clic + alerta WhatsApp. |
| **Selección de Asiento y Pasajeros** | Muro de login obligatorio (`/ingresar`) antes de ver asientos + 2 pasos separados + posible bloqueo de perfil incompleto. | **Guest-First sin login obligatorio** y **vista unificada en 2 columnas**: Mapa del Bus realista (`CHOFER · FRENTE`, `VENTANA / PASILLO / VENTANA`, leyenda clara) a la izquierda + ficha de pasajero por asiento a la derecha (solo Nombre, Cédula `V/E/P` y 1 WhatsApp por compra). |
| **Pago (BCV / Taquilla)** | 3 métodos reales (`Pago Móvil`, `Zelle`, `Apartar en taquilla`), pero propenso a errores al copiar datos bancarios. | Conserva los **3 métodos reales y la cuenta regresiva de 30 minutos**, añade **copiado en 1 clic** (Banco, RIF, Teléfono y monto exacto en Bs BCV), resumen transparente (`Recargos EnBus: Bs 0,00`) y **0 campos extra** para *Pagar en taquilla*. |
| **Confirmación y Boleto** | Lista plana de códigos sin QR inmediato ni atractivo visual. | **Línea de tiempo de 3 hitos** + **Boleto Viral 9:16** con mano real en HD (`hand_foreground.png`), collage de 3 fotos Polaroid únicas por ciudad, ilustración diagonal flat/vector art, logo oficial EnBus, km/desnivel/temperatura reales (`venezuela_destinos_db.json`), QR, código de abordaje y **Modo Privacidad** para Instagram Stories. |
| **Paquetes Turísticos (Estándar Civitatis / GetYourGuide / TourRadar)** | Teaser básico sin catálogo visual, sin detalle ni checkout integrado. | **6 experiencias verificadas con fotos reales de paisajes de Venezuela**, campo de **ciudad o municipio de origen** editable, chips de categoría, vista de detalle con galería + itinerario paso a paso + Incluye/No incluye, **Plan de Pago en Cuotas** (`Semanales` o `Quincenales`, inicial libre en USD con mínimo 30% y última cuota ≥ 7 días antes del viaje), **Contrato interactivo de Términos y Condiciones** y checkout unificado con **Boleto Viral 9:16**. |
| **Encomiendas y `/ayuda`** | Rutas sin cobertura sin salida, `/ayuda` en 404 y baja de cuenta dependiente de app móvil. | Recuperación automática en 1 clic en encomiendas, módulos *Próximamente* claros antes del clic y `/ayuda` + baja de cuenta 100% web. |

## Cómo probarlo localmente

Desde esta carpeta (`tools/enbus-fids-flujo-optimizado/`), levanta cualquier servidor estático local:

```bash
npx serve . -p 3005
# o con Python:
python -m http.server 3005
```

Luego abre **[http://localhost:3005/](http://localhost:3005/)**.
