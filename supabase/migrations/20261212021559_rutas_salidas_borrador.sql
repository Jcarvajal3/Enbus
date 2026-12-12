-- Salidas en borrador al crear o editar rutas inactivas, creación atómica de ruta con salidas
-- y limpieza de salidas vacías al desactivar una ruta.
--   1. fn_guardar_horario y fn_cambiar_estado_horario: permiten guardar/reactivar horarios en
--      rutas inactivas (en borrador), validando solapes y sin generar viajes mientras la ruta
--      esté desactivada.
--   2. generar_salidas_ruta_fn (trigger zz_generar_salidas_ruta): al activar una ruta genera
--      sus salidas de los próximos 30 días (como hasta ahora); al desactivarla retira sus
--      salidas futuras vacías generadas por horario (_retirar_salidas) conservando intactas
--      las que ya tienen pasajeros o encomiendas.
--   3. fn_crear_ruta_con_horarios: crea la ruta y todas sus salidas iniciales en una sola
--      transacción (si alguna salida falla, no queda una ruta a medias).
-- Re-ejecutable.
BEGIN;

-- ─── 1. Trigger de rutas: activar genera, desactivar retira vacías ───────────
CREATE OR REPLACE FUNCTION public.generar_salidas_ruta_fn()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_ids uuid[];
BEGIN
  IF NEW.activa AND NOT coalesce(OLD.activa, false) THEN
    BEGIN
      PERFORM public._generar_salidas(NEW.cooperativa_id);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'generar_salidas_ruta_fn (activar): %', SQLERRM;
    END;
  ELSIF NOT NEW.activa AND coalesce(OLD.activa, false) THEN
    BEGIN
      PERFORM public._lock_horarios(NEW.cooperativa_id);
      SELECT array_agg(v.id) INTO v_ids
        FROM public.viajes v
       WHERE v.cooperativa_id = NEW.cooperativa_id
         AND v.ruta_id = NEW.id
         AND v.horario_id IS NOT NULL
         AND v.estado = 'PROGRAMADO'
         AND v.fecha_hora_salida > now();
      PERFORM public._retirar_salidas(v_ids);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'generar_salidas_ruta_fn (desactivar): %', SQLERRM;
    END;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS zz_generar_salidas_ruta ON public.rutas;
CREATE TRIGGER zz_generar_salidas_ruta AFTER UPDATE OF activa ON public.rutas
  FOR EACH ROW WHEN (OLD.activa IS DISTINCT FROM NEW.activa)
  EXECUTE FUNCTION public.generar_salidas_ruta_fn();

-- ─── 2. fn_guardar_horario: permite guardar salidas en rutas inactivas ───────
CREATE OR REPLACE FUNCTION public.fn_guardar_horario(
  p_id uuid, p_ruta_id uuid, p_hora_salida time, p_dias smallint[], p_capacidad integer,
  p_vigente_desde date, p_vigente_hasta date
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record; v_hoy date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_h public.horarios; v_ruta record; v_hora time; v_dias smallint[]; v_id uuid;
  v_hora_cambio boolean := false; v_ids uuid[]; v_ret jsonb := '{"quitadas":0,"conservadas":[]}'::jsonb;
  v_creadas integer := 0; v_hasta date;
  m record; v_nueva timestamptz; v_mov_ids uuid[] := ARRAY[]::uuid[]; v_sin_unidad integer := 0;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el administrador de la cooperativa puede crear horarios.');
  END IF;
  PERFORM public._lock_horarios(v_ctx.o_cooperativa_id);

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_h FROM public.horarios h WHERE h.id = p_id AND h.cooperativa_id = v_ctx.o_cooperativa_id FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese horario en tu cooperativa.');
    END IF;
  END IF;

  -- Ruta (activa o en borrador; si está inactiva no se generan viajes hasta activarla)
  IF p_ruta_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige la ruta del horario.', '{"campo":"ruta"}');
  END IF;
  SELECT r.id, r.activa, r.duracion_estimada_min INTO v_ruta
    FROM public.rutas r WHERE r.id = p_ruta_id AND r.cooperativa_id = v_ctx.o_cooperativa_id;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      'No encontramos esa ruta en tu cooperativa. Actualiza la página y vuelve a elegirla.', '{"campo":"ruta"}');
  END IF;

  -- Hora (minutos exactos)
  IF p_hora_salida IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige la hora de salida.', '{"campo":"hora"}');
  END IF;
  v_hora := make_time(extract(hour FROM p_hora_salida)::integer, extract(minute FROM p_hora_salida)::integer, 0);

  -- Días (sin repetidos, ordenados)
  SELECT array_agg(DISTINCT x ORDER BY x) INTO v_dias FROM unnest(p_dias) AS x;
  IF v_dias IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige al menos un día de la semana.', '{"campo":"dias"}');
  END IF;
  IF NOT public._dias_horario_validos(v_dias) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Los días de la semana no son válidos. Elige entre lunes y domingo.',
                           '{"campo":"dias"}');
  END IF;

  -- Capacidad
  IF p_capacidad IS NULL OR p_capacidad < 1 OR p_capacidad > 80 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'La capacidad debe estar entre 1 y 80 puestos.', '{"campo":"capacidad"}');
  END IF;

  -- Vigencia
  IF p_vigente_desde IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige desde qué día vale el horario.', '{"campo":"desde"}');
  END IF;
  IF p_vigente_desde < v_hoy AND (p_id IS NULL OR p_vigente_desde IS DISTINCT FROM v_h.vigente_desde) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'El horario no puede empezar en una fecha que ya pasó.', '{"campo":"desde"}');
  END IF;
  IF p_vigente_hasta IS NOT NULL AND p_vigente_hasta < p_vigente_desde THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'La fecha final no puede ser anterior a la inicial.', '{"campo":"hasta"}');
  END IF;

  -- Solape con otro horario activo (incluso si la ruta está en borrador)
  IF (p_id IS NULL OR v_h.activo)
     AND public._horario_solapado(v_ctx.o_cooperativa_id, p_id, p_ruta_id, v_hora, v_dias, p_vigente_desde, p_vigente_hasta) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      'Ya hay otro horario de esta ruta a esa hora que comparte alguno de esos días. Cámbialo o edita el existente.',
      '{"campo":"hora"}');
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.horarios (cooperativa_id, ruta_id, hora_salida, dias, capacidad, vigente_desde, vigente_hasta, creado_por)
    VALUES (v_ctx.o_cooperativa_id, p_ruta_id, v_hora, v_dias, p_capacidad, p_vigente_desde, p_vigente_hasta, v_ctx.o_uid)
    RETURNING id INTO v_id;
  ELSE
    v_id := p_id;
    v_hora_cambio := v_h.hora_salida IS DISTINCT FROM v_hora;
    UPDATE public.horarios
       SET ruta_id = p_ruta_id, hora_salida = v_hora, dias = v_dias, capacidad = p_capacidad,
           vigente_desde = p_vigente_desde, vigente_hasta = p_vigente_hasta
     WHERE id = v_id;

    IF v_h.activo THEN
      IF v_hora_cambio THEN
        FOR m IN
          SELECT v.id, v.fecha_servicio, v.fecha_hora_salida, v.fecha_hora_llegada_est
            FROM public.viajes v
           WHERE v.horario_id = v_id AND v.estado = 'PROGRAMADO' AND v.fecha_hora_salida > now()
             AND v.ruta_id = p_ruta_id AND v.fecha_servicio IS NOT NULL
             AND extract(dow FROM v.fecha_servicio)::smallint = ANY (v_dias)
             AND v.fecha_servicio >= p_vigente_desde
             AND (p_vigente_hasta IS NULL OR v.fecha_servicio <= p_vigente_hasta)
           ORDER BY v.id FOR UPDATE
        LOOP
          v_nueva := (m.fecha_servicio + v_hora) AT TIME ZONE 'America/Caracas';
          CONTINUE WHEN v_nueva = m.fecha_hora_salida OR v_nueva <= now();
          CONTINUE WHEN public._es_no_laborable(v_ctx.o_cooperativa_id, m.fecha_servicio);
          CONTINUE WHEN EXISTS (SELECT 1 FROM public.boletos b WHERE b.viaje_id = m.id)
                     OR EXISTS (SELECT 1 FROM public.encomiendas e WHERE e.viaje_id = m.id);
          CONTINUE WHEN EXISTS (SELECT 1 FROM public.viajes x
                                 WHERE x.cooperativa_id = v_ctx.o_cooperativa_id AND x.ruta_id = p_ruta_id
                                   AND x.fecha_hora_salida = v_nueva AND x.estado = 'PROGRAMADO'
                                   AND x.horario_id IS NULL AND x.fuera_de_horario);
          UPDATE public.viajes
             SET fecha_hora_salida = v_nueva,
                 fecha_hora_llegada_est = v_nueva + coalesce(make_interval(mins => v_ruta.duracion_estimada_min),
                                                             m.fecha_hora_llegada_est - m.fecha_hora_salida)
           WHERE id = m.id;
          v_mov_ids := v_mov_ids || m.id;
        END LOOP;

        IF cardinality(v_mov_ids) > 0 THEN
          PERFORM 1 FROM public.buses b
            WHERE b.id IN (SELECT v.bus_id FROM public.viajes v WHERE v.id = ANY (v_mov_ids) AND v.bus_id IS NOT NULL)
            ORDER BY b.id FOR UPDATE;
          FOR m IN
            SELECT v.id, v.bus_id, v.fecha_hora_salida, v.fecha_hora_llegada_est
              FROM public.viajes v
             WHERE v.id = ANY (v_mov_ids) AND v.bus_id IS NOT NULL
             ORDER BY v.fecha_hora_salida, v.id
          LOOP
            IF EXISTS (SELECT 1 FROM public.viajes o
                        WHERE o.bus_id = m.bus_id AND o.estado = 'PROGRAMADO' AND o.id <> m.id
                          AND o.fecha_hora_salida < m.fecha_hora_llegada_est
                          AND o.fecha_hora_llegada_est > m.fecha_hora_salida) THEN
              UPDATE public.viajes SET bus_id = NULL, numero_unidad = NULL, nombre_chofer = NULL WHERE id = m.id;
              v_sin_unidad := v_sin_unidad + 1;
            END IF;
          END LOOP;
        END IF;
      END IF;

      SELECT array_agg(x.id) INTO v_ids
        FROM (SELECT v.id, v.ruta_id, v.fecha_hora_salida,
                     coalesce(v.fecha_servicio, (v.fecha_hora_salida AT TIME ZONE 'America/Caracas')::date) AS fs
                FROM public.viajes v
               WHERE v.horario_id = v_id AND v.estado = 'PROGRAMADO' AND v.fecha_hora_salida > now()) x
       WHERE NOT (x.ruta_id = p_ruta_id
                  AND extract(dow FROM x.fs)::smallint = ANY (v_dias)
                  AND x.fs >= p_vigente_desde AND (p_vigente_hasta IS NULL OR x.fs <= p_vigente_hasta)
                  AND NOT public._es_no_laborable(v_ctx.o_cooperativa_id, x.fs)
                  AND (NOT v_hora_cambio
                       OR (x.fecha_hora_salida AT TIME ZONE 'America/Caracas')::time = v_hora));
      v_ret := public._retirar_salidas(v_ids);

      UPDATE public.viajes v
         SET asientos_totales = z.tot, asientos_disponibles = greatest(z.tot - z.ocu, 0)
        FROM (SELECT l.id, o.ocu, greatest(p_capacidad, o.mayor, o.ocu) AS tot
                FROM (SELECT vj.id FROM public.viajes vj
                       WHERE vj.horario_id = v_id AND vj.estado = 'PROGRAMADO' AND vj.fecha_hora_salida > now()
                         AND vj.bus_id IS NULL AND vj.numero_unidad IS NULL
                       ORDER BY vj.id FOR UPDATE) l
                CROSS JOIN LATERAL (
                  SELECT count(*)::integer AS ocu,
                         coalesce(max(CASE WHEN b.asiento ~ '^[0-9]+$' THEN b.asiento::integer END), 0) AS mayor
                    FROM public.boletos b
                   WHERE b.viaje_id = l.id AND b.estado IN ('RESERVADO', 'PAGADO', 'USADO')) o) z
       WHERE v.id = z.id;
    END IF;
  END IF;

  IF (p_id IS NULL OR v_h.activo) AND v_ruta.activa THEN
    v_creadas := public._generar_salidas(v_ctx.o_cooperativa_id, v_id);
    v_hasta := least(v_hoy + public._horizonte_salidas(), coalesce(p_vigente_hasta, v_hoy + public._horizonte_salidas()));
  END IF;

  RETURN jsonb_build_object('id', v_id, 'creadas', v_creadas, 'quitadas', (v_ret->>'quitadas')::integer,
                            'conservadas', v_ret->'conservadas', 'hasta', v_hasta,
                            'movidas', cardinality(v_mov_ids), 'sin_unidad_por_choque', v_sin_unidad);
END $$;

-- ─── 3. fn_cambiar_estado_horario: permite reactivar salidas en borrador ─────
CREATE OR REPLACE FUNCTION public.fn_cambiar_estado_horario(p_id uuid, p_activo boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record; v_hoy date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_h public.horarios; v_ruta_activa boolean; v_ids uuid[]; v_ret jsonb := '{"quitadas":0,"conservadas":[]}'::jsonb;
  v_creadas integer := 0; v_hasta date;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el administrador de la cooperativa puede cambiar los horarios.');
  END IF;
  IF p_activo IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Indica si el horario queda activo o inactivo.', '{"campo":"activo"}');
  END IF;
  PERFORM public._lock_horarios(v_ctx.o_cooperativa_id);
  SELECT * INTO v_h FROM public.horarios h WHERE h.id = p_id AND h.cooperativa_id = v_ctx.o_cooperativa_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese horario en tu cooperativa.');
  END IF;

  IF p_activo THEN
    SELECT r.activa INTO v_ruta_activa FROM public.rutas r WHERE r.id = v_h.ruta_id;
    IF public._horario_solapado(v_ctx.o_cooperativa_id, p_id, v_h.ruta_id, v_h.hora_salida, v_h.dias,
                                v_h.vigente_desde, v_h.vigente_hasta) THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS',
        'Ya hay otro horario activo de esta ruta a esa hora que comparte alguno de esos días.', '{"campo":"hora"}');
    END IF;
    UPDATE public.horarios SET activo = true WHERE id = p_id;
    IF coalesce(v_ruta_activa, false) THEN
      v_creadas := public._generar_salidas(v_ctx.o_cooperativa_id, p_id);
      v_hasta := least(v_hoy + public._horizonte_salidas(),
                       coalesce(v_h.vigente_hasta, v_hoy + public._horizonte_salidas()));
    END IF;
  ELSE
    UPDATE public.horarios SET activo = false WHERE id = p_id;
    SELECT array_agg(v.id) INTO v_ids FROM public.viajes v
     WHERE v.horario_id = p_id AND v.estado = 'PROGRAMADO' AND v.fecha_hora_salida > now();
    v_ret := public._retirar_salidas(v_ids);
  END IF;

  RETURN jsonb_build_object('id', p_id, 'creadas', v_creadas, 'quitadas', (v_ret->>'quitadas')::integer,
                            'conservadas', v_ret->'conservadas', 'hasta', v_hasta,
                            'movidas', 0, 'sin_unidad_por_choque', 0);
END $$;

-- ─── 4. fn_crear_ruta_con_horarios: alta atómica de ruta + salidas ───────────
CREATE OR REPLACE FUNCTION public.fn_crear_ruta_con_horarios(
  p_estado_origen text,
  p_ciudad_origen text,
  p_estado_destino text,
  p_ciudad_destino text,
  p_terminal_origen text,
  p_terminal_destino text,
  p_duracion_estimada_min integer,
  p_precio_pasaje numeric,
  p_activa boolean,
  p_horarios jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_hoy date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_estado_origen text := left(btrim(coalesce(p_estado_origen, '')), 80);
  v_ciudad_origen text := left(btrim(coalesce(p_ciudad_origen, '')), 80);
  v_estado_destino text := left(btrim(coalesce(p_estado_destino, '')), 80);
  v_ciudad_destino text := left(btrim(coalesce(p_ciudad_destino, '')), 80);
  v_term_origen text := nullif(btrim(coalesce(p_terminal_origen, '')), '');
  v_term_destino text := nullif(btrim(coalesce(p_terminal_destino, '')), '');
  v_activa boolean := coalesce(p_activa, false);
  v_horarios jsonb := coalesce(p_horarios, '[]'::jsonb);
  v_ruta public.rutas;
  t record;
  v_hora_txt text; v_hora time;
  v_dias smallint[];
  v_cap_txt text; v_cap integer;
  v_desde_txt text; v_desde date;
  v_hasta_txt text; v_hasta_h date;
  v_res jsonb;
  v_horarios_creados integer := 0;
  v_viajes_creados integer := 0;
  v_hasta_max date;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el administrador de la cooperativa puede crear rutas.');
  END IF;

  IF v_estado_origen = '' OR v_ciudad_origen = '' OR v_estado_destino = '' OR v_ciudad_destino = '' THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige el estado y la ciudad de origen y de destino.', '{"campo":"destino"}');
  END IF;
  IF lower(v_ciudad_origen) = lower(v_ciudad_destino) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'El origen y el destino deben ser ciudades distintas.', '{"campo":"destino"}');
  END IF;
  IF p_duracion_estimada_min IS NULL THEN
    IF v_activa THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS',
        'Para activar la ruta escribe cuánto dura el viaje (por ejemplo, 8 h 30 min), o déjala inactiva.',
        '{"campo":"duracion"}');
    END IF;
  ELSIF p_duracion_estimada_min <= 0 OR p_duracion_estimada_min > 2939 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      'Escribe cuánto dura el viaje: horas de 0 a 48 y minutos de 0 a 59 (por ejemplo, 8 h 30 min).',
      '{"campo":"duracion"}');
  END IF;
  IF p_precio_pasaje IS NULL THEN
    IF v_activa THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS',
        'Para activar la ruta escribe el precio del pasaje en dólares, o déjala inactiva.');
    END IF;
  ELSIF p_precio_pasaje <= 0 OR p_precio_pasaje > 1000 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Escribe el precio del pasaje en dólares, por ejemplo 15 o 15,50.');
  END IF;

  IF jsonb_typeof(v_horarios) <> 'array' THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Revisa las salidas de la ruta.', '{"campo":"salidas"}');
  END IF;
  IF jsonb_array_length(v_horarios) > 50 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Puedes agregar hasta 50 salidas a la vez.', '{"campo":"salidas"}');
  END IF;

  PERFORM public._lock_horarios(v_ctx.o_cooperativa_id);

  INSERT INTO public.rutas (
    cooperativa_id, estado_origen, ciudad_origen, estado_destino, ciudad_destino,
    terminal_origen, terminal_destino, duracion_estimada_min, precio_pasaje, activa
  )
  VALUES (
    v_ctx.o_cooperativa_id, v_estado_origen, v_ciudad_origen, v_estado_destino, v_ciudad_destino,
    v_term_origen, v_term_destino, p_duracion_estimada_min, p_precio_pasaje, v_activa
  )
  RETURNING * INTO v_ruta;

  FOR t IN SELECT elem, idx FROM jsonb_array_elements(v_horarios) WITH ORDINALITY AS x(elem, idx) LOOP
    IF jsonb_typeof(t.elem) <> 'object' THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Revisa las salidas de la ruta.',
                             jsonb_build_object('campo', 'salidas', 'indice', t.idx - 1));
    END IF;

    v_hora_txt := btrim(coalesce(t.elem->>'hora', ''));
    IF v_hora_txt !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:00)?$' THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige la hora de salida.',
                             jsonb_build_object('campo', 'hora', 'indice', t.idx - 1));
    END IF;
    v_hora := v_hora_txt::time;

    IF coalesce(jsonb_typeof(t.elem->'dias'), '') <> 'array' THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige al menos un día de la semana.',
                             jsonb_build_object('campo', 'dias', 'indice', t.idx - 1));
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(t.elem->'dias') AS d WHERE d !~ '^[0-6]$') THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Los días de la semana no son válidos. Elige entre lunes y domingo.',
                             jsonb_build_object('campo', 'dias', 'indice', t.idx - 1));
    END IF;
    SELECT coalesce(array_agg(d::smallint), ARRAY[]::smallint[]) INTO v_dias
      FROM jsonb_array_elements_text(t.elem->'dias') AS d;

    v_cap_txt := btrim(coalesce(t.elem->>'capacidad', ''));
    IF v_cap_txt !~ '^[0-9]{1,3}$' THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'La capacidad debe estar entre 1 y 80 puestos.',
                             jsonb_build_object('campo', 'capacidad', 'indice', t.idx - 1));
    END IF;
    v_cap := v_cap_txt::integer;

    v_desde_txt := btrim(coalesce(t.elem->>'desde', ''));
    IF v_desde_txt = '' THEN
      v_desde := v_hoy;
    ELSIF v_desde_txt ~ '^\d{4}-\d{2}-\d{2}$' THEN
      v_desde := v_desde_txt::date;
    ELSE
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige desde qué día vale el horario.',
                             jsonb_build_object('campo', 'desde', 'indice', t.idx - 1));
    END IF;

    v_hasta_txt := btrim(coalesce(t.elem->>'hasta', ''));
    IF v_hasta_txt = '' THEN
      v_hasta_h := NULL;
    ELSIF v_hasta_txt ~ '^\d{4}-\d{2}-\d{2}$' THEN
      v_hasta_h := v_hasta_txt::date;
    ELSE
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Revisa la fecha final.',
                             jsonb_build_object('campo', 'hasta', 'indice', t.idx - 1));
    END IF;

    v_res := public.fn_guardar_horario(NULL, v_ruta.id, v_hora, v_dias, v_cap, v_desde, v_hasta_h);
    v_horarios_creados := v_horarios_creados + 1;
    v_viajes_creados := v_viajes_creados + coalesce((v_res->>'creadas')::integer, 0);
    IF v_res->>'hasta' IS NOT NULL THEN
      v_hasta_max := greatest(coalesce(v_hasta_max, (v_res->>'hasta')::date), (v_res->>'hasta')::date);
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ruta', to_jsonb(v_ruta),
    'horarios_creados', v_horarios_creados,
    'viajes_creados', v_viajes_creados,
    'hasta', v_hasta_max
  );
END $$;

-- ─── 5. Permisos ─────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.generar_salidas_ruta_fn() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.fn_guardar_horario(uuid, uuid, time, smallint[], integer, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_guardar_horario(uuid, uuid, time, smallint[], integer, date, date) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_cambiar_estado_horario(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cambiar_estado_horario(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_crear_ruta_con_horarios(text, text, text, text, text, text, integer, numeric, boolean, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_crear_ruta_con_horarios(text, text, text, text, text, text, integer, numeric, boolean, jsonb) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
