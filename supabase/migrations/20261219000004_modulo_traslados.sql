-- Migración 4 · Módulo `traslados` (Aeropuerto + Ejecutivo interurbano).
-- Ambos comparten ~85 % del dominio: dirección exacta, fecha/hora elegida por el cliente, precio por
-- tipo de vehículo (`sedan`, `van`, `minibus`, `bus`), equipaje y asignación de unidad/chofer.
-- Re-ejecutable.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'tipo_traslado') THEN
    CREATE TYPE public.tipo_traslado AS ENUM ('aeropuerto', 'interurbano');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_traslado') THEN
    CREATE TYPE public.estado_traslado AS ENUM (
      'SOLICITADO', 'CONFIRMADO', 'ASIGNADO', 'EN_CURSO', 'COMPLETADO', 'CANCELADO'
    );
  END IF;
END $$;

-- ─── 1. Tarifas por corredor/zona y tipo de vehículo ─────────────────────────
CREATE TABLE IF NOT EXISTS public.traslado_tarifas (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id         uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  tipo                   public.tipo_traslado NOT NULL,
  nombre                 text NOT NULL,
  origen_zona            text NOT NULL,
  destino_zona           text NOT NULL,
  tipo_vehiculo          public.tipo_vehiculo NOT NULL,
  max_pasajeros          integer NOT NULL CHECK (max_pasajeros BETWEEN 1 AND 80),
  max_maletas            integer NOT NULL DEFAULT 2 CHECK (max_maletas >= 0),
  precio_base_usd        numeric(10,2) NOT NULL CHECK (precio_base_usd > 0),
  recargo_nocturno_usd   numeric(10,2) NOT NULL DEFAULT 0 CHECK (recargo_nocturno_usd >= 0),
  recargo_maleta_usd     numeric(10,2) NOT NULL DEFAULT 0 CHECK (recargo_maleta_usd >= 0),
  duracion_estimada_min  integer NOT NULL DEFAULT 60 CHECK (duracion_estimada_min BETWEEN 10 AND 1440),
  politica_espera        text,
  activo                 boolean NOT NULL DEFAULT true,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_traslado_tarifas_coop ON public.traslado_tarifas (cooperativa_id, activo);
CREATE INDEX IF NOT EXISTS idx_traslado_tarifas_tipo ON public.traslado_tarifas (tipo, activo);

DROP TRIGGER IF EXISTS set_traslado_tarifas_updated_at ON public.traslado_tarifas;
CREATE TRIGGER set_traslado_tarifas_updated_at
  BEFORE UPDATE ON public.traslado_tarifas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.traslado_tarifas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anon ve traslado tarifas activas" ON public.traslado_tarifas;
DROP POLICY IF EXISTS "Auth ve traslado tarifas activas o propias" ON public.traslado_tarifas;
DROP POLICY IF EXISTS "Admin gestiona traslado tarifas" ON public.traslado_tarifas;

CREATE POLICY "Anon ve traslado tarifas activas" ON public.traslado_tarifas
  FOR SELECT TO anon
  USING (activo = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'traslados'));

CREATE POLICY "Auth ve traslado tarifas activas o propias" ON public.traslado_tarifas
  FOR SELECT TO authenticated
  USING (
    (activo = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'traslados'))
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );

CREATE POLICY "Admin gestiona traslado tarifas" ON public.traslado_tarifas
  FOR ALL TO authenticated
  USING (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'traslados'))
  )
  WITH CHECK (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'traslados'))
  );

REVOKE ALL ON public.traslado_tarifas FROM anon;
GRANT SELECT ON public.traslado_tarifas TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.traslado_tarifas TO authenticated;
GRANT ALL ON public.traslado_tarifas TO service_role;

-- ─── 2. Reservas de traslado ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.traslado_reservas (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo            text UNIQUE NOT NULL,
  cooperativa_id    uuid NOT NULL REFERENCES public.cooperativas(id),
  tarifa_id         uuid REFERENCES public.traslado_tarifas(id) ON DELETE SET NULL,
  cliente_id        uuid NOT NULL REFERENCES public.profiles(id),
  orden_id          uuid REFERENCES public.ordenes(id) ON DELETE SET NULL,
  bus_id            uuid REFERENCES public.buses(id) ON DELETE SET NULL,
  chofer_id         uuid REFERENCES public.choferes(id) ON DELETE SET NULL,
  tipo              public.tipo_traslado NOT NULL,
  origen_direccion  text NOT NULL,
  destino_direccion text NOT NULL,
  fecha_hora_inicio timestamptz NOT NULL,
  fecha_hora_fin    timestamptz NOT NULL,
  numero_vuelo      text,
  pasajeros         integer NOT NULL CHECK (pasajeros BETWEEN 1 AND 80),
  maletas           integer NOT NULL DEFAULT 0 CHECK (maletas >= 0),
  precio_total_usd  numeric(10,2) NOT NULL CHECK (precio_total_usd > 0),
  notas_cliente     text,
  estado            public.estado_traslado NOT NULL DEFAULT 'SOLICITADO',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_traslado_reservas_rango CHECK (fecha_hora_fin > fecha_hora_inicio)
);

CREATE INDEX IF NOT EXISTS idx_traslado_reservas_coop_fecha
  ON public.traslado_reservas (cooperativa_id, fecha_hora_inicio DESC);
CREATE INDEX IF NOT EXISTS idx_traslado_reservas_cliente
  ON public.traslado_reservas (cliente_id, created_at DESC);

DROP TRIGGER IF EXISTS set_traslado_reservas_updated_at ON public.traslado_reservas;
CREATE TRIGGER set_traslado_reservas_updated_at
  BEFORE UPDATE ON public.traslado_reservas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.traslado_reservas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente o cooperativa ven traslados" ON public.traslado_reservas;
CREATE POLICY "Cliente o cooperativa ven traslados" ON public.traslado_reservas
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );

REVOKE ALL ON public.traslado_reservas FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.traslado_reservas FROM authenticated;
GRANT SELECT ON public.traslado_reservas TO authenticated;
GRANT ALL ON public.traslado_reservas TO service_role;

-- ─── 3. RPCs ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_crear_reserva_traslado(
  p_tarifa_id uuid,
  p_origen_direccion text,
  p_destino_direccion text,
  p_fecha_hora_inicio timestamptz,
  p_pasajeros integer,
  p_maletas integer DEFAULT 0,
  p_numero_vuelo text DEFAULT NULL,
  p_notas text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tar public.traslado_tarifas;
  v_hora_ve integer;
  v_recargo_noc numeric := 0;
  v_recargo_mal numeric := 0;
  v_total numeric;
  v_fin timestamptz;
  v_res public.traslado_reservas;
  v_ord public.ordenes;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para reservar tu traslado.');
  END IF;
  SELECT * INTO v_tar FROM public.traslado_tarifas WHERE id = p_tarifa_id AND activo = true;
  IF NOT FOUND OR NOT public.cooperativa_tiene_modulo(v_tar.cooperativa_id, 'traslados') THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'Esta tarifa de traslado no está disponible.');
  END IF;
  IF p_fecha_hora_inicio <= now() THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige una fecha y hora futura.', '{"campo":"fecha_hora_inicio"}');
  END IF;
  IF p_pasajeros < 1 OR p_pasajeros > v_tar.max_pasajeros THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('Esta opción admite entre 1 y %s pasajeros.', v_tar.max_pasajeros), '{"campo":"pasajeros"}');
  END IF;
  IF coalesce(p_maletas, 0) < 0 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Cantidad de maletas inválida.', '{"campo":"maletas"}');
  END IF;

  v_hora_ve := extract(hour FROM p_fecha_hora_inicio AT TIME ZONE 'America/Caracas')::integer;
  IF v_hora_ve >= 21 OR v_hora_ve < 6 THEN
    v_recargo_noc := v_tar.recargo_nocturno_usd;
  END IF;
  IF coalesce(p_maletas, 0) > v_tar.max_maletas THEN
    v_recargo_mal := (p_maletas - v_tar.max_maletas) * v_tar.recargo_maleta_usd;
  END IF;

  v_total := round(v_tar.precio_base_usd + v_recargo_noc + v_recargo_mal, 2);
  v_fin := p_fecha_hora_inicio + make_interval(mins => v_tar.duracion_estimada_min);

  INSERT INTO public.traslado_reservas (
    codigo, cooperativa_id, tarifa_id, cliente_id, tipo,
    origen_direccion, destino_direccion, fecha_hora_inicio, fecha_hora_fin,
    numero_vuelo, pasajeros, maletas, precio_total_usd, notas_cliente, estado
  ) VALUES (
    public._generar_codigo_prefijo('TR'), v_tar.cooperativa_id, v_tar.id, v_uid, v_tar.tipo,
    btrim(p_origen_direccion), btrim(p_destino_direccion), p_fecha_hora_inicio, v_fin,
    nullif(btrim(coalesce(p_numero_vuelo, '')), ''), p_pasajeros, coalesce(p_maletas, 0),
    v_total, nullif(btrim(coalesce(p_notas, '')), ''), 'SOLICITADO'
  ) RETURNING * INTO v_res;

  INSERT INTO public.ordenes (
    codigo_orden, cooperativa_id, comprador_id, tipo, referencia_id,
    monto_total_usd, permite_abono, estado
  ) VALUES (
    public._generar_codigo_prefijo('ORD'), v_tar.cooperativa_id, v_uid, 'traslado', v_res.id,
    v_total, false, 'PENDIENTE'
  ) RETURNING * INTO v_ord;

  UPDATE public.traslado_reservas SET orden_id = v_ord.id WHERE id = v_res.id RETURNING * INTO v_res;

  RETURN jsonb_build_object('reserva', to_jsonb(v_res), 'orden', to_jsonb(v_ord));
END $$;

CREATE OR REPLACE FUNCTION public.fn_asignar_traslado(
  p_reserva_id uuid,
  p_bus_id uuid,
  p_chofer_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_res public.traslado_reservas;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF NOT public.cooperativa_tiene_modulo(v_ctx.o_cooperativa_id, 'traslados') THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Tu empresa no tiene activo el módulo de traslados.');
  END IF;
  SELECT * INTO v_res FROM public.traslado_reservas
   WHERE id = p_reserva_id AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese traslado.');
  END IF;
  IF v_res.estado IN ('COMPLETADO', 'CANCELADO') THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Este traslado ya está cerrado.');
  END IF;

  IF p_chofer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.choferes c
     WHERE c.id = p_chofer_id AND c.cooperativa_id = v_ctx.o_cooperativa_id AND c.activo = true
  ) THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'El chofer seleccionado no está activo en tu empresa.');
  END IF;

  PERFORM public._validar_disponibilidad_vehiculo(
    v_ctx.o_cooperativa_id, p_bus_id, v_res.fecha_hora_inicio, v_res.fecha_hora_fin,
    NULL, 'traslado', v_res.id
  );

  DELETE FROM public.vehiculo_bloqueos WHERE referencia_tipo = 'traslado' AND referencia_id = v_res.id;
  INSERT INTO public.vehiculo_bloqueos (
    cooperativa_id, bus_id, inicio, fin, motivo, referencia_tipo, referencia_id, creado_por
  ) VALUES (
    v_ctx.o_cooperativa_id, p_bus_id, v_res.fecha_hora_inicio, v_res.fecha_hora_fin,
    'Traslado ' || v_res.codigo, 'traslado', v_res.id, v_ctx.o_uid
  );

  UPDATE public.traslado_reservas
     SET bus_id = p_bus_id,
         chofer_id = p_chofer_id,
         estado = CASE WHEN estado IN ('SOLICITADO', 'CONFIRMADO') THEN 'ASIGNADO'::public.estado_traslado ELSE estado END
   WHERE id = v_res.id
   RETURNING * INTO v_res;

  RETURN to_jsonb(v_res);
END $$;

CREATE OR REPLACE FUNCTION public.fn_actualizar_estado_traslado(
  p_reserva_id uuid,
  p_estado public.estado_traslado
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_res public.traslado_reservas;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT * INTO v_res FROM public.traslado_reservas
   WHERE id = p_reserva_id AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese traslado.');
  END IF;
  UPDATE public.traslado_reservas SET estado = p_estado WHERE id = v_res.id RETURNING * INTO v_res;
  IF p_estado = 'CANCELADO' THEN
    DELETE FROM public.vehiculo_bloqueos WHERE referencia_tipo = 'traslado' AND referencia_id = v_res.id;
  END IF;
  RETURN to_jsonb(v_res);
END $$;

REVOKE ALL ON FUNCTION public.fn_crear_reserva_traslado(uuid, text, text, timestamptz, integer, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_crear_reserva_traslado(uuid, text, text, timestamptz, integer, integer, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_asignar_traslado(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_asignar_traslado(uuid, uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_actualizar_estado_traslado(uuid, public.estado_traslado) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_actualizar_estado_traslado(uuid, public.estado_traslado) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
