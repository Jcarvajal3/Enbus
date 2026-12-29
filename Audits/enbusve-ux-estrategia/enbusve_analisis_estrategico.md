# Diagnóstico Estratégico y Rediseño de Experiencia TOP para EnBusVE (`enbusve.com`)

Este documento evalúa el estado actual real de **[enbusve.com](https://enbusve.com/)** aplicando las **6 herramientas profesionales complementarias al Customer Journey Map** (`Service Blueprint`, `User Story Map`, `JTBD`, `Empathy Map`, `Value Proposition Canvas` y `Business Model Canvas`) con un objetivo concreto: **eliminar fricción, simplificar el sistema al máximo y elevar la experiencia a nivel TOP** tanto para pasajeros como para cooperativas.

---

## 1. Diagnóstico Rápido: Qué ya funciona bien vs. Dónde se pierde al usuario

### Fortalezas actuales observadas en vivo
* **Propuesta de alto encaje local:** Modelo no-custodial (pago directo a la cooperativa), transparencia cambiaria con **tasa oficial BCV** visible en cada tarifa y detalle real a nivel de terminal (`Terminal de Mérida` → `Terminal Big Low Center`).
* **Base visual sólida y moderna:** Jerarquía limpia, alto contraste, tarjetas escaneables y un selector de fechas de 14 días en `/viajes` con indicadores de disponibilidad muy bien pensado.
* **Buena transparencia informativa:** Las preguntas frecuentes cubren dudas reales de ansiedad del mercado venezolano (retención de 30 min, tasa BCV, pagos directos, seguro de encomiendas).

### El problema raíz que frena una experiencia TOP
Hoy `enbusve.com` sufre de **complejidad prematura + fricciones de confianza**:
1. **Promete 5 verticales** (Pasajes, Encomiendas, Paquetes, Traslados Ejecutivos, Posadas) cuando en producción la oferta real está concentrada en **1 cooperativa desde Mérida (5 destinos)** y **3 paquetes turísticos**, mientras Encomiendas falla en la ruta principal (`Mérida → Valencia`) y Posadas/Traslados muestran precios clickeables que terminan en un modal de *"Próximamente"*.
2. **Fricción innecesaria en el flujo crítico:** Se obliga al usuario a iniciar sesión **antes siquiera de ver el mapa de asientos** (`/comprar/boleto/[uuid]` redirige a `/ingresar`).
3. **Vacío de soporte y señales de obra incompleta:** No hay canal de soporte visible en web (ni WhatsApp, ni correo, ni `/ayuda` — devuelve `404` en inglés), los textos legales dicen *"en revisión legal"* y se pide usar una app móvil que aún no está publicada.

---

## 2. Cómo usar las 6 herramientas en conjunto (Mapa de Decisión)

Cada metodología responde una pregunta distinta. Usadas en orden, te evitan diseñar "a ciegas":

| Herramienta | Qué analiza en EnBusVE | Pregunta clave que resuelve | Resultado directo para simplificar |
| :--- | :--- | :--- | :--- |
| **1. Service Blueprint** | Procesos visibles e invisibles (web ↔ taquilla ↔ pago) | *¿Dónde se rompe la operación detrás de la pantalla?* | Reduce pasos muertos, espera de verificación manual y fallos de soporte. |
| **2. User Story Map** | Estructura del producto y prioridades de release | *¿Qué sobra hoy y qué es indispensable para un flujo impecable?* | Poda verticales inmaduras y enfoca el producto en un flujo de compra perfecto. |
| **3. JTBD (Jobs to be Done)** | Motivación real por la que el usuario "contrata" EnBus | *¿Qué trabajo intenta resolver el pasajero/taquillero sin estrés?* | Elimina pantallas que no aportan al objetivo (ej. login prematuro). |
| **4. Empathy Map** | Psicología, miedos y contexto del usuario en Venezuela | *¿Por qué un usuario duda antes de transferir Bs 28.468?* | Blindaje de confianza (soporte real, consistencia de moneda, cero promesas rotas). |
| **5. Value Proposition Canvas** | Encaje entre dolores reales y funcionalidades | *¿Nuestras features realmente alivian el dolor o crean uno nuevo?* | Prioriza amenidades, filtros, comprobante rápido y notificaciones. |
| **6. Business Model Canvas** | Sostenibilidad, oferta/demanda y escalabilidad | *¿Cómo crecemos sin prometer rutas que aún no existen?* | Estrategia de densidad por corredores antes de expansión nacional. |

---

## 3. Service Blueprint (Procesos Frontstage vs. Backstage)

El **Service Blueprint** es la herramienta más poderosa para EnBusVE porque su servicio **no termina en la web**: depende de la sincronización en tiempo real entre el pasajero, la plataforma y la taquilla física de la cooperativa.

```mermaid
flowchart TD
    subgraph FRONT["FRONTSTAGE (Lo que ve y hace el pasajero)"]
        F1["1. Busca ruta en Home o /viajes"] --> F2["2. Elige horario y clic en 'Elegir asiento'"]
        F2 --> F3["3. BLOQUEO: Redireccion a /ingresar"]
        F3 --> F4["4. Selecciona asiento (retencion 30 min)"]
        F4 --> F5["5. Paga directo a cooperativa (Pago Movil / Transf / Zelle)"]
        F5 --> F6["6. Reporta referencia en EnBus"]
        F6 --> F7["7. Espera validacion para recibir QR"]
    end

    subgraph BACK["BACKSTAGE (Sistema + Cooperativa en /cooperativas/dashboard)"]
        B1["Consulta inventario unificado taquilla + web"]
        B2["Bloqueo temporal de asiento (30 min)"]
        B3["Taquillero revisa banco manualmente"]
        B4["Taquillero aprueba pago en dashboard"]
        B5["Sistema emite pase QR"]
    end

    subgraph FAIL["PUNTOS CRITICOS DE FRICCION DETECTADOS"]
        E1["Busqueda vacia (ej. Caracas) sin sugerir rutas activas"]
        E2["Abandono alto por pedir login antes de ver asientos"]
        E3["Ansiedad post-pago: sin soporte web ni WhatsApp si tarda la validacion"]
        E4["Dashboard movil con botones solapados ('Vender paquete' vs tab bar)"]
    end

    F1 -.-> B1
    F1 -.-> E1
    F3 -.-> E2
    F4 -.-> B2
    F6 -.-> B3
    B3 --> B4
    B4 --> B5
    B5 -.-> F7
    F7 -.-> E3
    B4 -.-> E4
```

### Cómo potenciar y simplificar el proceso usando este Blueprint
1. **Mover el muro de autenticación al paso final:** Permite ver el mapa de asientos y preseleccionar sin cuenta. Pide autenticación ligera (idealmente **código OTP por WhatsApp/SMS o correo**) justo antes de bloquear el asiento por 30 minutos.
2. **Acelerar la conciliación en Backstage (la fricción #1 del modelo no-custodial):**
   * En la pantalla de pago, ofrece botones de **"Copiar datos de Pago Móvil en 1 clic"** (RIF, teléfono, banco, monto exacto en Bs) para evitar errores humanos de transcripción.
   * Permite subir captura del comprobante y envía una notificación instantánea al taquillero con los últimos 4–6 dígitos de la referencia resaltados.
3. **Cerrar el vacío de soporte:** Incorpora un canal de ayuda contextual (botón de WhatsApp con el número de reserva precargado + página `/ayuda` real). En un sistema con verificación manual de pagos, **no tener soporte visible destruye la conversión**.

---

## 4. User Story Map (Simplificación Radical del Producto)

El **User Story Map** ordena el sistema horizontalmente (el viaje del usuario) y verticalmente (prioridad de entrega) para **eliminar ruido y construir primero una experiencia 10/10 en el núcleo**.

| Actividad (Backbone) | 1. Descubrir y Buscar | 2. Evaluar y Elegir | 3. Reservar y Pagar | 4. Abordar y Post-viaje |
| :--- | :--- | :--- | :--- | :--- |
| **Nivel 1: Experiencia TOP (Prioridad Inmediata)** | • Mostrar solo ciudades con rutas activas destacadas.<br>• Búsqueda inteligente sin callejones sin salida.<br>• Ocultar o etiquetar claramente `Próximamente` en Posadas/Traslados. | • Ver mapa de asientos **sin login**.<br>• Unificar jerarquía de moneda (ej. **USD principal + Bs BCV secundario** en todo el sitio).<br>• Mostrar tipo de bus y amenidades (A/C, equipaje, semi-cama). | • Registro/login rápido al confirmar asiento.<br>• Copiar datos de Pago Móvil en 1 toque.<br>• Temporizador claro de 30 min + estado en vivo ("Pago en revisión"). | • Boleto QR descargable en PDF/imagen (funciona offline en el terminal).<br>• Botón de soporte WhatsApp visible.<br>• Página `/ayuda` y `/eliminar-cuenta` funcionales en web. |
| **Nivel 2: Potenciación (Siguientes 30–60 días)** | • Filtros en `/viajes` (horario, precio, cooperativa) y ordenamiento.<br>• Corregir nombres de destinos en `/paquetes` (`Choroní, Aragua` en vez de `choroni, aragua`). | • Reseñas verificadas de puntualidad y comodidad de cada cooperativa.<br>• Política de equipaje y paradas intermedias visibles. | • Recordatorio automático por WhatsApp antes de que expire la retención de 30 min.<br>• Guardado de pasajeros frecuentes (cédula y teléfono). | • Recordatorio 2h antes de la salida con ubicación del terminal en Google Maps.<br>• Habilitar encomiendas reales en rutas activas antes de promocionarlas. |
| **Nivel 3: Expansión Futura** | • Activar verticales de Posadas y Traslados solo cuando haya inventario reservable real. | • Viajes ida y vuelta en una sola transacción.<br>• Selección de múltiples tramos. | • Pagos automatizados / conciliación bancaria API con bancos locales. | • Programa de viajero frecuente y facturas corporativas. |

> [!IMPORTANT]
> **Regla de oro de simplificación:** En `enbusve.com`, cada vertical incompleta que compite por atención en el Hero le roba credibilidad a la vertical que sí funciona. Es infinitamente más profesional ser **"la mejor plataforma para viajar desde y hacia Mérida y Occidente"** que prometer "+45 rutas" y devolver resultados vacíos al buscar Caracas.

---

## 5. JTBD — Jobs to be Done (El Trabajo Real que Contrata el Usuario)

En lugar de enfocarte en botones, el **JTBD** analiza el progreso que el usuario busca lograr en su vida real:

### A. Pasajero Interurbano
* **Job Funcional:** *"Cuando necesito viajar entre ciudades en Venezuela, quiero comparar horarios reales, elegir mi asiento y pagar en bolívares a tasa BCV desde mi teléfono, para evitar ir al terminal a hacer colas o arriesgarme a que no haya cupo."*
* **Job Emocional:** Sentir **certeza y control** de que su dinero no se perderá y de que al llegar al terminal su asiento estará garantizado.
* **Qué lo bloquea hoy:**
  * No poder ver si quedan asientos buenos antes de crear una cuenta.
  * Ver contradicciones de precios (USD grande en Home/Paquetes, Bs grande en `/viajes`).
  * No ver a quién escribir si la cooperativa tarda en validar su Pago Móvil.

### B. Taquillero / Cooperativa (Usuario B2B)
* **Job Funcional:** *"Cuando gestiono salidas diarias en el terminal, quiero que las ventas web y las de taquilla compartan el mismo mapa de asientos y verificar los pagos en segundos, para llenar el bus sin sobrevender puestos ni enredarme con capturas de WhatsApp."*
* **Qué lo bloquea hoy:**
  * En vista móvil/mediana de `/cooperativas/dashboard`, el botón flotante `Vender paquete` y la barra inferior se solapan con las métricas de `"Hoy"`.
  * Si un administrador intenta probar la vista de pasajero (`/comprar/boleto/...`), recibe un callejón sin salida (`Esta cuenta no es de pasajero`) en lugar de un modo vista previa.

### C. Remitente de Encomiendas
* **Job Funcional:** *"Cuando envío un paquete a otra ciudad, quiero cotizar rápido, entregarlo en taquilla y que el destinatario lo retire de forma segura con PIN y seguimiento."*
* **Qué lo bloquea hoy:** La ruta principal (`Mérida → Valencia`) dice *"Ninguna cooperativa lleva encomiendas"*, lo cual frustra al usuario en el paso 1 del wizard.

---

## 6. Empathy Map (Psicología del Usuario Venezolano en EnBusVE)

| Dimensión | Pasajero en `enbusve.com` | Impacto en Diseño UX |
| :--- | :--- | :--- |
| **Piensa y Siente** | *"¿Esta página es real o es una estafa? ¿Si hago el Pago Móvil hoy y me suben la tasa? ¿Y si llego al terminal y el colector no conoce EnBus?"* | La **confianza visual y operativa** vale más que cualquier animación. |
| **Ve** | Enlaces rotos en el footer (`/#salidas`, `/#rutas`), tarjetas de Posadas con precios (`\$55 / noche`) que luego dicen *"Próximamente"*, textos que dicen *"en revisión legal"*, logo aplastado de la cooperativa y páginas `404` en inglés. | Cada pequeño bug técnico en una web de pagos se interpreta como **riesgo de fraude**. |
| **Oye** | Amigos diciendo que compren directo en taquilla o por WhatsApp de la línea para no perder el dinero. | Necesita pruebas sociales fuertes (sello de cooperativa verificada, foto real del terminal/unidad, reseñas). |
| **Dice y Hace** | Busca desde su celular (muchas veces con datos móviles lentos), compara el precio en USD y calcula mentalmente en Bs, toma captura de pantalla de todo por si se va la señal en el terminal. | Diseño **mobile-first real** (corregir que en móvil desaparecen beneficios del Hero), boleto QR fácil de guardar como imagen. |
| **Dolores (Pains)** | Crear cuentas innecesarias, perder tiempo buscando ciudades sin rutas, incertidumbre tras pagar. | Flujo ultra corto: **Buscar → Ver Asiento → Login OTP → Pagar → QR**. |
| **Ganancias (Gains)** | Comprar en menos de 2 minutos, elegir ventana/pasillo sin sorpresas, pagar exacto a BCV y abordar escaneando su QR sin hacer fila. | Convertir esto en la promesa medible del producto. |

---

## 7. Value Proposition Canvas (Encaje Problema–Solución)

| Perfil del Cliente (Pasajero) | Mapa de Valor de EnBusVE (Estado Actual → Estado TOP) |
| :--- | :--- |
| **Alegrías buscadas:**<br>• Viajar cómodo y puntual.<br>• Pagar a tasa oficial BCV sin recargos ocultos.<br>• Saber exactamente qué incluye su viaje. | **Creadores de alegrías:**<br>✅ Ya existe: Cálculo automático BCV, selección de asiento, itinerarios claros en Paquetes.<br>🚀 **Para nivel TOP:** Agregar etiquetas de comodidad en `/viajes` (A/C, tipo de unidad, maletas permitidas) y recordatorios automáticos por WhatsApp. |
| **Frustraciones:**<br>• Ir al terminal solo a preguntar precios.<br>• Estafas o intermediarios informales.<br>• Quedarse sin soporte si hay un problema con el pago. | **Aliviadores de frustraciones:**<br>✅ Ya existe: Pago directo a la cooperativa, inventario unificado taquilla/web, devolución del 95%/100%.<br>🚀 **Para nivel TOP:** Eliminar el login antes del mapa de asientos, habilitar botón de soporte WhatsApp + `/ayuda` en español, y activar solo rutas/servicios que realmente funcionen. |

---

## 8. Business Model Canvas (Visión Estratégica de Negocio)

| Bloque | Realidad Actual y Recomendación Estratégica para EnBusVE |
| :--- | :--- |
| **Segmentos de Clientes** | **B2C:** Viajeros interurbanos, turistas de fin de semana, remitentes de encomiendas.<br>**B2B:** Cooperativas de transporte y agencias de turismo aliadas. |
| **Propuesta de Valor** | Digitalización sin fricción para cooperativas (cero sobreventa, sin que EnBus retenga su dinero) + compra transparente a tasa BCV con pase QR para pasajeros. |
| **Canales** | Web (`enbusve.com`), WhatsApp (crítico integrarlo como canal de soporte y conversión), taquillas físicas (QR de descarga/compra en el propio terminal) y futura app móvil. |
| **Relación con Clientes** | Autoservicio asistido. Hoy falla por ausencia de canal humano en web; un WhatsApp de soporte rápido es indispensable en etapa temprana. |
| **Fuentes de Ingresos** | Modelo SaaS / comisión por boleto emitido o suscripción a cooperativas y agencias (al ser no-custodial, la facturación B2B o fee por uso del sistema es clave). |
| **Recursos Clave** | Motor de inventario unificado (taquilla + web), motor de tasa BCV, base de cooperativas verificadas y confianza de marca. |
| **Actividades Clave** | **Onboarding presencial/remoto de cooperativas** (hoy el cuello de botella #1 del negocio), verificación de oferta y soporte en horas pico de salida. |
| **Socios Clave** | Cooperativas regionales (ej. Transporte Barinas C.A), agencias aliadas (Viajes Mérida), terminales terrestres. |
| **Estructura de Costos** | Infraestructura cloud (Next.js/BD), desarrollo de producto, equipo comercial de afiliación de cooperativas y soporte al pasajero. |

> [!TIP]
> **Insight clave del Business Model Canvas:** Tu mayor restricción hoy no es tecnológica, es de **liquidez de oferta (efecto red)**. En lugar de mostrar un buscador abierto donde escribir "Caracas" da un mensaje vacío, aplica una estrategia de **dominación por corredor**: destaca claramente las rutas activas en el Hero (chips clickeables tipo *"Mérida → Valencia"*, *"Mérida → Maracay"*, *"Mérida → Barquisimeto"*) para que el 100% de las visitas entren en un flujo con resultados reales.

---

## 9. Plan de Acción Priorizado: De Bueno a Experiencia TOP

### Fase 1: Quick Wins de Confianza y Limpieza (Días 1–14)
*Alto impacto inmediato, mínimo esfuerzo técnico:*
1. **Corregir señales de desconfianza:**
   * Reparar enlaces rotos del footer (`/#salidas`, `/#rutas`).
   * Crear página `404` personalizada en español con enlace directo a buscar pasajes.
   * Quitar el aviso *"Este texto está en revisión legal"* una vez validados los términos y eliminar la instrucción de borrar cuenta en una app que aún no existe (permitir solicitud vía web).
2. **Habilitar soporte visible:** Añadir botón discreto de **WhatsApp de Soporte** y una página `/ayuda` funcional.
3. **Alinear expectativas reales:**
   * Colocar etiqueta visible `Próximamente` en las tarjetas de Posadas y Traslados (y retirar precios ficticios `Desde \$30` / `\$55` hasta que sean reservables), o moverlos a una sección de *"Lo que viene en EnBus"*.
   * Ajustar el texto `"+45 Rutas activas"` para que coincida con la realidad verificable y agregar **accesos rápidos a las rutas activas** directamente bajo el buscador.
4. **Pulido visual rápido:**
   * Unificar la jerarquía de moneda (misma moneda principal en Home, `/viajes` y `/paquetes`).
   * Formatear nombres de destinos en filtros de `/paquetes` (`Choroní, Aragua` en vez de `choroni, aragua`).
   * Corregir relación de aspecto (`object-contain`) en el logo de `Transporte Barinas C.A` en `/viajes`.
   * Corregir el solapamiento del botón `Vender paquete` y la barra inferior en `/cooperativas/dashboard` en pantallas móviles.

### Fase 2: Simplificación Radical del Flujo de Compra (Días 15–45)
*Donde ocurre el salto real a una experiencia TOP:*
1. **Vista previa del mapa de asientos sin login:** Permitir ver disponibilidad real y elegir puesto antes de pedir cuenta.
2. **Checkout en 1 pantalla con Pago Móvil asistido:**
   * Botón "Copiar todo para Pago Móvil" + monto exacto en Bs.
   * Indicador visual de estado en tiempo real (*"Pago reportado → Cooperativa verificando → Boleto QR listo"*).
3. **Mejorar descubrimiento en `/viajes`:** Añadir ordenamiento (más temprano / menor precio) y etiquetas de servicio de la unidad (A/C, equipaje, tipo de bus).
4. **Activar Encomiendas solo donde haya cobertura real:** Evitar que la ruta estrella (`Mérida → Valencia`) devuelva error en el paso 1 del wizard de `/enviar`.

### Fase 3: Potenciación y Retención (Días 45–90)
1. **Automatización por WhatsApp:** Envío automático del boleto QR descargable, recordatorio 2 horas antes de la salida y alertas de estado de encomienda.
2. **Perfiles de pasajeros frecuentes:** Autocompletar nombre, cédula y teléfono en compras recurrentes (compra en < 45 segundos).
3. **Expansión por corredores:** Sumar las rutas de regreso (`Valencia → Mérida`, `Maracay → Mérida`, `Caracas ↔ Occidente`) para cerrar el ciclo ida y vuelta y multiplicar la retención.
