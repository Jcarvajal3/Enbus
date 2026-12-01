-- Opiniones de compra (20261201000001_opiniones_compra.sql): el pasajero opina solo sobre sus
-- compras (boleto por compra_id, encomienda como remitente), repetir cambia la respuesta sin
-- duplicar, y nadie más que el super admin lee la tabla ni escribe en ella directo.
-- Como el resto: dentro de BEGIN … ROLLBACK, no deja rastro.
BEGIN;
\i 00_fixtures.sql

-- P1 aparta un asiento (compra 3333…) y registra un envío.
SELECT pg_temp.como('P1');
SELECT public.fn_reservar_asientos('33333333-3333-3333-3333-333333333333', (SELECT v FROM fx WHERE k = 'VIAJE_A'), ARRAY['8']);
WITH nueva AS (
  INSERT INTO public.encomiendas (sender_id, receiver_nombre, receiver_cedula_rif, receiver_telefono,
    estado_origen, ciudad_origen, estado_destino, ciudad_destino, descripcion_contenido, modalidad_pago, cooperativa_id,
    costo_calculado, pin_retiro)
  VALUES ((SELECT v FROM fx WHERE k = 'P1'), 'Ana Pérez', 'V-30111222', '0414-3011122', 'merida', 'merida',
          'distrito_capital', 'caracas', 'Ropa y zapatos', 'ORIGEN', (SELECT v FROM fx WHERE k = 'COOP_A'), 0.01, '0000')
  RETURNING id)
INSERT INTO fx SELECT 'ENC_P1', id FROM nueva;

-- Opina sobre su compra y su envío; repetir la del boleto cambia la respuesta.
-- Primero deja un comentario y luego cambia a una respuesta de un toque: el texto se borra.
SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'comentario', '  Muy cómodo  ');
SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'claro', 'ignorado');
SELECT public.registrar_opinion_compra('encomienda', (SELECT v FROM fx WHERE k = 'ENC_P1'), 'comentario', 'Llegó rápido');

-- Comentario vacío o demasiado largo: rechazado.
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS',
  $q$SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'comentario', '   ')$q$);
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS',
  $q$SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'comentario', repeat('a', 501))$q$);
-- Respuesta o tipo fuera de la lista: rechazados.
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS',
  $q$SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'pesimo')$q$);
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS',
  $q$SELECT public.registrar_opinion_compra('viaje', '33333333-3333-3333-3333-333333333333', 'claro')$q$);
-- Una compra que no existe: no encontrada.
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_NO_ENCONTRADO',
  $q$SELECT public.registrar_opinion_compra('boleto', gen_random_uuid(), 'claro')$q$);
-- El pasajero no lee la tabla ni escribe en ella directo.
INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) FROM public.opiniones_compra) = 0, 'el pasajero no ve las opiniones');
INSERT INTO resultados (r) SELECT pg_temp.espera_error('42501',
  format($q$INSERT INTO public.opiniones_compra (usuario_id, tipo, referencia_id, respuesta)
            VALUES (%L, 'boleto', gen_random_uuid(), 'claro')$q$, (SELECT v FROM fx WHERE k = 'P1')));
RESET ROLE;

-- P2 no puede opinar sobre la compra ni el envío de P1.
SELECT pg_temp.como('P2');
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_NO_ENCONTRADO',
  $q$SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'claro')$q$);
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_NO_ENCONTRADO',
  format($q$SELECT public.registrar_opinion_compra('encomienda', %L, 'claro')$q$, (SELECT v FROM fx WHERE k = 'ENC_P1')));
RESET ROLE;

-- Sin sesión: no autenticado.
SELECT set_config('request.jwt.claims', '{"role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_NO_AUTENTICADO',
  $q$SELECT public.registrar_opinion_compra('boleto', '33333333-3333-3333-3333-333333333333', 'claro')$q$);
RESET ROLE;

-- Quedan dos filas de P1, con la cooperativa tomada de la compra y del envío.
INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) = 1 AND bool_and(respuesta = 'claro' AND comentario IS NULL
                                    AND cooperativa_id = (SELECT v FROM fx WHERE k = 'COOP_A'))
     FROM public.opiniones_compra
    WHERE usuario_id = (SELECT v FROM fx WHERE k = 'P1') AND tipo = 'boleto'
      AND referencia_id = '33333333-3333-3333-3333-333333333333'),
  'repetir la opinión del boleto cambia la respuesta (y borra el comentario) sin duplicar');
INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) = 1 AND bool_and(respuesta = 'comentario' AND comentario = 'Llegó rápido'
                                    AND cooperativa_id = (SELECT v FROM fx WHERE k = 'COOP_A'))
     FROM public.opiniones_compra
    WHERE usuario_id = (SELECT v FROM fx WHERE k = 'P1') AND tipo = 'encomienda'
      AND referencia_id = (SELECT v FROM fx WHERE k = 'ENC_P1')),
  'el comentario del envío queda guardado con su cooperativa');

SELECT string_agg(r, E'\n' ORDER BY n) AS resultado FROM resultados;
ROLLBACK;
