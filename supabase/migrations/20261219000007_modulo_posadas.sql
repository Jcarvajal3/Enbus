-- Migración 7 · Módulo `posadas` (Posadas y estadías verificadas).
-- Cierra la visión completa de la portada bajo el mismo rol de aliado y `cooperativa_modulos`.
-- Re-ejecutable.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
                 WHERE n.nspname = 'public' AND t.typname = 'estado_posada_reserva') THEN
    CREATE TYPE public.estado_posada_reserva AS ENUM ('RESERVADA', 'CONFIRMADA', 'CHECK_IN', 'CHECK_OUT', 'CANCELADA');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.posadas (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cooperativa_id uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  nombre         text NOT NULL,
  estado_geo     text NOT NULL,
  ciudad         text NOT NULL,
  direccion      text NOT NULL,
  descripcion    text,
  servicios      text[] NOT NULL DEFAULT ARRAY[]::text[],
  fotos          text[] NOT NULL DEFAULT ARRAY[]::text[],
  checkin_hora   text DEFAULT '15:00',
  checkout_hora  text DEFAULT '12:00',
  publicada      boolean NOT NULL DEFAULT false,
  activo         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_posadas_coop ON public.posadas (cooperativa_id, activo, publicada);
CREATE INDEX IF NOT EXISTS idx_posadas_ubicacion ON public.posadas (estado_geo, ciudad) WHERE activo AND publicada;

DROP TRIGGER IF EXISTS set_posadas_updated_at ON public.posadas;
CREATE TRIGGER set_posadas_updated_at
  BEFORE UPDATE ON public.posadas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.posadas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Anon ve posadas publicadas" ON public.posadas;
DROP POLICY IF EXISTS "Auth ve posadas publicadas o propias" ON public.posadas;
DROP POLICY IF EXISTS "Admin gestiona posadas" ON public.posadas;

CREATE POLICY "Anon ve posadas publicadas" ON public.posadas
  FOR SELECT TO anon
  USING (activo = true AND publicada = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'posadas'));
CREATE POLICY "Auth ve posadas publicadas o propias" ON public.posadas
  FOR SELECT TO authenticated
  USING (
    (activo = true AND publicada = true AND public.cooperativa_tiene_modulo(cooperativa_id, 'posadas'))
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );
CREATE POLICY "Admin gestiona posadas" ON public.posadas
  FOR ALL TO authenticated
  USING (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'posadas'))
  )
  WITH CHECK (
    (select public.is_super_admin())
    OR ((select public.user_role()) = 'admin_cooperativa'
        AND cooperativa_id = (select public.user_cooperativa_id())
        AND public.cooperativa_tiene_modulo(cooperativa_id, 'posadas'))
  );

REVOKE ALL ON public.posadas FROM anon;
GRANT SELECT ON public.posadas TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.posadas TO authenticated;
GRANT ALL ON public.posadas TO service_role;

CREATE TABLE IF NOT EXISTS public.posada_habitaciones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  posada_id       uuid NOT NULL REFERENCES public.posadas(id) ON DELETE CASCADE,
  nombre          text NOT NULL,
  capacidad       integer NOT NULL CHECK (capacidad BETWEEN 1 AND 20),
  cantidad_total  integer NOT NULL DEFAULT 1 CHECK (cantidad_total BETWEEN 1 AND 200),
  precio_noche_usd numeric(10,2) NOT NULL CHECK (precio_noche_usd > 0),
  descripcion     text,
  activo          boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_posada_habitaciones_posada ON public.posada_habitaciones (posada_id, activo);
ALTER TABLE public.posada_habitaciones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura habitaciones posada" ON public.posada_habitaciones;
DROP POLICY IF EXISTS "Admin gestiona habitaciones posada" ON public.posada_habitaciones;
CREATE POLICY "Lectura habitaciones posada" ON public.posada_habitaciones
  FOR SELECT TO anon, authenticated
  USING (EXISTS (SELECT 1 FROM public.posadas p WHERE p.id = posada_habitaciones.posada_id));
CREATE POLICY "Admin gestiona habitaciones posada" ON public.posada_habitaciones
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.posadas p
     WHERE p.id = posada_habitaciones.posada_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.posadas p
     WHERE p.id = posada_habitaciones.posada_id
       AND ((select public.is_super_admin())
            OR ((select public.user_role()) = 'admin_cooperativa' AND p.cooperativa_id = (select public.user_cooperativa_id())))
  ));

REVOKE ALL ON public.posada_habitaciones FROM anon;
GRANT SELECT ON public.posada_habitaciones TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.posada_habitaciones TO authenticated;
GRANT ALL ON public.posada_habitaciones TO service_role;

CREATE TABLE IF NOT EXISTS public.posada_reservas (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo          text UNIQUE NOT NULL,
  cooperativa_id  uuid NOT NULL REFERENCES public.cooperativas(id),
  posada_id       uuid NOT NULL REFERENCES public.posadas(id),
  habitacion_id   uuid NOT NULL REFERENCES public.posada_habitaciones(id),
  cliente_id      uuid NOT NULL REFERENCES public.profiles(id),
  orden_id        uuid REFERENCES public.ordenes(id) ON DELETE SET NULL,
  check_in        date NOT NULL,
  check_out       date NOT NULL,
  noches          integer NOT NULL CHECK (noches >= 1),
  huespedes       integer NOT NULL CHECK (huespedes >= 1),
  monto_total_usd numeric(12,2) NOT NULL CHECK (monto_total_usd > 0),
  estado          public.estado_posada_reserva NOT NULL DEFAULT 'RESERVADA',
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_posada_reservas_fechas CHECK (check_out > check_in)
);

CREATE INDEX IF NOT EXISTS idx_posada_reservas_hab_fechas
  ON public.posada_reservas (habitacion_id, check_in, check_out)
  WHERE estado <> 'CANCELADA';
CREATE INDEX IF NOT EXISTS idx_posada_reservas_coop ON public.posada_reservas (cooperativa_id, created_at DESC);

DROP TRIGGER IF EXISTS set_posada_reservas_updated_at ON public.posada_reservas;
CREATE TRIGGER set_posada_reservas_updated_at
  BEFORE UPDATE ON public.posada_reservas
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.posada_reservas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Cliente o cooperativa ven reservas posada" ON public.posada_reservas;
CREATE POLICY "Cliente o cooperativa ven reservas posada" ON public.posada_reservas
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );
REVOKE ALL ON public.posada_reservas FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.posada_reservas FROM authenticated;
GRANT SELECT ON public.posada_reservas TO authenticated;
GRANT ALL ON public.posada_reservas TO service_role;

CREATE OR REPLACE FUNCTION public.fn_reservar_posada(
  p_habitacion_id uuid,
  p_check_in date,
  p_check_out date,
  p_huespedes integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_hab public.posada_habitaciones;
  v_pos public.posadas;
  v_ocupadas integer;
  v_noches integer;
  v_total numeric;
  v_res public.posada_reservas;
  v_ord public.ordenes;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para reservar tu estadía.');
  END IF;
  IF p_check_in IS NULL OR p_check_out IS NULL OR p_check_out <= p_check_in
     OR p_check_in < (now() AT TIME ZONE 'America/Caracas')::date THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige fechas válidas de entrada y salida.');
  END IF;

  SELECT * INTO v_hab FROM public.posada_habitaciones WHERE id = p_habitacion_id AND activo = true FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'Esta habitación no está disponible.');
  END IF;
  SELECT * INTO v_pos FROM public.posadas WHERE id = v_hab.posada_id AND activo = true AND publicada = true;
  IF NOT FOUND OR NOT public.cooperativa_tiene_modulo(v_pos.cooperativa_id, 'posadas') THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'Esta posada no está disponible.');
  END IF;
  IF p_huespedes < 1 OR p_huespedes > v_hab.capacidad THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('Esta habitación admite hasta %s huéspedes.', v_hab.capacidad), '{"campo":"huespedes"}');
  END IF;

  SELECT count(*) INTO v_ocupadas
    FROM public.posada_reservas r
   WHERE r.habitacion_id = v_hab.id
     AND r.estado <> 'CANCELADA'
     AND r.check_in < p_check_out AND r.check_out > p_check_in;
  IF v_ocupadas >= v_hab.cantidad_total THEN
    PERFORM public._fallar('EB_SIN_DISPONIBILIDAD', 'No hay habitaciones libres en esas fechas.');
  END IF;

  v_noches := p_check_out - p_check_in;
  v_total := round(v_hab.precio_noche_usd * v_noches, 2);

  INSERT INTO public.posada_reservas (
    codigo, cooperativa_id, posada_id, habitacion_id, cliente_id,
    check_in, check_out, noches, huespedes, monto_total_usd, estado
  ) VALUES (
    public._generar_codigo_prefijo('POS'), v_pos.cooperativa_id, v_pos.id, v_hab.id, v_uid,
    p_check_in, p_check_out, v_noches, p_huespedes, v_total, 'RESERVADA'
  ) RETURNING * INTO v_res;

  INSERT INTO public.ordenes (
    codigo_orden, cooperativa_id, comprador_id, tipo, referencia_id,
    monto_total_usd, permite_abono, estado
  ) VALUES (
    public._generar_codigo_prefijo('ORD'), v_pos.cooperativa_id, v_uid, 'posada', v_res.id,
    v_total, false, 'PENDIENTE'
  ) RETURNING * INTO v_ord;

  UPDATE public.posada_reservas SET orden_id = v_ord.id WHERE id = v_res.id RETURNING * INTO v_res;

  RETURN jsonb_build_object('reserva', to_jsonb(v_res), 'orden', to_jsonb(v_ord));
END $$;

REVOKE ALL ON FUNCTION public.fn_reservar_posada(uuid, date, date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reservar_posada(uuid, date, date, integer) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
