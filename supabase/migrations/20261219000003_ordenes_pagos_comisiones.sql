-- Migración 3 · Órdenes, pagos extensibles (con soporte de abonos) y comisiones por módulo.
-- Mantiene 100 % compatible el flujo actual de `boletos` y `encomiendas` (boleto_id / encomienda_id
-- y RPCs existentes), y prepara una capa única para `traslados`, `alquiler`, `paquetes` y `posadas`.
--   1. Enums `tipo_orden` y `estado_orden`.
--   2. Tabla `ordenes`: cabecera comercial unificada con soporte de pago total y abonos parciales.
--   3. Extensión compatible de `pagos` (`orden_id`, `tipo_recurso`, `recurso_id`, `es_abono`) y
--      relajación de `check_pago_referencia`.
--   4. Tablas `cooperativa_comisiones_modulo` y `comisiones_ciclo_detalle` (% distinto por vertical).
--   5. RPCs de cobro/verificación para órdenes: `fn_registrar_pago_orden`, `fn_aprobar_pago_orden`,
--      `fn_rechazar_pago_orden`, `fn_pagos_ordenes_por_verificar`.
-- Re-ejecutable.
BEGIN;

-- ─── 1. Enums ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'tipo_orden'
  ) THEN
    CREATE TYPE public.tipo_orden AS ENUM (
      'boleto', 'encomienda', 'traslado', 'alquiler', 'paquete', 'posada'
    );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'estado_orden'
  ) THEN
    CREATE TYPE public.estado_orden AS ENUM (
      'PENDIENTE', 'ABONO_PARCIAL', 'PAGADA', 'CANCELADA', 'REEMBOLSADA'
    );
  END IF;
END $$;

-- ─── 2. Tabla ordenes ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ordenes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_orden        text UNIQUE NOT NULL,
  cooperativa_id      uuid NOT NULL REFERENCES public.cooperativas(id),
  comprador_id        uuid NOT NULL REFERENCES public.profiles(id),
  tipo                public.tipo_orden NOT NULL,
  referencia_id       uuid NOT NULL,
  monto_total_usd     numeric(12,2) NOT NULL CHECK (monto_total_usd >= 0),
  monto_pagado_usd    numeric(12,2) NOT NULL DEFAULT 0 CHECK (monto_pagado_usd >= 0),
  permite_abono       boolean NOT NULL DEFAULT false,
  anticipo_minimo_usd numeric(12,2) CHECK (anticipo_minimo_usd IS NULL OR anticipo_minimo_usd >= 0),
  estado              public.estado_orden NOT NULL DEFAULT 'PENDIENTE',
  notas               text,
  metadata            jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_ordenes_anticipo CHECK (anticipo_minimo_usd IS NULL OR anticipo_minimo_usd <= monto_total_usd)
);

COMMENT ON TABLE public.ordenes IS
  'Cabecera comercial extensible para pagos totales y abonos parciales de traslados, alquiler, paquetes y posadas.';

CREATE UNIQUE INDEX IF NOT EXISTS uq_ordenes_tipo_referencia
  ON public.ordenes (tipo, referencia_id);
CREATE INDEX IF NOT EXISTS idx_ordenes_coop_estado
  ON public.ordenes (cooperativa_id, estado, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ordenes_comprador
  ON public.ordenes (comprador_id, created_at DESC);

DROP TRIGGER IF EXISTS set_ordenes_updated_at ON public.ordenes;
CREATE TRIGGER set_ordenes_updated_at
  BEFORE UPDATE ON public.ordenes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.ordenes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Comprador o cooperativa ven ordenes" ON public.ordenes;
CREATE POLICY "Comprador o cooperativa ven ordenes" ON public.ordenes
  FOR SELECT TO authenticated
  USING (
    comprador_id = auth.uid()
    OR cooperativa_id = (select public.user_cooperativa_id())
    OR (select public.is_super_admin())
  );

-- Toda creación/actualización de órdenes pasa por RPC SECURITY DEFINER.
REVOKE ALL ON public.ordenes FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.ordenes FROM authenticated;
GRANT SELECT ON public.ordenes TO authenticated;
GRANT ALL ON public.ordenes TO service_role;

-- Helper para códigos legibles únicos (ej. TR-A1B2C3D4, ALQ-..., PQ-..., POS-..., ORD-...).
CREATE OR REPLACE FUNCTION public._generar_codigo_prefijo(p_prefijo text)
RETURNS text
LANGUAGE sql VOLATILE AS $$
  SELECT upper(p_prefijo) || '-' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));
$$;
REVOKE ALL ON FUNCTION public._generar_codigo_prefijo(text) FROM PUBLIC, anon, authenticated;

-- ─── 3. Extensión compatible de `pagos` ──────────────────────────────────────
ALTER TABLE public.pagos
  ADD COLUMN IF NOT EXISTS orden_id     uuid REFERENCES public.ordenes(id),
  ADD COLUMN IF NOT EXISTS tipo_recurso text,
  ADD COLUMN IF NOT EXISTS recurso_id   uuid,
  ADD COLUMN IF NOT EXISTS es_abono     boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_pagos_orden_id
  ON public.pagos (orden_id) WHERE orden_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pagos_recurso
  ON public.pagos (tipo_recurso, recurso_id) WHERE recurso_id IS NOT NULL;

ALTER TABLE public.pagos DROP CONSTRAINT IF EXISTS check_pago_referencia;
ALTER TABLE public.pagos ADD CONSTRAINT check_pago_referencia
  CHECK (encomienda_id IS NOT NULL OR boleto_id IS NOT NULL OR orden_id IS NOT NULL);

-- ─── 4. Comisiones configurables y detalle por módulo ────────────────────────
CREATE TABLE IF NOT EXISTS public.cooperativa_comisiones_modulo (
  cooperativa_id      uuid NOT NULL REFERENCES public.cooperativas(id) ON DELETE CASCADE,
  modulo              public.modulo_servicio NOT NULL,
  comision_porcentaje numeric(5,2) NOT NULL CHECK (comision_porcentaje >= 0 AND comision_porcentaje <= 100),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cooperativa_id, modulo)
);

COMMENT ON TABLE public.cooperativa_comisiones_modulo IS
  'Porcentaje de comisión diferenciado por línea de negocio (ej. pasajes vs paquetes turísticos vs alquiler).';

DROP TRIGGER IF EXISTS set_coop_comisiones_modulo_updated_at ON public.cooperativa_comisiones_modulo;
CREATE TRIGGER set_coop_comisiones_modulo_updated_at
  BEFORE UPDATE ON public.cooperativa_comisiones_modulo
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.cooperativa_comisiones_modulo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cooperativa o super admin ven comisiones modulo" ON public.cooperativa_comisiones_modulo;
DROP POLICY IF EXISTS "Super admin gestiona comisiones modulo" ON public.cooperativa_comisiones_modulo;

CREATE POLICY "Cooperativa o super admin ven comisiones modulo" ON public.cooperativa_comisiones_modulo
  FOR SELECT TO authenticated
  USING (cooperativa_id = (select public.user_cooperativa_id()) OR (select public.is_super_admin()));

CREATE POLICY "Super admin gestiona comisiones modulo" ON public.cooperativa_comisiones_modulo
  FOR ALL TO authenticated
  USING ((select public.is_super_admin()))
  WITH CHECK ((select public.is_super_admin()));

REVOKE ALL ON public.cooperativa_comisiones_modulo FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.cooperativa_comisiones_modulo FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cooperativa_comisiones_modulo TO authenticated;
GRANT ALL ON public.cooperativa_comisiones_modulo TO service_role;

CREATE TABLE IF NOT EXISTS public.comisiones_ciclo_detalle (
  ciclo_id            uuid NOT NULL REFERENCES public.comisiones_ciclo(id) ON DELETE CASCADE,
  modulo              public.modulo_servicio NOT NULL,
  total_usd           numeric(12,2) NOT NULL DEFAULT 0 CHECK (total_usd >= 0),
  comision_porcentaje numeric(5,2) NOT NULL DEFAULT 0 CHECK (comision_porcentaje >= 0 AND comision_porcentaje <= 100),
  monto_comision_usd  numeric(12,2) NOT NULL DEFAULT 0 CHECK (monto_comision_usd >= 0),
  PRIMARY KEY (ciclo_id, modulo)
);

COMMENT ON TABLE public.comisiones_ciclo_detalle IS
  'Desglose extensible de comisiones por módulo dentro de cada ciclo de liquidación.';

ALTER TABLE public.comisiones_ciclo_detalle ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura comisiones detalle" ON public.comisiones_ciclo_detalle;
CREATE POLICY "Lectura comisiones detalle" ON public.comisiones_ciclo_detalle
  FOR SELECT TO authenticated
  USING (
    (select public.is_super_admin())
    OR EXISTS (
      SELECT 1 FROM public.comisiones_ciclo c
       WHERE c.id = comisiones_ciclo_detalle.ciclo_id
         AND c.cooperativa_id = (select public.user_cooperativa_id())
    )
  );

REVOKE ALL ON public.comisiones_ciclo_detalle FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.comisiones_ciclo_detalle FROM authenticated;
GRANT SELECT ON public.comisiones_ciclo_detalle TO authenticated;
GRANT ALL ON public.comisiones_ciclo_detalle TO service_role;

-- ─── 5. RPCs de pagos sobre `ordenes` ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_registrar_pago_orden(
  p_orden_id uuid,
  p_metodo_pago_id uuid,
  p_moneda text,
  p_monto_usd numeric,
  p_monto_declarado numeric,
  p_numero_referencia text DEFAULT NULL,
  p_banco_emisor text DEFAULT NULL,
  p_fecha_transaccion date DEFAULT NULL,
  p_es_abono boolean DEFAULT false,
  p_idempotency_key text DEFAULT NULL,
  p_comprobante_path text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ord public.ordenes;
  v_tasa record;
  v_saldo numeric;
  v_monto_usd numeric;
  v_pago public.pagos;
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Inicia sesión para reportar tu pago.');
  END IF;
  IF p_moneda IS NULL OR p_moneda NOT IN ('VES', 'USD') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Moneda inválida. Usa VES o USD.', '{"campo":"moneda"}');
  END IF;

  -- Idempotencia
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_pago FROM public.pagos
     WHERE pagador_id = v_uid AND idempotency_key = p_idempotency_key LIMIT 1;
    IF FOUND THEN
      RETURN to_jsonb(v_pago);
    END IF;
  END IF;

  SELECT * INTO v_ord FROM public.ordenes WHERE id = p_orden_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esa orden.');
  END IF;
  IF v_ord.comprador_id <> v_uid AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE p.id = v_uid AND p.cooperativa_id = v_ord.cooperativa_id
       AND p.role IN ('admin_cooperativa', 'taquillero')
  ) THEN
    PERFORM public._fallar('EB_SIN_PERMISO', 'No tienes permiso para pagar esta orden.');
  END IF;
  IF v_ord.estado IN ('PAGADA', 'CANCELADA', 'REEMBOLSADA') THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Esta orden ya no admite pagos.');
  END IF;

  v_saldo := greatest(v_ord.monto_total_usd - v_ord.monto_pagado_usd, 0);
  v_monto_usd := round(coalesce(p_monto_usd, v_saldo), 2);
  IF v_monto_usd <= 0 OR v_monto_usd > v_saldo THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS',
      format('El monto en USD debe estar entre 0,01 y %s.', v_saldo), '{"campo":"monto"}');
  END IF;
  IF v_monto_usd < v_saldo THEN
    IF NOT v_ord.permite_abono THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Esta orden no admite pagos parciales.');
    END IF;
    IF v_ord.monto_pagado_usd = 0 AND v_ord.anticipo_minimo_usd IS NOT NULL
       AND v_monto_usd < v_ord.anticipo_minimo_usd THEN
      PERFORM public._fallar('EB_DATOS_INVALIDOS',
        format('El anticipo mínimo es de USD %s.', v_ord.anticipo_minimo_usd), '{"campo":"monto"}');
    END IF;
  END IF;

  SELECT * INTO v_tasa FROM public._tasa_para_cobro();

  INSERT INTO public.pagos (
    orden_id, tipo_recurso, recurso_id, es_abono,
    pagador_id, cooperativa_id, metodo_pago_id,
    monto, monto_bs, tasa_bcv, tasa_bcv_fecha, moneda, monto_declarado,
    tipo_pago, numero_referencia, fecha_transaccion, banco_emisor,
    idempotency_key, comprobante_path
  ) VALUES (
    v_ord.id, v_ord.tipo::text, v_ord.referencia_id, (v_monto_usd < v_saldo) OR coalesce(p_es_abono, false),
    v_uid, v_ord.cooperativa_id, p_metodo_pago_id,
    v_monto_usd, round(v_monto_usd * v_tasa.o_tasa, 2), v_tasa.o_tasa, v_tasa.o_fecha, p_moneda, p_monto_declarado,
    'DIGITAL', nullif(btrim(coalesce(p_numero_referencia, '')), ''),
    coalesce(p_fecha_transaccion, (now() AT TIME ZONE 'America/Caracas')::date),
    nullif(btrim(coalesce(p_banco_emisor, '')), ''),
    p_idempotency_key, p_comprobante_path
  ) RETURNING * INTO v_pago;

  RETURN to_jsonb(v_pago);
END $$;

CREATE OR REPLACE FUNCTION public.fn_aprobar_pago_orden(p_pago_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_pago public.pagos;
  v_ord public.ordenes;
  v_nuevo_pagado numeric;
  v_nuevo_estado public.estado_orden;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT * INTO v_pago FROM public.pagos
   WHERE id = p_pago_id AND cooperativa_id = v_ctx.o_cooperativa_id AND orden_id IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese pago de orden en tu cooperativa.');
  END IF;
  IF v_pago.verificado THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Ese pago ya fue aprobado.');
  END IF;
  IF v_pago.rechazado_at IS NOT NULL THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Ese pago ya fue rechazado.');
  END IF;

  SELECT * INTO v_ord FROM public.ordenes WHERE id = v_pago.orden_id FOR UPDATE;
  UPDATE public.pagos
     SET verificado = true, verificado_por = v_ctx.o_uid, verificado_at = now()
   WHERE id = v_pago.id;

  v_nuevo_pagado := least(v_ord.monto_total_usd, round(v_ord.monto_pagado_usd + v_pago.monto, 2));
  v_nuevo_estado := CASE WHEN v_nuevo_pagado >= v_ord.monto_total_usd THEN 'PAGADA'::public.estado_orden
                         ELSE 'ABONO_PARCIAL'::public.estado_orden END;

  UPDATE public.ordenes
     SET monto_pagado_usd = v_nuevo_pagado, estado = v_nuevo_estado
   WHERE id = v_ord.id
   RETURNING * INTO v_ord;

  RETURN jsonb_build_object('pago_id', v_pago.id, 'orden', to_jsonb(v_ord));
END $$;

CREATE OR REPLACE FUNCTION public.fn_rechazar_pago_orden(p_pago_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_ctx record;
  v_pago public.pagos;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF char_length(btrim(coalesce(p_motivo, ''))) < 4 THEN
    PERFORM public._fallar('EB_MOTIVO_REQUERIDO', 'Escribe el motivo del rechazo.', '{"campo":"motivo"}');
  END IF;
  SELECT * INTO v_pago FROM public.pagos
   WHERE id = p_pago_id AND cooperativa_id = v_ctx.o_cooperativa_id AND orden_id IS NOT NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos ese pago de orden en tu cooperativa.');
  END IF;
  IF v_pago.verificado OR v_pago.rechazado_at IS NOT NULL THEN
    PERFORM public._fallar('EB_OPERACION_NO_PERMITIDA', 'Ese pago ya fue resuelto.');
  END IF;
  UPDATE public.pagos
     SET rechazado_at = now(), rechazado_por = v_ctx.o_uid, motivo_rechazo = left(btrim(p_motivo), 240)
   WHERE id = v_pago.id
   RETURNING * INTO v_pago;
  RETURN to_jsonb(v_pago);
END $$;

CREATE OR REPLACE FUNCTION public.fn_pagos_ordenes_por_verificar(p_tipo text DEFAULT NULL)
RETURNS TABLE (
  pago_id uuid,
  creado_at timestamptz,
  orden_id uuid,
  codigo_orden text,
  tipo_recurso text,
  recurso_id uuid,
  es_abono boolean,
  orden_estado text,
  orden_total_usd numeric,
  orden_pagado_usd numeric,
  cliente_nombre text,
  cliente_cedula text,
  cliente_telefono text,
  moneda text,
  monto_usd numeric,
  monto_bs numeric,
  monto_declarado numeric,
  tasa_bcv numeric,
  banco_emisor text,
  numero_referencia text,
  fecha_transaccion date,
  comprobante_path text
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  RETURN QUERY
  SELECT p.id, p.created_at, o.id, o.codigo_orden, o.tipo::text, o.referencia_id,
         p.es_abono, o.estado::text, o.monto_total_usd, o.monto_pagado_usd,
         pr.nombre_completo, pr.cedula_rif, pr.telefono,
         p.moneda, p.monto::numeric, p.monto_bs, p.monto_declarado, p.tasa_bcv,
         p.banco_emisor, p.numero_referencia, p.fecha_transaccion, p.comprobante_path
    FROM public.pagos p
    JOIN public.ordenes o ON o.id = p.orden_id
    LEFT JOIN public.profiles pr ON pr.id = p.pagador_id
   WHERE p.cooperativa_id = v_ctx.o_cooperativa_id
     AND p.orden_id IS NOT NULL
     AND NOT p.verificado AND p.rechazado_at IS NULL
     AND (p_tipo IS NULL OR o.tipo::text = p_tipo)
   ORDER BY p.created_at ASC;
END $$;

REVOKE ALL ON FUNCTION public.fn_registrar_pago_orden(uuid, uuid, text, numeric, numeric, text, text, date, boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_pago_orden(uuid, uuid, text, numeric, numeric, text, text, date, boolean, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_aprobar_pago_orden(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_aprobar_pago_orden(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_rechazar_pago_orden(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_rechazar_pago_orden(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.fn_pagos_ordenes_por_verificar(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_pagos_ordenes_por_verificar(text) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
