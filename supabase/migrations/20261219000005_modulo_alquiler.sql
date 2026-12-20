-- Migración 5 · Módulo `alquiler` (Alquiler de buses / vans / viajes privados para grupos).
-- Flujo comercial: Solicitud (cliente) → Cotización (operador) → Aceptación + Orden (con anticipo)
-- → Asignación y bloqueo automático en `vehiculo_bloqueos` para evitar choque con `viajes`.
-- Re-ejecutable.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_alquiler_solicitud') THEN
    CREATE TYPE public.estado_alquiler_solicitud AS ENUM (
      'ABIERTA', 'COTIZADA', 'ACEPTADA', 'RECHAZADA', 'CANCELADA'
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_alquiler_reserva') THEN
    CREATE TYPE public.estado_alquiler_reserva AS ENUM (
      'PENDIENTE_ANTICIPO', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA'
    );
  END IF;
END $$;

-- ─── 1. Solicitudes de cotización ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.alquiler_solicitudes (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo                 text UNIQUE NOT NULL,
  cooperativa_id         uuid REFERENCES public.cooperativas(id) ON DELETE SET NULL,
  cliente_id             uuid NOT NULL REFERENCES public.profiles(id),
  origen                 text NOT NULL,
  destino                text NOT NULL,
  fecha_salida           timestamptz NOT NULL,
  fecha_regreso          timestamptz NOT NULL,
  pasajeros              integer NOT NULL CHECK (pasajeros BETWEEN 1 AND 200),
  tipo_vehiculo_preferido public.tipo_vehiculo,
  itinerario_notas       text,
  estado                 public.estado_alquiler_solicitud NOT NULL DEFAULT 'ABIERTA',
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_alquiler_solicitud_rango CHECK (fecha_regreso > fecha_salida)
);

CREATE INDEX IF NOT EXISTS idx_alquiler_solicitudes_coop
  ON public.alquiler_solicitudes (cooperativa_id, estado, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alquiler_solicitudes_cliente
  ON public.alquiler_solicitudes (cliente_id, created_at DESC);

DROP TRIGGER IF EXISTS set_alquiler_solicitudes_updated_at ON public.alquiler_solicitudes;
CREATE TRIGGER set_alquiler_solicitudes_updated_at
  BEFORE UPDATE ON public.alquiler_solicitudes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.alquiler_solicitudes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente o cooperativa ven solicitudes alquiler" ON public.alquiler_solicitudes;
CREATE POLICY "Cliente o cooperativa ven solicitudes alquiler" ON public.alquiler_solicitudes
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (cooperativa_id IS NULL AND public.cooperativa_tiene_modulo((select public.user_cooperativa_id()), 'alquiler'))
    OR (select public.is_super_admin())
  );

REVOKE ALL ON public.alquiler_solicitudes FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.alquiler_solicitudes FROM authenticated;
GRANT SELECT ON public.alquiler_solicitudes TO authenticated;
GRANT ALL ON public.alquiler_solicitudes TO service_role;

-- ─── 2. Cotizaciones ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.alquiler_cotizaciones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  solicitud_id    uuid NOT NULL REFERENCES public.alquiler_solicitudes(id) ON DELETE CASCADE,
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  bus_id          uuid REFERENCES public.buses(id) ON DELETE SET NULL,
  monto_total_usd numeric(12,2) NOT NULL CHECK (monto_total_usd > 0),
  anticipo_usd    numeric(12,2) NOT NULL DEFAULT 0 CHECK (anticipo_usd >= 0 AND anticipo_usd <= monto_total_usd),
  incluye_chofer  boolean NOT NULL DEFAULT true,
  incluye_peajes  boolean NOT NULL DEFAULT false,
  condiciones     text,
  valida_hasta    timestamptz,
  aceptada        boolean NOT NULL DEFAULT false,
  creada_por      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alquiler_cotizaciones_sol ON public.alquiler_cotizaciones (solicitud_id);
CREATE INDEX IF NOT EXISTS idx_alquiler_cotizaciones_coop ON public.alquiler_cotizaciones (cooperativa_id, created_at DESC);

ALTER TABLE public.alquiler_cotizaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente o cooperativa ven cotizaciones alquiler" ON public.alquiler_cotizaciones;
CREATE POLICY "Cliente o cooperativa ven cotizaciones alquiler" ON public.alquiler_cotizaciones
  FOR SELECT TO authenticated
  USING (
    cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
    OR EXISTS (
      SELECT 1 FROM public.alquiler_solicitudes s
       WHERE s.id = alquiler_cotizaciones.solicitud_id AND s.cliente_id = auth.uid()
    )
  );

REVOKE ALL ON public.alquiler_cotizaciones FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.alquiler_cotizaciones FROM authenticated;
GRANT SELECT ON public.alquiler_cotizaciones TO authenticated;
GRANT ALL ON public.alquiler_cotizaciones TO service_role;

-- ─── 3. Reservas confirmadas ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.alquiler_reservas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo          text UNIQUE NOT NULL,
  solicitud_id    uuid NOT NULL REFERENCES public.alquiler_solicitudes(id),
  cotizacion_id   uuid UNIQUE NOT NULL REFERENCES public.alquiler_cotizaciones(id),
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id),
  cliente_id      uuid NOT NULL REFERENCES public.profiles(id),
  orden_id        uuid REFERENCES public.ordenes(id) ON DELETE SET NULL,
  bus_id          uuid REFERENCES public.buses(id) ON DELETE SET NULL,
  chofer_id       uuid REFERENCES public.choferes(id) ON DELETE SET NULL,
  fecha_salida    timestamptz NOT NULL,
  fecha_regreso   timestamptz NOT NULL,
  monto_total_usd numeric(12,2) NOT NULL CHECK (monto_total_usd > 0),
  anticipo_usd    numeric(12,2) NOT NULL DEFAULT 0 CHECK (anticipo_usd >= 0),
  estado          public.estado_alquiler_reserva NOT NULL DEFAULT 'PENDIENTE_ANTICIPO',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alquiler_reservas_coop ON public.alquiler_reservas (cooperativa_id, fecha_salida DESC);

DROP TRIGGER IF EXISTS set_alquiler_reservas_updated_at ON public.alquiler_reservas;
CREATE TRIGGER set_alquiler_reservas_updated_at
  BEFORE UPDATE ON public.alquiler_reservas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.alquiler_reservas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente o cooperativa ven reservas alquiler" ON public.alquiler_reservas;
CREATE POLICY "Cliente o cooperativa ven reservas alquiler" ON public.alquiler_reservas
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );

REVOKE ALL ON public.alquiler_reservas FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.alquiler_reservas FROM authenticated;
GRANT SELECT ON public.alquiler_reservas TO authenticated;
GRANT ALL ON public.alquiler_reservas TO service_role;

-- ─── 4. RPCs ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_crear_solicitud_alquiler(
  p_origen text,
  p_destino text,
  p_fecha_salida timestamptz,
  p_fecha_regreso timestamptz,
  p_pasajeros integer,
  p_cooperativa_id uuid DEFAULT NULL,
  p_tipo_vehiculo public.tipo_vehiculo DEFAULT NULL,
  p_itinerario_notas text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row public.alquiler_solicitudes;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para solicitar una cotización.');
  END IF;
  IF p_cooperativa_id IS NOT NULL AND NOT public.cooperativa_tiene_modulo(p_cooperativa_id, 'alquiler') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Esa empresa no tiene habilitado alquiler de unidades.');
  END IF;
  IF p_fecha_salida <= now() OR p_fecha_regreso <= p_fecha_salida THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Revisa las fechas de salida y regreso.');
  END IF;

  INSERT INTO public.alquiler_solicitudes (
    codigo, cooperativa_id, cliente_id, origen, destino,
    fecha_salida, fecha_regreso, pasajeros, tipo_vehiculo_preferido, itinerario_notas
  ) VALUES (
    public._generar_codigo_prefijo('ALQ'), p_cooperativa_id, v_uid, btrim(p_origen), btrim(p_destino),
    p_fecha_salida, p_fecha_regreso, p_pasajeros, p_tipo_vehiculo, nullif(btrim(coalesce(p_itinerario_notas, '')), '')
  ) RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END $$;

CREATE OR REPLACE FUNCTION public.fn_enviar_cotizacion_alquiler(
  p_solicitud_id uuid,
  p_monto_total_usd numeric,
  p_anticipo_usd numeric DEFAULT 0,
  p_bus_id uuid DEFAULT NULL,
  p_condiciones text DEFAULT NULL,
  p_incluye_chofer boolean DEFAULT true,
  p_incluye_peajes boolean DEFAULT false,
  p_valida_hasta timestamptz DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_sol public.alquiler_solicitudes;
  v_cot public.alquiler_cotizaciones;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF NOT public.cooperativa_tiene_modulo(v_ctx.o_cooperativa_id, 'alquiler') THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Tu empresa no tiene activo el módulo de alquiler.');
  END IF;
  SELECT * INTO v_sol FROM public.alquiler_solicitudes WHERE id = p_solicitud_id FOR UPDATE;
  IF NOT FOUND OR (v_sol.cooperativa_id IS NOT NULL AND v_sol.cooperativa_id <> v_ctx.o_cooperativa_id) THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esa solicitud.');
  END IF;
  IF v_sol.estado NOT IN ('ABIERTA', 'COTIZADA') THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Esta solicitud ya no admite cotizaciones.');
  END IF;
  IF p_bus_id IS NOT NULL THEN
    PERFORM public._validar_disponibilidad_vehiculo(
      v_ctx.o_cooperativa_id, p_bus_id, v_sol.fecha_salida, v_sol.fecha_regreso
    );
  END IF;

  INSERT INTO public.alquiler_cotizaciones (
    solicitud_id, cooperativa_id, bus_id, monto_total_usd, anticipo_usd,
    incluye_chofer, incluye_peajes, condiciones, valida_hasta, creada_por
  ) VALUES (
    v_sol.id, v_ctx.o_cooperativa_id, p_bus_id, round(p_monto_total_usd, 2), round(coalesce(p_anticipo_usd, 0), 2),
    coalesce(p_incluye_chofer, true), coalesce(p_incluye_peajes, false),
    nullif(btrim(coalesce(p_condiciones, '')), ''), p_valida_hasta, v_ctx.o_uid
  ) RETURNING * INTO v_cot;

  UPDATE public.alquiler_solicitudes SET estado = 'COTIZADA' WHERE id = v_sol.id;
  RETURN to_jsonb(v_cot);
END $$;

CREATE OR REPLACE FUNCTION public.fn_aceptar_cotizacion_alquiler(p_cotizacion_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cot public.alquiler_cotizaciones;
  v_sol public.alquiler_solicitudes;
  v_res public.alquiler_reservas;
  v_ord public.ordenes;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para aceptar la cotización.');
  END IF;
  SELECT * INTO v_cot FROM public.alquiler_cotizaciones WHERE id = p_cotizacion_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esa cotización.');
  END IF;
  SELECT * INTO v_sol FROM public.alquiler_solicitudes WHERE id = v_cot.solicitud_id FOR UPDATE;
  IF v_sol.cliente_id <> v_uid THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'Solo el cliente que creó la solicitud puede aceptarla.');
  END IF;
  IF v_sol.estado NOT IN ('ABIERTA', 'COTIZADA') THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Esta solicitud ya fue resuelta.');
  END IF;
  IF v_cot.valida_hasta IS NOT NULL AND v_cot.valida_hasta < now() THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Esta cotización ya venció.');
  END IF;
  IF v_cot.bus_id IS NOT NULL THEN
    PERFORM public._validar_disponibilidad_vehiculo(
      v_cot.cooperativa_id, v_cot.bus_id, v_sol.fecha_salida, v_sol.fecha_regreso
    );
  END IF;

  INSERT INTO public.alquiler_reservas (
    codigo, solicitud_id, cotizacion_id, cooperativa_id, cliente_id, bus_id,
    fecha_salida, fecha_regreso, monto_total_usd, anticipo_usd, estado
  ) VALUES (
    public._generar_codigo_prefijo('ALQR'), v_sol.id, v_cot.id, v_cot.cooperativa_id, v_uid, v_cot.bus_id,
    v_sol.fecha_salida, v_sol.fecha_regreso, v_cot.monto_total_usd, v_cot.anticipo_usd, 'PENDIENTE_ANTICIPO'
  ) RETURNING * INTO v_res;

  INSERT INTO public.ordenes (
    codigo_orden, cooperativa_id, comprador_id, tipo, referencia_id,
    monto_total_usd, permite_abono, anticipo_minimo_usd, estado
  ) VALUES (
    public._generar_codigo_prefijo('ORD'), v_cot.cooperativa_id, v_uid, 'alquiler', v_res.id,
    v_cot.monto_total_usd, (v_cot.anticipo_usd > 0 AND v_cot.anticipo_usd < v_cot.monto_total_usd),
    nullif(v_cot.anticipo_usd, 0), 'PENDIENTE'
  ) RETURNING * INTO v_ord;

  UPDATE public.alquiler_reservas SET orden_id = v_ord.id WHERE id = v_res.id RETURNING * INTO v_res;
  UPDATE public.alquiler_cotizaciones SET aceptada = true WHERE id = v_cot.id;
  UPDATE public.alquiler_solicitudes SET estado = 'ACEPTADA', cooperativa_id = v_cot.cooperativa_id WHERE id = v_sol.id;

  IF v_cot.bus_id IS NOT NULL THEN
    INSERT INTO public.vehiculo_bloqueos (
      cooperativa_id, bus_id, inicio, fin, motivo, referencia_tipo, referencia_id, creado_por
    ) VALUES (
      v_cot.cooperativa_id, v_cot.bus_id, v_sol.fecha_salida, v_sol.fecha_regreso,
      'Alquiler ' || v_res.codigo, 'alquiler', v_res.id, v_uid
    );
  END IF;

  RETURN jsonb_build_object('reserva', to_jsonb(v_res), 'orden', to_jsonb(v_ord));
END $$;

REVOKE ALL ON FUNCTION public.fn_crear_solicitud_alquiler(text, text, timestamptz, timestamptz, integer, uuid, public.tipo_vehiculo, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_crear_solicitud_alquiler(text, text, timestamptz, timestamptz, integer, uuid, public.tipo_vehiculo, text) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_enviar_cotizacion_alquiler(uuid, numeric, numeric, uuid, text, boolean, boolean, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_enviar_cotizacion_alquiler(uuid, numeric, numeric, uuid, text, boolean, boolean, timestamptz) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_aceptar_cotizacion_alquiler(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_aceptar_cotizacion_alquiler(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
