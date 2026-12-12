-- Creación atómica de ruta con salidas, salidas en borrador en rutas inactivas y
-- retiro de salidas vacías al desactivar una ruta (migración 20261212021559).
-- Autónomo: crea sus propios usuarios, cooperativa y datos dentro de BEGIN … ROLLBACK.
BEGIN;

CREATE TEMP TABLE IF NOT EXISTS fx (k text PRIMARY KEY, v uuid) ON COMMIT DROP;
GRANT ALL ON fx TO authenticated, anon;
CREATE TEMP TABLE IF NOT EXISTS ids (k text PRIMARY KEY, v uuid) ON COMMIT DROP;
GRANT ALL ON ids TO authenticated, anon;
CREATE TEMP TABLE IF NOT EXISTS tx (k text PRIMARY KEY, v jsonb) ON COMMIT DROP;
GRANT ALL ON tx TO authenticated, anon;
CREATE TEMP TABLE IF NOT EXISTS resultados (n serial, r text) ON COMMIT DROP;
GRANT ALL ON resultados, resultados_n_seq TO authenticated, anon;

CREATE OR REPLACE FUNCTION pg_temp.como(p_k text) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
  PERFORM set_config('request.jwt.claims',
    json_build_object('sub', (SELECT v FROM fx WHERE k = p_k), 'role', 'authenticated')::text, true);
  EXECUTE 'SET LOCAL ROLE authenticated';
END $f$;

CREATE OR REPLACE FUNCTION pg_temp.espera_error(p_codigo text, p_sql text) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  BEGIN
    EXECUTE p_sql;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = p_codigo OR SQLSTATE = p_codigo OR SQLERRM LIKE p_codigo THEN RETURN 'ok: ' || p_codigo; END IF;
    RAISE EXCEPTION 'FALLO: esperaba %, fue % (%)', p_codigo, SQLERRM, SQLSTATE;
  END;
  RAISE EXCEPTION 'FALLO: esperaba el error % y no hubo error: %', p_codigo, left(p_sql, 200);
END $f$;

CREATE OR REPLACE FUNCTION pg_temp.afirma(p_ok boolean, p_msg text) RETURNS text LANGUAGE plpgsql AS $f$
BEGIN
  IF p_ok IS NOT TRUE THEN RAISE EXCEPTION 'FALLO: %', p_msg; END IF;
  RETURN 'ok: ' || p_msg;
END $f$;

CREATE OR REPLACE FUNCTION pg_temp.hoy() RETURNS date LANGUAGE sql STABLE AS $f$
  SELECT (now() AT TIME ZONE 'America/Caracas')::date $f$;

CREATE OR REPLACE FUNCTION pg_temp.esperadas(p_dias smallint[], p_hora time) RETURNS integer LANGUAGE sql STABLE AS $f$
  SELECT count(*)::integer FROM generate_series(0, 30) i
   WHERE extract(dow FROM pg_temp.hoy() + i)::smallint = ANY (p_dias)
     AND (((pg_temp.hoy() + i) + p_hora) AT TIME ZONE 'America/Caracas') > now() $f$;

INSERT INTO fx VALUES
  ('AA', gen_random_uuid()),
  ('TA', gen_random_uuid()),
  ('P1', gen_random_uuid()),
  ('COOP_A', gen_random_uuid());

INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
SELECT v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'test-' || lower(k) || '-' || left(v::text, 8) || '@enbus.invalid', '', now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  FROM fx WHERE k IN ('AA', 'TA', 'P1');

INSERT INTO public.cooperativas (id, nombre, rif, comision_porcentaje, estado)
VALUES ((SELECT v FROM fx WHERE k = 'COOP_A'), 'Prueba Salidas Borrador', 'J-99' || floor(random() * 1e6)::int || '-1', 5, 'ACTIVA'::public.estado_cooperativa);

ALTER TABLE public.profiles DISABLE TRIGGER aa_proteger_perfil;
INSERT INTO public.profiles (id, nombre_completo, telefono, cedula_rif, role, cooperativa_id)
VALUES
  ((SELECT v FROM fx WHERE k = 'AA'), 'Admin Prueba', '0414' || lpad((floor(random() * 1e7)::int)::text, 7, '0'), 'V-91' || lpad((floor(random() * 1e6)::int)::text, 6, '0'), 'admin_cooperativa', (SELECT v FROM fx WHERE k = 'COOP_A')),
  ((SELECT v FROM fx WHERE k = 'TA'), 'Taquillero Prueba', '0412' || lpad((floor(random() * 1e7)::int)::text, 7, '0'), 'V-92' || lpad((floor(random() * 1e6)::int)::text, 6, '0'), 'taquillero', (SELECT v FROM fx WHERE k = 'COOP_A')),
  ((SELECT v FROM fx WHERE k = 'P1'), 'Pasajero Prueba', '0416' || lpad((floor(random() * 1e7)::int)::text, 7, '0'), 'V-93' || lpad((floor(random() * 1e6)::int)::text, 6, '0'), 'user', NULL)
ON CONFLICT (id) DO UPDATE
  SET role = EXCLUDED.role, cooperativa_id = EXCLUDED.cooperativa_id, eliminada_at = NULL;
ALTER TABLE public.profiles ENABLE TRIGGER aa_proteger_perfil;

-- ─── 1. Permisos ─────────────────────────────────────────────────────────────
SELECT pg_temp.como('TA');
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_SIN_PERMISO',
  $q$SELECT public.fn_crear_ruta_con_horarios('merida', 'merida', 'lara', 'barquisimeto', NULL, NULL, 300, 15, true, '[]'::jsonb)$q$);
RESET ROLE;

-- ─── 2. Alta atómica de ruta activa con 2 salidas ────────────────────────────
SELECT pg_temp.como('AA');
INSERT INTO tx SELECT 'R1', public.fn_crear_ruta_con_horarios(
  'merida', 'merida', 'lara', 'barquisimeto', NULL, NULL, 300, 18.50, true,
  jsonb_build_array(
    jsonb_build_object('hora', '08:00', 'dias', jsonb_build_array(1, 3, 5), 'capacidad', 31),
    jsonb_build_object('hora', '22:00', 'dias', jsonb_build_array(2, 4), 'capacidad', 40)
  )
);
RESET ROLE;
INSERT INTO ids SELECT 'R1', (v->'ruta'->>'id')::uuid FROM tx WHERE k = 'R1';

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT (v->>'horarios_creados')::int = 2
          AND (v->>'viajes_creados')::int
              = pg_temp.esperadas(ARRAY[1, 3, 5]::smallint[], '08:00')
                + pg_temp.esperadas(ARRAY[2, 4]::smallint[], '22:00')
          AND v->>'hasta' IS NOT NULL
     FROM tx WHERE k = 'R1'),
  'fn_crear_ruta_con_horarios crea la ruta activa, sus 2 horarios y los viajes de 30 días en un paso');

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) FROM public.horarios WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R1') AND activo) = 2
  AND (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R1') AND estado = 'PROGRAMADO')
      = pg_temp.esperadas(ARRAY[1, 3, 5]::smallint[], '08:00') + pg_temp.esperadas(ARRAY[2, 4]::smallint[], '22:00'),
  'las salidas generadas quedan persistidas en horarios y viajes');

-- ─── 3. Si falla una salida (solape), no queda una ruta huérfana ─────────────
SELECT pg_temp.como('AA');
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS',
  $q$SELECT public.fn_crear_ruta_con_horarios(
       'merida', 'merida', 'zulia', 'maracaibo', NULL, NULL, 420, 22, true,
       jsonb_build_array(
         jsonb_build_object('hora', '09:00', 'dias', jsonb_build_array(1, 2), 'capacidad', 31),
         jsonb_build_object('hora', '09:00', 'dias', jsonb_build_array(2, 3), 'capacidad', 31)
       ))$q$);
RESET ROLE;
INSERT INTO resultados (r) SELECT pg_temp.afirma(
  NOT EXISTS (SELECT 1 FROM public.rutas WHERE cooperativa_id = (SELECT v FROM fx WHERE k = 'COOP_A') AND ciudad_destino = 'maracaibo'),
  'un fallo en una salida revierte toda la transacción y no deja ruta huérfana');

-- ─── 4. Ruta en borrador (inactiva) con salidas: no genera viajes todavía ────
SELECT pg_temp.como('AA');
INSERT INTO tx SELECT 'R2', public.fn_crear_ruta_con_horarios(
  'merida', 'merida', 'portuguesa', 'guanare', NULL, NULL, NULL, NULL, false,
  jsonb_build_array(
    jsonb_build_object('hora', '23:15', 'dias', jsonb_build_array(1, 4), 'capacidad', 31)
  )
);
RESET ROLE;
INSERT INTO ids SELECT 'R2', (v->'ruta'->>'id')::uuid FROM tx WHERE k = 'R2';

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT (v->>'horarios_creados')::int = 1 AND (v->>'viajes_creados')::int = 0 AND v->>'hasta' IS NULL FROM tx WHERE k = 'R2')
  AND (SELECT NOT activa FROM public.rutas WHERE id = (SELECT v FROM ids WHERE k = 'R2'))
  AND (SELECT count(*) FROM public.horarios WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND activo) = 1
  AND (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2')) = 0,
  'una ruta inactiva guarda sus salidas en borrador sin crear viajes');

-- ─── 5. Editar, agregar, desactivar y reactivar horarios sobre ruta inactiva ─
SELECT pg_temp.como('AA');
INSERT INTO tx SELECT 'H_BORR', public.fn_guardar_horario(
  NULL, (SELECT v FROM ids WHERE k = 'R2'), '19:00'::time, ARRAY[5]::smallint[], 35, pg_temp.hoy(), NULL
);
-- Solape incluso en ruta inactiva: bloqueado.
INSERT INTO resultados (r) SELECT pg_temp.espera_error('EB_DATOS_INVALIDOS', format(
  $q$SELECT public.fn_guardar_horario(NULL, %L, '19:00'::time, ARRAY[5, 6]::smallint[], 35, pg_temp.hoy(), NULL)$q$,
  (SELECT v FROM ids WHERE k = 'R2')));
INSERT INTO tx SELECT 'H_BORR_OFF', public.fn_cambiar_estado_horario((SELECT (v->>'id')::uuid FROM tx WHERE k = 'H_BORR'), false);
INSERT INTO tx SELECT 'H_BORR_ON', public.fn_cambiar_estado_horario((SELECT (v->>'id')::uuid FROM tx WHERE k = 'H_BORR'), true);
RESET ROLE;

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT (v->>'creadas')::int = 0 AND v->>'hasta' IS NULL FROM tx WHERE k = 'H_BORR')
  AND (SELECT (v->>'creadas')::int = 0 AND v->>'hasta' IS NULL FROM tx WHERE k = 'H_BORR_ON')
  AND (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2')) = 0
  AND (SELECT count(*) FROM public.horarios WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND activo) = 2,
  'agregar y reactivar horarios en una ruta inactiva sigue sin generar viajes');

-- ─── 6. Activar la ruta en borrador genera automáticamente los viajes ────────
UPDATE public.rutas
   SET duracion_estimada_min = 360, precio_pasaje = 16, activa = true
 WHERE id = (SELECT v FROM ids WHERE k = 'R2');

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND estado = 'PROGRAMADO')
    = pg_temp.esperadas(ARRAY[1, 4]::smallint[], '23:15') + pg_temp.esperadas(ARRAY[5]::smallint[], '19:00'),
  'al completar y activar la ruta en borrador se generan automáticamente las salidas de los próximos 30 días');

-- ─── 7. Desactivar ruta retira salidas vacías y conserva las con pasajeros ───
INSERT INTO ids SELECT 'V_PAX', id FROM public.viajes
 WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND estado = 'PROGRAMADO'
 ORDER BY fecha_hora_salida LIMIT 1;

INSERT INTO public.boletos (codigo_boleto, comprador_id, viaje_id, cooperativa_id, asiento, precio, estado)
VALUES ('BOL-BORR-1', (SELECT v FROM fx WHERE k = 'P1'), (SELECT v FROM ids WHERE k = 'V_PAX'),
        (SELECT v FROM fx WHERE k = 'COOP_A'), '1', 16, 'PAGADO');

UPDATE public.rutas SET activa = false WHERE id = (SELECT v FROM ids WHERE k = 'R2');

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND estado = 'PROGRAMADO') = 1
  AND (SELECT estado = 'PROGRAMADO' AND fuera_de_horario AND horario_id IS NULL
         FROM public.viajes WHERE id = (SELECT v FROM ids WHERE k = 'V_PAX')),
  'desactivar la ruta retira las salidas vacías y conserva intacta (fuera de horario) la que tiene pasajeros');

-- ─── 8. Reactivar la ruta readopta la salida con pasajeros y regenera el resto
UPDATE public.rutas SET activa = true WHERE id = (SELECT v FROM ids WHERE k = 'R2');

INSERT INTO resultados (r) SELECT pg_temp.afirma(
  (SELECT count(*) FROM public.viajes WHERE ruta_id = (SELECT v FROM ids WHERE k = 'R2') AND estado = 'PROGRAMADO')
    = pg_temp.esperadas(ARRAY[1, 4]::smallint[], '23:15') + pg_temp.esperadas(ARRAY[5]::smallint[], '19:00')
  AND (SELECT NOT fuera_de_horario AND horario_id IS NOT NULL
         FROM public.viajes WHERE id = (SELECT v FROM ids WHERE k = 'V_PAX')),
  'reactivar la ruta readopta la salida con pasajeros sin duplicarla y regenera las demás');

SELECT string_agg(r, E'\n' ORDER BY n) AS resultado FROM resultados;
ROLLBACK;
