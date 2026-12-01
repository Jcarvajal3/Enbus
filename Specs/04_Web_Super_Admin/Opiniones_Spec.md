# Super Admin: Opiniones de compra

## 1. Objetivo
Ver qué opinan los pasajeros al terminar una compra en la web (boleto o encomienda). El pasajero responde con un toque, eligiendo una respuesta positiva predefinida, o deja un comentario escrito (hasta 500 caracteres).

## 2. Actores
- **Super Admin**: Acceso exclusivo (solo lectura).

## 3. Interfaz
- URL: `/admin/opiniones`
- Menú: grupo **Operación**, después de Incidencias.

### 3.1 Resumen (tarjetas superiores)
| Tarjeta | Descripción |
|---|---|
| Opiniones | Total de opiniones y cuántas llegaron en los últimos 30 días |
| Rápido y fácil | Veces que se eligió esta respuesta y su porcentaje del total |
| Todo muy claro | Ídem |
| Lo recomendaría | Ídem |
| Comentario | Cuántos dejaron un comentario escrito y su porcentaje del total |

- El resumen respeta el filtro de tipo de compra, no el de respuesta.
- Cada tarjeta de respuesta filtra la lista por esa respuesta.

### 3.2 Lista de opiniones
- Columnas: Pasajero, Respuesta (con el texto del comentario debajo, hasta 3 líneas), Compra (Boleto / Encomienda), Cooperativa, Fecha.
- Filtros: por tipo de compra y por respuesta.
- Orden: la más reciente primero; páginas de 50 resueltas en el servidor.
- Cada fila abre el detalle del pasajero (`/admin/usuarios/{id}`).
- Vacío: "Aún no hay opiniones" (o "No hay opiniones con estos filtros").

## 4. Datos
- Tabla `public.opiniones_compra`: `usuario_id`, `tipo` (`boleto` | `encomienda`), `referencia_id`, `cooperativa_id`, `respuesta`, `comentario`, `canal` (`web`), `created_at`.
- Respuestas válidas: `rapido`, `claro`, `recomendaria`, `comentario` (este último con texto en `comentario`) (textos en `PanelCooperativas/src/lib/opiniones.ts`).

## 5. Reglas
- Una opinión por pasajero y compra (`unique(usuario_id, tipo, referencia_id)`).
- RLS: solo el Super Admin puede leerlas.
- Las cooperativas de prueba se muestran (no se filtran en el admin).
- Si la tabla aún no existe (migración sin aplicar), la página se muestra vacía sin error.
