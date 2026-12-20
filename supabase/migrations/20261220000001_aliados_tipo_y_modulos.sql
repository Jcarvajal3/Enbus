-- Base Multi-Vertical: tipo de aliado y módulos habilitados sobre public.cooperativas.
--
--   1. Enum public.tipo_aliado ('COOPERATIVA', 'AGENCIA_VIAJES', 'POSADA').
--   2. Columnas tipo_aliado y modulos en public.cooperativas con defaults compatibles con
--      todas las cooperativas existentes, constraint chk_cooperativas_modulos_validos e índice.
--   3. Protección en trigger aa_proteger_cooperativa para impedir que un admin de aliado
--      modifique directamente tipo_aliado o modulos.
--   4. Función pura fn_modulos_default_aliado(tipo_aliado) para defaults por vertical.
--   5. Concesión de lectura pública por columna (tipo_aliado, modulos) sin revocar las
--      columnas públicas existentes (20261109000009).
--   6. Helpers internos SECURITY DEFINER (_tipo_aliado, _tiene_modulo, _exigir_modulo) sin
--      alterar la firma OUT de _contexto_staff().
--   7. RPC fn_actualizar_modulos_aliado(uuid, tipo_aliado, text[]) exclusiva de super_admin.
--   8. Actualización de fn_checklist_cooperativa() con soporte adaptado para agencias de
--      viajes (paquetes_turisticos sin boletos_bus) usando to_regclass('public.paquetes').
--   9. Comprobaciones de privilegios y estructura al cierre de la transacción.
--
-- Re-ejecutable e idempotente.
BEGIN;

-- ─── 1. Enum tipo_aliado ─────────────────────────────────────────────────────
DO $$
BEGIN
  CREATE TYPE public.tipo_aliado AS ENUM ('COOPERATIVA', 'AGENCIA_VIAJES', 'POSADA');
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON TYPE public.tipo_aliado IS
  'Vertical comercial del aliado en EnBus: cooperativa de transporte, agencia de viajes o posada.';

-- ─── 2. Columnas, constraint e índice en public.cooperativas ─────────────────
ALTER TABLE public.cooperativas
  ADD COLUMN IF NOT EXISTS tipo_aliado public.tipo_aliado NOT NULL DEFAULT 'COOPERATIVA',
  ADD COLUMN IF NOT EXISTS modulos     text[]             NOT NULL DEFAULT ARRAY['boletos_bus', 'encomiendas']::text[];

COMMENT ON COLUMN public.cooperativas.tipo_aliado IS
  'Vertical principal del aliado (COOPERATIVA, AGENCIA_VIAJES, POSADA).';
COMMENT ON COLUMN public.cooperativas.modulos IS
  'Módulos operativos habilitados para el aliado (boletos_bus, encomiendas, paquetes_turisticos, hospedaje).';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'chk_cooperativas_modulos_validos'
       AND conrelid = 'public.cooperativas'::regclass
  ) THEN
    ALTER TABLE public.cooperativas
      ADD CONSTRAINT chk_cooperativas_modulos_validos
      CHECK (
        modulos <@ ARRAY['boletos_bus', 'encomiendas', 'paquetes_turisticos', 'hospedaje']::text[]
        AND cardinality(modulos) >= 1
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cooperativas_tipo_aliado
  ON public.cooperativas (tipo_aliado, estado);

-- Refuerza el trigger existente para que tipo_aliado y modulos solo los cambie EnBus (super_admin o RPC).
CREATE OR REPLACE FUNCTION public.proteger_cooperativa_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') OR coalesce(public.is_super_admin(), false) THEN
    RETURN NEW;
  END IF;
  IF (NEW.estado, NEW.comision_porcentaje, NEW.motivo_estado, NEW.estado_cambiado_at, NEW.estado_cambiado_por,
      NEW.calificacion_promedio, NEW.total_calificaciones)
     IS DISTINCT FROM
     (OLD.estado, OLD.comision_porcentaje, OLD.motivo_estado, OLD.estado_cambiado_at, OLD.estado_cambiado_por,
      OLD.calificacion_promedio, OLD.total_calificaciones) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
      HINT = 'El estado y la comisión de la cooperativa los cambia el equipo de EnBus.';
  END IF;
  IF (NEW.tipo_aliado, NEW.modulos) IS DISTINCT FROM (OLD.tipo_aliado, OLD.modulos) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
      HINT = 'El tipo de aliado y los módulos habilitados los cambia el equipo de EnBus.';
  END IF;
  IF (NEW.nombre, NEW.rif) IS DISTINCT FROM (OLD.nombre, OLD.rif)
     AND OLD.estado::text NOT IN ('PENDIENTE', 'RECHAZADA') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'EB_SIN_PERMISO',
      HINT = 'El nombre y el RIF solo se corrigen mientras la solicitud está en revisión. Escríbenos para cambiarlos.';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.proteger_cooperativa_fn() FROM PUBLIC, anon, authenticated;

-- ─── 3. Módulos por defecto según tipo de aliado ─────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_modulos_default_aliado(p_tipo public.tipo_aliado)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
STRICT
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_tipo
    WHEN 'COOPERATIVA'::public.tipo_aliado    THEN ARRAY['boletos_bus', 'encomiendas']::text[]
    WHEN 'AGENCIA_VIAJES'::public.tipo_aliado THEN ARRAY['paquetes_turisticos']::text[]
    WHEN 'POSADA'::public.tipo_aliado         THEN ARRAY['hospedaje']::text[]
  END;
$$;

COMMENT ON FUNCTION public.fn_modulos_default_aliado(public.tipo_aliado) IS
  'Devuelve el arreglo de módulos por defecto correspondiente a cada valor de public.tipo_aliado.';

REVOKE ALL ON FUNCTION public.fn_modulos_default_aliado(public.tipo_aliado) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_modulos_default_aliado(public.tipo_aliado) TO anon, authenticated, service_role;

-- ─── 4. Lectura pública por columna en public.cooperativas ───────────────────
-- Se suman tipo_aliado y modulos sin revocar las columnas públicas existentes
-- (id, nombre, logo_url, estado, calificacion_promedio, total_calificaciones).
GRANT SELECT (tipo_aliado, modulos)
  ON public.cooperativas TO anon, authenticated;

-- ─── 5. Helpers internos de vertical y módulos ───────────────────────────────
-- No modifica la firma OUT de public._contexto_staff().
CREATE OR REPLACE FUNCTION public._tipo_aliado(p_cooperativa_id uuid)
RETURNS public.tipo_aliado
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT c.tipo_aliado
    FROM public.cooperativas c
   WHERE c.id = p_cooperativa_id;
$$;

COMMENT ON FUNCTION public._tipo_aliado(uuid) IS
  'Helper interno SECURITY DEFINER: devuelve el tipo_aliado de una fila de public.cooperativas.';

CREATE OR REPLACE FUNCTION public._tiene_modulo(p_cooperativa_id uuid, p_modulo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
    (SELECT p_modulo = ANY(c.modulos)
       FROM public.cooperativas c
      WHERE c.id = p_cooperativa_id),
    false
  );
$$;

COMMENT ON FUNCTION public._tiene_modulo(uuid, text) IS
  'Helper interno SECURITY DEFINER: indica si un aliado tiene habilitado un módulo específico.';

CREATE OR REPLACE FUNCTION public._exigir_modulo(p_cooperativa_id uuid, p_modulo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT coalesce(public._tiene_modulo(p_cooperativa_id, p_modulo), false) THEN
    PERFORM public._fallar(
      'EB_MODULO_NO_HABILITADO',
      'Tu cuenta no tiene habilitado este módulo. Contacta a soporte de EnBus.',
      jsonb_build_object('modulo', p_modulo)
    );
  END IF;
END $$;

COMMENT ON FUNCTION public._exigir_modulo(uuid, text) IS
  'Helper interno SECURITY DEFINER: exige que el aliado tenga habilitado p_modulo o falla con EB_MODULO_NO_HABILITADO.';

REVOKE ALL ON FUNCTION public._tipo_aliado(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._tiene_modulo(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._exigir_modulo(uuid, text) FROM PUBLIC, anon, authenticated;

-- ─── 6. RPC de administración de tipo y módulos ──────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_actualizar_modulos_aliado(
  p_cooperativa_id uuid,
  p_tipo_aliado    public.tipo_aliado,
  p_modulos        text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_modulos_validos constant text[] := ARRAY['boletos_bus', 'encomiendas', 'paquetes_turisticos', 'hospedaje']::text[];
  v_modulos         text[];
BEGIN
  IF NOT coalesce(public.is_super_admin(), false) THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el super administrador puede actualizar el tipo y los módulos de un aliado.'
    );
  END IF;

  IF p_cooperativa_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar el aliado que deseas actualizar.',
      '{"campo":"cooperativa_id"}'::jsonb
    );
  END IF;

  IF p_tipo_aliado IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar el tipo de aliado.',
      '{"campo":"tipo_aliado"}'::jsonb
    );
  END IF;

  IF p_modulos IS NULL OR cardinality(p_modulos) = 0 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes habilitar al menos un módulo para el aliado.',
      '{"campo":"modulos"}'::jsonb
    );
  END IF;

  IF EXISTS (SELECT 1 FROM unnest(p_modulos) AS m WHERE m IS NULL) THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La lista de módulos contiene valores vacíos o nulos.',
      '{"campo":"modulos"}'::jsonb
    );
  END IF;

  -- Elimina duplicados preservando el orden original.
  SELECT ARRAY(
    SELECT elem
      FROM (
        SELECT m AS elem, min(ord) AS primer_ord
          FROM unnest(p_modulos) WITH ORDINALITY AS t(m, ord)
         GROUP BY m
      ) dedup
     ORDER BY primer_ord
  ) INTO v_modulos;

  IF v_modulos IS NULL OR cardinality(v_modulos) = 0 OR NOT (v_modulos <@ v_modulos_validos) THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Uno o más módulos seleccionados no son válidos.',
      jsonb_build_object('campo', 'modulos', 'modulos_validos', to_jsonb(v_modulos_validos))
    );
  END IF;

  UPDATE public.cooperativas
     SET tipo_aliado = p_tipo_aliado,
         modulos     = v_modulos,
         updated_at  = now()
   WHERE id = p_cooperativa_id;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este aliado.');
  END IF;

  RETURN jsonb_build_object(
    'id', p_cooperativa_id,
    'tipo_aliado', p_tipo_aliado,
    'modulos', to_jsonb(v_modulos)
  );
END $$;

COMMENT ON FUNCTION public.fn_actualizar_modulos_aliado(uuid, public.tipo_aliado, text[]) IS
  'Actualiza tipo_aliado y modulos de un aliado. Exclusiva de super_admin; deduplica y valida contra el catálogo oficial.';

REVOKE ALL ON FUNCTION public.fn_actualizar_modulos_aliado(uuid, public.tipo_aliado, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_actualizar_modulos_aliado(uuid, public.tipo_aliado, text[]) TO authenticated;

-- ─── 7. Checklist de puesta en marcha multi-vertical ─────────────────────────
-- Basado en 20261122000001_tarifas_por_cooperativa.sql.
-- · Si el aliado NO tiene 'boletos_bus' y SÍ tiene 'paquetes_turisticos', devuelve el checklist
--   adaptado (datos_ok, metodos_ok, paquetes_ok + conteos compatibles).
-- · Si tiene 'boletos_bus' (o cualquier otra combinación), conserva exactamente la lógica vigente.
CREATE OR REPLACE FUNCTION public.fn_checklist_cooperativa()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx                   record;
  v_c                     record;
  v_metodos_pago          bigint;
  v_metodos_digitales     bigint;
  v_sucursales            bigint;
  v_taquilleros           bigint;
  v_invitaciones          bigint;
  v_paquetes_publicados   bigint := 0;
  v_datos_ok              boolean;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT estado, motivo_estado, estado_cambiado_at, tipo_aliado, modulos,
         nombre, rif, telefono, email
    INTO v_c
    FROM public.cooperativas
   WHERE id = v_ctx.o_cooperativa_id;

  IF NOT ('boletos_bus' = ANY(v_c.modulos)) AND 'paquetes_turisticos' = ANY(v_c.modulos) THEN
    SELECT count(*) INTO v_metodos_pago
      FROM public.metodos_pago_cooperativa
     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activo;

    SELECT count(*) INTO v_metodos_digitales
      FROM public.metodos_pago_cooperativa
     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activo AND tipo <> 'EFECTIVO';

    SELECT count(*) INTO v_sucursales
      FROM public.sucursales
     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activa;

    SELECT count(*) INTO v_taquilleros
      FROM public.profiles
     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND role = 'taquillero';

    SELECT count(*) INTO v_invitaciones
      FROM public.invitaciones
     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND NOT usado
       AND revocada_at IS NULL AND expira_at > now();

    -- Consulta dinámica para no fallar antes de que exista public.paquetes.
    IF to_regclass('public.paquetes') IS NOT NULL THEN
      EXECUTE 'SELECT count(*) FROM public.paquetes WHERE cooperativa_id = $1 AND estado::text = ''PUBLICADO'''
         INTO v_paquetes_publicados
        USING v_ctx.o_cooperativa_id;
    END IF;

    v_datos_ok :=
      length(btrim(coalesce(v_c.nombre, ''))) >= 2
      AND length(btrim(coalesce(v_c.rif, ''))) >= 5
      AND (
        length(btrim(coalesce(v_c.telefono, ''))) > 0
        OR length(btrim(coalesce(v_c.email, ''))) > 0
      );

    RETURN jsonb_build_object(
      'estado', v_c.estado,
      'motivo_estado', v_c.motivo_estado,
      'estado_cambiado_at', v_c.estado_cambiado_at,
      'tipo_aliado', v_c.tipo_aliado,
      'modulos', to_jsonb(v_c.modulos),
      'datos_ok', v_datos_ok,
      'metodos_ok', v_metodos_digitales > 0,
      'paquetes_ok', v_paquetes_publicados > 0,
      'paquetes_publicados', v_paquetes_publicados,
      'sucursales', v_sucursales,
      'metodos_pago', v_metodos_pago,
      'metodos_digitales', v_metodos_digitales,
      'rutas', 0,
      'buses', 0,
      'tarifas_activas', 0,
      'viajes_proximos', 0,
      'taquilleros', v_taquilleros,
      'invitaciones_pendientes', v_invitaciones
    );
  END IF;

  RETURN jsonb_build_object(
    'estado', v_c.estado,
    'motivo_estado', v_c.motivo_estado,
    'estado_cambiado_at', v_c.estado_cambiado_at,
    'tipo_aliado', v_c.tipo_aliado,
    'modulos', to_jsonb(v_c.modulos),
    'sucursales', (SELECT count(*) FROM public.sucursales WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activa),
    'metodos_pago', (SELECT count(*) FROM public.metodos_pago_cooperativa
                      WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activo),
    'metodos_digitales', (SELECT count(*) FROM public.metodos_pago_cooperativa
                           WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activo AND tipo <> 'EFECTIVO'),
    'rutas', (SELECT count(*) FROM public.rutas
               WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activa AND coalesce(precio_pasaje, 0) > 0),
    'buses', (SELECT count(*) FROM public.buses WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activo),
    'tarifas_activas', (SELECT count(*) FROM public.tarifas
                         WHERE cooperativa_id = v_ctx.o_cooperativa_id AND activa = true),
    'viajes_proximos', (SELECT count(*) FROM public.viajes
                         WHERE cooperativa_id = v_ctx.o_cooperativa_id AND estado = 'PROGRAMADO'
                           AND fecha_hora_salida > now()),
    'taquilleros', (SELECT count(*) FROM public.profiles
                     WHERE cooperativa_id = v_ctx.o_cooperativa_id AND role = 'taquillero'),
    'invitaciones_pendientes', (SELECT count(*) FROM public.invitaciones
                                 WHERE cooperativa_id = v_ctx.o_cooperativa_id AND NOT usado
                                   AND revocada_at IS NULL AND expira_at > now())
  );
END $$;

COMMENT ON FUNCTION public.fn_checklist_cooperativa() IS
  'Devuelve el estado y progreso de puesta en marcha del aliado autenticado; adapta los indicadores cuando es agencia de viajes (paquetes_turisticos sin boletos_bus).';

REVOKE ALL ON FUNCTION public.fn_checklist_cooperativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_checklist_cooperativa() TO authenticated;

-- ─── 8. Comprobaciones de privilegios e integridad ───────────────────────────
DO $$
DECLARE
  v_rol      text;
  v_cols     text;
  v_helper   text;
  v_publicas constant text[] := ARRAY[
    'id', 'nombre', 'logo_url', 'estado',
    'calificacion_promedio', 'total_calificaciones',
    'tipo_aliado', 'modulos'
  ];
  v_helpers  constant text[] := ARRAY[
    'public._tipo_aliado(uuid)',
    'public._tiene_modulo(uuid, text)',
    'public._exigir_modulo(uuid, text)',
    'public.proteger_cooperativa_fn()'
  ];
BEGIN
  -- 1) Columnas públicas y privadas en public.cooperativas.
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_table_privilege(v_rol::name, 'public.cooperativas', 'SELECT') THEN
      RAISE EXCEPTION '% conserva SELECT sobre toda la tabla cooperativas', v_rol;
    END IF;

    SELECT string_agg(a.attname::text, ', ' ORDER BY a.attnum) INTO v_cols
      FROM pg_attribute a
     WHERE a.attrelid = 'public.cooperativas'::regclass
       AND a.attnum > 0
       AND NOT a.attisdropped
       AND has_column_privilege(v_rol::name, a.attrelid, a.attnum, 'SELECT')
       AND a.attname::text <> ALL (v_publicas);
    IF v_cols IS NOT NULL THEN
      RAISE EXCEPTION '% puede leer columnas privadas de cooperativas: %', v_rol, v_cols;
    END IF;

    SELECT string_agg(c, ', ') INTO v_cols
      FROM unnest(v_publicas) c
     WHERE NOT has_column_privilege(v_rol::name, 'public.cooperativas', c, 'SELECT');
    IF v_cols IS NOT NULL THEN
      RAISE EXCEPTION '% no puede leer columnas públicas de cooperativas: %', v_rol, v_cols;
    END IF;
  END LOOP;

  -- 2) Helpers internos y trigger inaccesibles por PostgREST.
  FOREACH v_helper IN ARRAY v_helpers LOOP
    FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF has_function_privilege(v_rol::name, v_helper, 'EXECUTE') THEN
        RAISE EXCEPTION '% puede ejecutar función interna %', v_rol, v_helper;
      END IF;
    END LOOP;
  END LOOP;

  -- 3) Privilegios de RPCs nuevas / actualizadas.
  IF has_function_privilege('anon', 'public.fn_actualizar_modulos_aliado(uuid, public.tipo_aliado, text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon puede ejecutar fn_actualizar_modulos_aliado';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.fn_actualizar_modulos_aliado(uuid, public.tipo_aliado, text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated no puede ejecutar fn_actualizar_modulos_aliado';
  END IF;
  IF has_function_privilege('anon', 'public.fn_checklist_cooperativa()', 'EXECUTE') THEN
    RAISE EXCEPTION 'anon puede ejecutar fn_checklist_cooperativa';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.fn_checklist_cooperativa()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated no puede ejecutar fn_checklist_cooperativa';
  END IF;
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF NOT has_function_privilege(v_rol::name, 'public.fn_modulos_default_aliado(public.tipo_aliado)', 'EXECUTE') THEN
      RAISE EXCEPTION '% no puede ejecutar fn_modulos_default_aliado', v_rol;
    END IF;
  END LOOP;

  -- 4) Constraint de módulos presente.
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'chk_cooperativas_modulos_validos'
       AND conrelid = 'public.cooperativas'::regclass
  ) THEN
    RAISE EXCEPTION 'Falta constraint chk_cooperativas_modulos_validos en public.cooperativas';
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
