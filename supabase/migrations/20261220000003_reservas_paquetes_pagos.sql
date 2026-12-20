-- Reservas de Paquetes Turísticos e Integración con Pagos, Reembolsos, Conciliación y Bandeja.
--
--   1. Enum public.estado_reserva_paquete ('RESERVADA', 'PAGADA', 'COMPLETADA', 'CANCELADA', 'EXPIRADA').
--   2. Tabla public.reservas_paquetes con constraints, trigger updated_at, índices y RLS (solo SELECT;
--      toda escritura ocurre vía RPCs SECURITY DEFINER).
--   3. Extensión de public.pagos (columna reserva_paquete_id, check_pago_referencia con num_nonnulls = 1
--      e índices parciales de unicidad pendiente/aprobado).
--   4. Extensión de public.comisiones_ciclo (total_paquetes) y public.opiniones_compra (tipo 'paquete'
--      y actualización de registrar_opinion_compra).
--   5. Helper interno _generar_codigo_reserva_paquete().
--   6. Actualización de RPCs del núcleo de pagos y bandeja:
--      - fn_aprobar_pago (soporte reserva_paquete_id)
--      - fn_rechazar_pago (soporte reserva_paquete_id con orden consistente de locks)
--      - fn_pagos_por_verificar (DROP+CREATE con 4 columnas nuevas al final)
--      - fn_pagos_conciliacion (DROP+CREATE con 4 columnas nuevas al final y p_tipo = 'paquete')
--      - fn_bandeja_cooperativa (suma reembolsos de paquetes y agrega proxima_salida_paquete)
--   7. RPCs de reembolsos de paquetes: fn_reembolsos_paquetes y fn_registrar_reembolso_paquete.
--   8. RPCs de venta y operación del panel: fn_vender_paquete_panel, fn_cancelar_reserva_paquete_panel,
--      fn_marcar_reserva_paquete_completada y actualización de fn_cancelar_salida_paquete.
--   9. Comprobaciones de privilegios e integridad al cierre de la transacción.
--
-- Re-ejecutable e idempotente.
BEGIN;

-- ─── 1. Enum estado_reserva_paquete ──────────────────────────────────────────
DO $$
BEGIN
  CREATE TYPE public.estado_reserva_paquete AS ENUM (
    'RESERVADA',
    'PAGADA',
    'COMPLETADA',
    'CANCELADA',
    'EXPIRADA'
  );
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

COMMENT ON TYPE public.estado_reserva_paquete IS
  'Ciclo de vida de una reserva de paquete turístico: reservada (pendiente), pagada, completada, cancelada o expirada.';

-- ─── 2. Tabla public.reservas_paquetes ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.reservas_paquetes (
  id                      uuid                          PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_reserva          text                          NOT NULL UNIQUE
                                                        DEFAULT ('PAQ-' || upper(substr(md5(gen_random_uuid()::text), 1, 8))),
  cooperativa_id          uuid                          NOT NULL REFERENCES public.cooperativas(id),
  paquete_id              uuid                          NOT NULL REFERENCES public.paquetes(id),
  salida_id               uuid                          NOT NULL REFERENCES public.paquete_salidas(id),
  comprador_id            uuid                          REFERENCES public.profiles(id) ON DELETE SET NULL,
  pago_id                 uuid                          REFERENCES public.pagos(id),
  cantidad_personas       integer                       NOT NULL CHECK (cantidad_personas BETWEEN 1 AND 20),
  precio_unitario_usd     numeric(10,2)                 NOT NULL CHECK (precio_unitario_usd > 0),
  total_usd               numeric(10,2)                 NOT NULL CHECK (total_usd > 0),
  titular_nombre          text                          NOT NULL CHECK (char_length(btrim(titular_nombre)) >= 3),
  titular_cedula          text                          NOT NULL,
  titular_telefono        text,
  acompanantes            jsonb                         NOT NULL DEFAULT '[]'::jsonb
                                                        CHECK (jsonb_typeof(acompanantes) = 'array'),
  notas                   text                          CHECK (notas IS NULL OR char_length(notas) <= 500),
  estado                  public.estado_reserva_paquete NOT NULL DEFAULT 'RESERVADA',
  canal                   text                          NOT NULL DEFAULT 'PANEL'
                                                        CHECK (canal IN ('PANEL', 'WEB', 'APP')),
  qr_voucher_data         text,
  reserva_expira_at       timestamptz,
  cancelada_at            timestamptz,
  motivo_cancelacion      text                          CHECK (motivo_cancelacion IS NULL OR char_length(motivo_cancelacion) <= 300),
  monto_reembolso         numeric(10,2)                 CHECK (monto_reembolso IS NULL OR monto_reembolso >= 0),
  reembolso_procesado     boolean                       NOT NULL DEFAULT false,
  reembolso_procesado_at  timestamptz,
  reembolso_metodo        text,
  reembolso_referencia    text,
  reembolso_nota          text,
  reembolso_procesado_por uuid                          REFERENCES public.profiles(id) ON DELETE SET NULL,
  creado_por              uuid                          REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at              timestamptz                   NOT NULL DEFAULT now(),
  updated_at              timestamptz                   NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.reservas_paquetes IS
  'Reservas y ventas de paquetes turísticos asociadas a una salida programada. Se escriben exclusivamente vía RPCs SECURITY DEFINER.';
COMMENT ON COLUMN public.reservas_paquetes.codigo_reserva IS
  'Código legible único de la reserva con formato PAQ-XXXXXXXX.';
COMMENT ON COLUMN public.reservas_paquetes.comprador_id IS
  'Usuario comprador cuando la reserva proviene de web/app; NULL en ventas directas por panel.';

ALTER TABLE public.reservas_paquetes
  ADD COLUMN IF NOT EXISTS cancelada_at timestamptz;

DROP TRIGGER IF EXISTS set_reservas_paquetes_updated_at ON public.reservas_paquetes;
CREATE TRIGGER set_reservas_paquetes_updated_at
  BEFORE UPDATE ON public.reservas_paquetes
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_cooperativa_id
  ON public.reservas_paquetes (cooperativa_id);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_paquete_id
  ON public.reservas_paquetes (paquete_id);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_salida_id
  ON public.reservas_paquetes (salida_id);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_comprador_id
  ON public.reservas_paquetes (comprador_id);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_pago_id
  ON public.reservas_paquetes (pago_id);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_estado
  ON public.reservas_paquetes (estado);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_created_at
  ON public.reservas_paquetes (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_expira
  ON public.reservas_paquetes (reserva_expira_at)
  WHERE estado = 'RESERVADA' AND reserva_expira_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reservas_paquetes_reembolsos_pendientes
  ON public.reservas_paquetes (cooperativa_id, updated_at)
  WHERE estado = 'CANCELADA' AND monto_reembolso > 0 AND NOT reembolso_procesado;

-- RLS y privilegios sobre public.reservas_paquetes
ALTER TABLE public.reservas_paquetes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.reservas_paquetes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.reservas_paquetes TO authenticated;
GRANT ALL ON public.reservas_paquetes TO service_role;

DROP POLICY IF EXISTS "Reservas paquetes: lectura comprador" ON public.reservas_paquetes;
CREATE POLICY "Reservas paquetes: lectura comprador"
  ON public.reservas_paquetes FOR SELECT TO authenticated
  USING (comprador_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Reservas paquetes: lectura staff" ON public.reservas_paquetes;
CREATE POLICY "Reservas paquetes: lectura staff"
  ON public.reservas_paquetes FOR SELECT TO authenticated
  USING (
    (SELECT public.user_role()) IN ('admin_cooperativa', 'taquillero')
    AND cooperativa_id = (SELECT public.user_cooperativa_id())
  );

DROP POLICY IF EXISTS "Reservas paquetes: lectura super admin" ON public.reservas_paquetes;
CREATE POLICY "Reservas paquetes: lectura super admin"
  ON public.reservas_paquetes FOR SELECT TO authenticated
  USING (coalesce((SELECT public.is_super_admin()), false));

-- Policies RLS para que el comprador siempre pueda ver el paquete y salida de sus reservas
-- (incluso si el paquete luego se pausa/archiva o la salida se cancela/completa).
DROP POLICY IF EXISTS "Comprador ve paquetes de sus reservas" ON public.paquetes;
CREATE POLICY "Comprador ve paquetes de sus reservas"
  ON public.paquetes FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.reservas_paquetes rp
       WHERE rp.paquete_id = paquetes.id
         AND rp.comprador_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Comprador ve salidas de sus reservas" ON public.paquete_salidas;
CREATE POLICY "Comprador ve salidas de sus reservas"
  ON public.paquete_salidas FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.reservas_paquetes rp
       WHERE rp.salida_id = paquete_salidas.id
         AND rp.comprador_id = (SELECT auth.uid())
    )
  );

-- ─── 3. Extender public.pagos ────────────────────────────────────────────────
ALTER TABLE public.pagos
  ADD COLUMN IF NOT EXISTS reserva_paquete_id uuid REFERENCES public.reservas_paquetes(id);

COMMENT ON COLUMN public.pagos.reserva_paquete_id IS
  'Reserva de paquete turístico cubierta por este pago (excluyente con encomienda_id y boleto_id).';

ALTER TABLE public.pagos DROP CONSTRAINT IF EXISTS check_pago_referencia;
ALTER TABLE public.pagos ADD CONSTRAINT check_pago_referencia
  CHECK (num_nonnulls(encomienda_id, boleto_id, reserva_paquete_id) = 1);

CREATE INDEX IF NOT EXISTS idx_pagos_reserva_paquete_id
  ON public.pagos (reserva_paquete_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_reserva_paquete_pendiente
  ON public.pagos (reserva_paquete_id)
  WHERE reserva_paquete_id IS NOT NULL AND NOT verificado AND rechazado_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pagos_reserva_paquete_aprobado
  ON public.pagos (reserva_paquete_id)
  WHERE reserva_paquete_id IS NOT NULL AND verificado;

-- ─── 4. Extender comisiones_ciclo y opiniones_compra ─────────────────────────
ALTER TABLE public.comisiones_ciclo
  ADD COLUMN IF NOT EXISTS total_paquetes numeric(10,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.comisiones_ciclo.total_paquetes IS
  'Total en USD de paquetes turísticos vendidos por el aliado durante el ciclo de comisión.';

ALTER TABLE public.opiniones_compra DROP CONSTRAINT IF EXISTS opiniones_compra_tipo_check;
ALTER TABLE public.opiniones_compra ADD CONSTRAINT opiniones_compra_tipo_check
  CHECK (tipo IN ('boleto', 'encomienda', 'paquete'));

COMMENT ON TABLE public.opiniones_compra IS
  'Opinión (respuesta predefinida o comentario) que deja el usuario al terminar una compra web. referencia_id = boletos.compra_id (boleto), encomiendas.id (encomienda) o reservas_paquetes.id (paquete). Escribe registrar_opinion_compra; lee el super admin.';

CREATE OR REPLACE FUNCTION public.registrar_opinion_compra(
  p_tipo          text,
  p_referencia_id uuid,
  p_respuesta     text,
  p_comentario    text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid        uuid := auth.uid();
  v_coop       uuid;
  v_suya       boolean;
  v_comentario text := nullif(btrim(p_comentario), '');
BEGIN
  IF v_uid IS NULL THEN
    PERFORM public._fallar('EB_NO_AUTENTICADO', 'Tu sesión expiró. Inicia sesión de nuevo.');
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('boleto', 'encomienda', 'paquete') OR p_referencia_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'No pudimos guardar tu opinión. Actualiza la página e intenta de nuevo.',
                           jsonb_build_object('campo', 'tipo'));
  END IF;
  IF p_respuesta IS NULL OR p_respuesta NOT IN ('rapido', 'claro', 'recomendaria', 'comentario') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige una de las respuestas.', jsonb_build_object('campo', 'respuesta'));
  END IF;
  -- El texto solo cuenta con la respuesta 'comentario', y ahí es obligatorio.
  IF p_respuesta <> 'comentario' THEN
    v_comentario := NULL;
  ELSIF v_comentario IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Escribe tu comentario.', jsonb_build_object('campo', 'comentario'));
  ELSIF char_length(v_comentario) > 500 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Tu comentario es muy largo (máximo 500 caracteres).',
                           jsonb_build_object('campo', 'comentario'));
  END IF;

  IF p_tipo = 'boleto' THEN
    -- Los boletos de la compra deben ser del usuario; la cooperativa, la de un boleto vigente si lo hay.
    SELECT b.cooperativa_id INTO v_coop
      FROM public.boletos b
     WHERE b.compra_id = p_referencia_id AND b.comprador_id = v_uid
     ORDER BY (b.estado::text IN ('RESERVADO', 'PAGADO', 'USADO')) DESC, b.created_at DESC
     LIMIT 1;
    v_suya := FOUND;
  ELSIF p_tipo = 'encomienda' THEN
    -- La encomienda debe haberla registrado él como remitente.
    SELECT e.cooperativa_id INTO v_coop
      FROM public.encomiendas e
     WHERE e.id = p_referencia_id AND e.sender_id = v_uid;
    v_suya := FOUND;
  ELSE
    -- La reserva de paquete debe pertenecer al comprador autenticado.
    SELECT rp.cooperativa_id INTO v_coop
      FROM public.reservas_paquetes rp
     WHERE rp.id = p_referencia_id AND rp.comprador_id = v_uid;
    v_suya := FOUND;
  END IF;

  IF NOT v_suya THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta compra en tu cuenta.');
  END IF;

  INSERT INTO public.opiniones_compra (usuario_id, tipo, referencia_id, cooperativa_id, respuesta, comentario, canal)
  VALUES (v_uid, p_tipo, p_referencia_id, v_coop, p_respuesta, v_comentario, 'web')
  ON CONFLICT (usuario_id, tipo, referencia_id)
  DO UPDATE SET respuesta      = EXCLUDED.respuesta,
                comentario     = EXCLUDED.comentario,
                cooperativa_id = EXCLUDED.cooperativa_id;
END $$;

COMMENT ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) IS
  'Guarda la opinión del usuario sobre una compra web propia (boleto: compra_id; encomienda: id como remitente; paquete: reservas_paquetes.id como comprador). Con respuesta comentario exige p_comentario (1–500).';

REVOKE ALL ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_opinion_compra(text, uuid, text, text) TO authenticated;

-- ─── 5. Helper interno de código de reserva ──────────────────────────────────
CREATE OR REPLACE FUNCTION public._generar_codigo_reserva_paquete()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_codigo text;
BEGIN
  LOOP
    v_codigo := 'PAQ-' || upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text), 1, 8));
    EXIT WHEN NOT EXISTS (
      SELECT 1
        FROM public.reservas_paquetes rp
       WHERE rp.codigo_reserva = v_codigo
    );
  END LOOP;
  RETURN v_codigo;
END $$;

COMMENT ON FUNCTION public._generar_codigo_reserva_paquete() IS
  'Helper interno SECURITY DEFINER: genera un código único con formato PAQ-XXXXXXXX para public.reservas_paquetes.';

REVOKE ALL ON FUNCTION public._generar_codigo_reserva_paquete() FROM PUBLIC, anon, authenticated;

-- ─── 6. Actualización de RPCs del núcleo de pagos y bandeja ──────────────────

-- 6.1 fn_aprobar_pago (base: 20260719000004 + rama reserva_paquete_id)
CREATE OR REPLACE FUNCTION public.fn_aprobar_pago(p_pago_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx      record;
  v_p        public.pagos%ROWTYPE;
  v_rp       public.reservas_paquetes%ROWTYPE;
  v_n        integer := 0;
  v_tracking text;
  v_boleto   uuid;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT * INTO v_p FROM public.pagos WHERE id = p_pago_id FOR UPDATE;
  IF NOT FOUND OR v_p.cooperativa_id <> v_ctx.o_cooperativa_id THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este pago en tu cooperativa.');
  END IF;
  IF v_p.verificado THEN
    RETURN jsonb_build_object('ok', true, 'ya_procesado', true);
  END IF;
  IF v_p.rechazado_at IS NOT NULL THEN
    PERFORM public._fallar('EB_PAGO_YA_RESUELTO', 'Este pago ya fue rechazado. Actualiza la lista.');
  END IF;

  UPDATE public.pagos
     SET verificado     = true,
         verificado_por = v_ctx.o_uid,
         verificado_at  = now()
   WHERE id = p_pago_id;

  IF v_p.encomienda_id IS NOT NULL THEN
    UPDATE public.encomiendas SET estado = 'PAGADA' WHERE id = v_p.encomienda_id AND estado = 'POR_PAGAR';
    SELECT tracking_id INTO v_tracking FROM public.encomiendas WHERE id = v_p.encomienda_id;
    PERFORM public._notificar_usuario(
      v_p.pagador_id, 'PAGO_APROBADO', 'Pago confirmado',
      format('La cooperativa confirmó el pago de tu envío %s.', v_tracking),
      'encomienda', v_p.encomienda_id
    );
    RETURN jsonb_build_object('ok', true, 'encomienda_id', v_p.encomienda_id);
  END IF;

  IF v_p.reserva_paquete_id IS NOT NULL THEN
    SELECT * INTO v_rp
      FROM public.reservas_paquetes
     WHERE id = v_p.reserva_paquete_id
     FOR UPDATE;

    IF NOT FOUND OR v_rp.estado <> 'RESERVADA' THEN
      PERFORM public._fallar(
        'EB_RESERVA_NO_ACTIVABLE',
        'La reserva de este pago ya venció o se canceló. Rechaza el pago con el motivo y devuelve el dinero.'
      );
    END IF;

    UPDATE public.reservas_paquetes
       SET estado            = 'PAGADA',
           pago_id           = p_pago_id,
           reserva_expira_at = NULL,
           qr_voucher_data   = coalesce(qr_voucher_data, codigo_reserva),
           updated_at        = now()
     WHERE id = v_p.reserva_paquete_id;

    PERFORM public._notificar_usuario(
      v_p.pagador_id, 'PAGO_APROBADO', 'Pago confirmado',
      format('La agencia confirmó tu pago para la reserva %s.', v_rp.codigo_reserva),
      'paquete', v_p.reserva_paquete_id
    );
    RETURN jsonb_build_object('ok', true, 'reserva_paquete_id', v_p.reserva_paquete_id);
  END IF;

  UPDATE public.boletos
     SET estado = 'PAGADO', reserva_expira_at = NULL,
         qr_embarque_data = coalesce(qr_embarque_data, 'PASS-' || codigo_boleto)
   WHERE (pago_id = p_pago_id OR (id = v_p.boleto_id AND pago_id IS NULL)) AND estado = 'RESERVADO';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN
    PERFORM public._fallar('EB_BOLETOS_NO_ACTIVABLES',
      'Los boletos de este pago ya vencieron o se cancelaron. Recházalo con el motivo y devuelve el dinero.');
  END IF;
  SELECT id INTO v_boleto FROM public.boletos WHERE pago_id = p_pago_id ORDER BY length(asiento), asiento LIMIT 1;
  PERFORM public._notificar_usuario(
    v_p.pagador_id, 'PAGO_APROBADO', 'Pago confirmado',
    'La cooperativa confirmó tu pago. Tu pase de abordaje ya está disponible.',
    'boleto', coalesce(v_boleto, v_p.boleto_id)
  );
  RETURN jsonb_build_object('ok', true, 'boletos_activados', v_n);
END $$;

REVOKE ALL ON FUNCTION public.fn_aprobar_pago(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_aprobar_pago(uuid) TO authenticated;

-- 6.2 fn_rechazar_pago (base: 20261103000011 + rama reserva_paquete_id con orden consistente de locks)
CREATE OR REPLACE FUNCTION public.fn_rechazar_pago(p_pago_id uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx              record;
  v_p                public.pagos%ROWTYPE;
  v_motivo           text := left(btrim(coalesce(p_motivo, '')), 300);
  v_hoy              date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_tracking         text;
  v_n                integer := 0;
  v_boleto           uuid;
  v_salida_id        uuid;
  v_salida           public.paquete_salidas%ROWTYPE;
  v_rp               public.reservas_paquetes%ROWTYPE;
  v_cupos_liberados  integer := 0;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT * INTO v_p FROM public.pagos WHERE id = p_pago_id FOR UPDATE;
  IF NOT FOUND OR v_p.cooperativa_id <> v_ctx.o_cooperativa_id THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos este pago en tu cooperativa.');
  END IF;
  IF v_p.rechazado_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'ya_procesado', true);
  END IF;
  IF v_p.verificado THEN
    PERFORM public._fallar('EB_PAGO_YA_RESUELTO', 'Este pago ya fue aprobado; no se puede rechazar.');
  END IF;
  IF length(v_motivo) < 5 THEN
    PERFORM public._fallar('EB_MOTIVO_REQUERIDO', 'Escribe el motivo del rechazo (se le enviará al cliente).', '{"campo":"motivo"}');
  END IF;

  UPDATE public.pagos
     SET rechazado_at   = now(),
         rechazado_por  = v_ctx.o_uid,
         motivo_rechazo = v_motivo
   WHERE id = p_pago_id;

  IF v_p.encomienda_id IS NOT NULL THEN
    SELECT tracking_id INTO v_tracking FROM public.encomiendas WHERE id = v_p.encomienda_id;
    PERFORM public._notificar_usuario(
      v_p.pagador_id, 'PAGO_RECHAZADO', 'Revisa tu pago',
      format('La cooperativa no pudo confirmar el pago de tu envío %s (ref. %s): %s. Regístralo de nuevo o paga en la taquilla.',
             v_tracking, coalesce(v_p.numero_referencia, 's/n'), v_motivo),
      'encomienda', v_p.encomienda_id
    );
  ELSIF v_p.reserva_paquete_id IS NOT NULL THEN
    -- Orden consistente de candados: primero paquete_salidas FOR UPDATE, luego reservas_paquetes FOR UPDATE.
    SELECT rp.salida_id INTO v_salida_id
      FROM public.reservas_paquetes rp
     WHERE rp.id = v_p.reserva_paquete_id;

    IF v_salida_id IS NOT NULL THEN
      SELECT * INTO v_salida
        FROM public.paquete_salidas
       WHERE id = v_salida_id
       FOR UPDATE;
    END IF;

    SELECT * INTO v_rp
      FROM public.reservas_paquetes
     WHERE id = v_p.reserva_paquete_id
     FOR UPDATE;

    IF FOUND AND v_rp.estado = 'RESERVADA' THEN
      UPDATE public.reservas_paquetes
         SET estado             = 'CANCELADA',
             reserva_expira_at  = NULL,
             cancelada_at       = now(),
             motivo_cancelacion = left('Pago rechazado: ' || v_motivo, 300),
             updated_at         = now()
       WHERE id = v_rp.id;

      IF v_salida.id IS NOT NULL THEN
        UPDATE public.paquete_salidas
           SET cupos_disponibles = least(cupos_totales, cupos_disponibles + v_rp.cantidad_personas),
               estado = CASE
                 WHEN estado = 'LLENA' AND fecha_inicio >= v_hoy THEN 'DISPONIBLE'::public.estado_salida_paquete
                 ELSE estado
               END,
               updated_at = now()
         WHERE id = v_salida.id;
      END IF;
      v_cupos_liberados := v_rp.cantidad_personas;
    END IF;

    PERFORM public._notificar_usuario(
      v_p.pagador_id, 'PAGO_RECHAZADO', 'Tu pago fue rechazado',
      CASE WHEN v_cupos_liberados > 0 THEN
        format('La agencia no pudo confirmar tu pago para la reserva %s (ref. %s): %s. Los cupos se liberaron; si deseas viajar, realiza una nueva reserva. Si te cobraron, contacta a la agencia.',
               coalesce(v_rp.codigo_reserva, ''), coalesce(v_p.numero_referencia, 's/n'), v_motivo)
      ELSE
        format('La agencia no pudo confirmar tu pago para la reserva %s (ref. %s): %s. Tus cupos ya no estaban apartados; si te cobraron, contacta a la agencia para la devolución.',
               coalesce(v_rp.codigo_reserva, ''), coalesce(v_p.numero_referencia, 's/n'), v_motivo)
      END,
      'paquete', v_p.reserva_paquete_id
    );
    RETURN jsonb_build_object(
      'ok', true,
      'reserva_paquete_id', v_p.reserva_paquete_id,
      'cupos_liberados', v_cupos_liberados
    );
  ELSE
    -- Candado del viaje antes que el de los boletos (mismo orden que _asegurar_asientos): el trigger
    -- actualizar_asientos toca la fila del viaje al liberar cada asiento.
    PERFORM 1 FROM public.viajes v
     WHERE v.id IN (SELECT b.viaje_id FROM public.boletos b
                     WHERE b.pago_id = p_pago_id OR (b.id = v_p.boleto_id AND b.pago_id IS NULL))
     ORDER BY v.id FOR UPDATE;
    UPDATE public.boletos b
       SET estado = 'CANCELADO', reserva_expira_at = NULL,
           motivo_cancelacion = left('Pago rechazado: ' || v_motivo, 300)
     WHERE (b.pago_id = p_pago_id OR (b.id = v_p.boleto_id AND b.pago_id IS NULL)) AND b.estado = 'RESERVADO';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    SELECT id INTO v_boleto FROM public.boletos WHERE pago_id = p_pago_id ORDER BY length(asiento), asiento LIMIT 1;
    PERFORM public._notificar_usuario(
      v_p.pagador_id, 'PAGO_RECHAZADO', 'Tu pago fue rechazado',
      CASE WHEN v_n > 0 THEN
        format('La cooperativa no pudo confirmar tu pago (ref. %s): %s. Tus asientos se liberaron; para viajar, vuelve a elegirlos. Si te cobraron, contacta a la cooperativa.',
               coalesce(v_p.numero_referencia, 's/n'), v_motivo)
      ELSE
        format('La cooperativa no pudo confirmar tu pago (ref. %s): %s. Tus asientos ya no están apartados; si te cobraron, contacta a la cooperativa para la devolución.',
               coalesce(v_p.numero_referencia, 's/n'), v_motivo)
      END,
      'boleto', coalesce(v_boleto, v_p.boleto_id)
    );
  END IF;

  RETURN jsonb_build_object('ok', true, 'boletos_liberados', v_n);
END $$;

REVOKE ALL ON FUNCTION public.fn_rechazar_pago(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_rechazar_pago(uuid, text) TO authenticated;

-- 6.3 fn_pagos_por_verificar (base: 20261109000008 + 4 columnas de paquete al final)
DROP FUNCTION IF EXISTS public.fn_pagos_por_verificar(text, uuid);
CREATE FUNCTION public.fn_pagos_por_verificar(p_tipo text DEFAULT NULL, p_pago_id uuid DEFAULT NULL)
RETURNS TABLE (
  pago_id uuid, creado_at timestamptz, tipo_recurso text,
  compra_id uuid, boleto_ids uuid[], codigos_boletos text, asientos text,
  encomienda_id uuid, tracking_id text, encomienda_estado text, modalidad_pago text,
  viaje_salida timestamptz, ruta text, recurso_vencido boolean,
  cliente_nombre text, cliente_cedula text, cliente_telefono text, pagador_rol text,
  metodo_tipo text, cuenta_banco text, cuenta_titular text, cuenta_final text, cuenta_email_zelle text,
  banco_emisor text, numero_referencia text, fecha_transaccion date,
  moneda text, esperado numeric, declarado numeric, diferencia numeric,
  monto_usd numeric, monto_bs numeric, tasa_bcv numeric, tasa_bcv_fecha date,
  estado_verificacion text, motivo_rechazo text, referencia_repetida boolean,
  comprobante_path text,
  reserva_paquete_id uuid, codigo_reserva_paquete text, paquete_titulo text, paquete_personas integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  RETURN QUERY
  SELECT p.id, p.created_at,
         CASE
           WHEN p.encomienda_id IS NOT NULL THEN 'encomienda'
           WHEN p.reserva_paquete_id IS NOT NULL THEN 'paquete'
           ELSE 'boleto'
         END,
         bol.compra_id, bol.ids, bol.codigos, bol.asientos,
         p.encomienda_id, e.tracking_id, e.estado::text, e.modalidad_pago::text,
         coalesce(
           bol.salida,
           CASE WHEN ps.fecha_inicio IS NOT NULL
                THEN (ps.fecha_inicio + coalesce(ps.hora_salida, time '00:00')) AT TIME ZONE 'America/Caracas'
           END
         ),
         coalesce(bol.ruta, e.ciudad_origen || ' → ' || e.ciudad_destino, pq.titulo),
         coalesce(bol.vencidos, false)
           OR coalesce(e.estado IN ('CANCELADA', 'DEVUELTA'), false)
           OR coalesce(rp.estado IN ('CANCELADA', 'EXPIRADA'), false),
         coalesce(bol.pasajero, rp.titular_nombre, pr.nombre_completo),
         coalesce(bol.cedula, rp.titular_cedula, pr.cedula_rif),
         coalesce(rp.titular_telefono, pr.telefono),
         CASE WHEN e.id IS NULL THEN 'PASAJERO'
              WHEN p.pagador_id = e.sender_id THEN 'REMITENTE'
              WHEN p.pagador_id = e.receiver_user_id THEN 'DESTINATARIO'
              ELSE 'OTRO' END,
         coalesce(p.metodo_tipo, m.tipo)::text, m.banco, m.titular,
         right(regexp_replace(coalesce(m.numero_cuenta, ''), '[^0-9]', '', 'g'), 4), m.email_zelle,
         p.banco_emisor, p.numero_referencia, p.fecha_transaccion,
         p.moneda,
         CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto_declarado,
         p.monto_declarado - CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto::numeric, p.monto_bs, p.tasa_bcv, p.tasa_bcv_fecha,
         p.estado_verificacion, p.motivo_rechazo,
         EXISTS (SELECT 1 FROM public.pagos o
                  WHERE o.id <> p.id AND o.cooperativa_id = p.cooperativa_id AND p.numero_referencia IS NOT NULL
                    AND o.numero_referencia = p.numero_referencia AND o.rechazado_at IS NULL
                    AND (o.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA') = (p.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA')),
         p.comprobante_path,
         p.reserva_paquete_id, rp.codigo_reserva, pq.titulo, rp.cantidad_personas
    FROM public.pagos p
    LEFT JOIN public.profiles pr ON pr.id = p.pagador_id
    LEFT JOIN public.metodos_pago_cooperativa m ON m.id = p.metodo_pago_id
    LEFT JOIN public.encomiendas e ON e.id = p.encomienda_id
    LEFT JOIN public.reservas_paquetes rp ON rp.id = p.reserva_paquete_id
    LEFT JOIN public.paquetes pq ON pq.id = rp.paquete_id
    LEFT JOIN public.paquete_salidas ps ON ps.id = rp.salida_id
    LEFT JOIN LATERAL (
      SELECT (array_agg(b.compra_id))[1] AS compra_id,
             array_agg(b.id ORDER BY length(b.asiento), b.asiento) AS ids,
             string_agg(b.codigo_boleto, ', ' ORDER BY length(b.asiento), b.asiento) AS codigos,
             string_agg(b.asiento, ', ' ORDER BY length(b.asiento), b.asiento) AS asientos,
             min(v.fecha_hora_salida) AS salida,
             min(r.ciudad_origen || ' → ' || r.ciudad_destino) AS ruta,
             bool_and(b.estado IN ('EXPIRADO', 'CANCELADO')) AS vencidos,
             min(b.pasajero_nombre) AS pasajero, min(b.pasajero_cedula) AS cedula
        FROM public.boletos b
        JOIN public.viajes v ON v.id = b.viaje_id
        JOIN public.rutas r ON r.id = v.ruta_id
       WHERE b.pago_id = p.id OR (b.id = p.boleto_id AND b.pago_id IS NULL)
    ) bol ON p.encomienda_id IS NULL AND p.reserva_paquete_id IS NULL
   WHERE p.cooperativa_id = v_ctx.o_cooperativa_id
     AND ((p_pago_id IS NOT NULL AND p.id = p_pago_id)
       OR (p_pago_id IS NULL AND p.tipo_pago = 'DIGITAL' AND NOT p.verificado AND p.rechazado_at IS NULL))
     AND (p_tipo IS NULL
          OR (p_tipo = 'boleto' AND p.encomienda_id IS NULL AND p.reserva_paquete_id IS NULL)
          OR (p_tipo = 'encomienda' AND p.encomienda_id IS NOT NULL)
          OR (p_tipo = 'paquete' AND p.reserva_paquete_id IS NOT NULL))
   ORDER BY p.created_at;
END $$;

REVOKE ALL ON FUNCTION public.fn_pagos_por_verificar(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagos_por_verificar(text, uuid) TO authenticated;

-- 6.4 fn_pagos_conciliacion (base: 20261202000001 + 4 columnas de paquete al final y soporte 'paquete')
DROP FUNCTION IF EXISTS public.fn_pagos_conciliacion(date, text);
CREATE FUNCTION public.fn_pagos_conciliacion(p_fecha date, p_tipo text)
RETURNS TABLE (
  pago_id uuid, creado_at timestamptz, tipo_recurso text,
  compra_id uuid, boleto_ids uuid[], codigos_boletos text, asientos text,
  encomienda_id uuid, tracking_id text, encomienda_estado text, modalidad_pago text,
  viaje_salida timestamptz, ruta text, recurso_vencido boolean,
  cliente_nombre text, cliente_cedula text, cliente_telefono text, pagador_rol text,
  metodo_tipo text, cuenta_banco text, cuenta_titular text, cuenta_final text, cuenta_email_zelle text,
  banco_emisor text, numero_referencia text, fecha_transaccion date,
  moneda text, esperado numeric, declarado numeric, diferencia numeric,
  monto_usd numeric, monto_bs numeric, tasa_bcv numeric, tasa_bcv_fecha date,
  estado_verificacion text, motivo_rechazo text, referencia_repetida boolean,
  comprobante_path text,
  reserva_paquete_id uuid, codigo_reserva_paquete text, paquete_titulo text, paquete_personas integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF p_fecha IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige el día de los pagos.', '{"campo":"fecha"}');
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('boleto', 'encomienda', 'paquete') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige si son pagos de boletos, encomiendas o paquetes.', '{"campo":"tipo"}');
  END IF;

  RETURN QUERY
  SELECT p.id, p.created_at,
         CASE
           WHEN p.encomienda_id IS NOT NULL THEN 'encomienda'
           WHEN p.reserva_paquete_id IS NOT NULL THEN 'paquete'
           ELSE 'boleto'
         END,
         bol.compra_id, bol.ids, bol.codigos, bol.asientos,
         p.encomienda_id, e.tracking_id, e.estado::text, e.modalidad_pago::text,
         coalesce(
           bol.salida,
           CASE WHEN ps.fecha_inicio IS NOT NULL
                THEN (ps.fecha_inicio + coalesce(ps.hora_salida, time '00:00')) AT TIME ZONE 'America/Caracas'
           END
         ),
         coalesce(bol.ruta, e.ciudad_origen || ' → ' || e.ciudad_destino, pq.titulo),
         coalesce(bol.vencidos, false)
           OR coalesce(e.estado IN ('CANCELADA', 'DEVUELTA'), false)
           OR coalesce(rp.estado IN ('CANCELADA', 'EXPIRADA'), false),
         coalesce(bol.pasajero, rp.titular_nombre, pr.nombre_completo),
         coalesce(bol.cedula, rp.titular_cedula, pr.cedula_rif),
         coalesce(rp.titular_telefono, pr.telefono),
         CASE WHEN e.id IS NULL THEN 'PASAJERO'
              WHEN p.pagador_id = e.sender_id THEN 'REMITENTE'
              WHEN p.pagador_id = e.receiver_user_id THEN 'DESTINATARIO'
              ELSE 'OTRO' END,
         coalesce(p.metodo_tipo, m.tipo)::text, m.banco, m.titular,
         right(regexp_replace(coalesce(m.numero_cuenta, ''), '[^0-9]', '', 'g'), 4), m.email_zelle,
         p.banco_emisor, p.numero_referencia, p.fecha_transaccion,
         p.moneda,
         CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto_declarado,
         p.monto_declarado - CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE p.monto_bs END,
         p.monto::numeric, p.monto_bs, p.tasa_bcv, p.tasa_bcv_fecha,
         p.estado_verificacion, p.motivo_rechazo,
         EXISTS (SELECT 1 FROM public.pagos o
                  WHERE o.id <> p.id AND o.cooperativa_id = p.cooperativa_id AND p.numero_referencia IS NOT NULL
                    AND o.numero_referencia = p.numero_referencia AND o.rechazado_at IS NULL
                    AND (o.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA') = (p.metodo_tipo IS NOT DISTINCT FROM 'PUNTO_DE_VENTA')),
         p.comprobante_path,
         p.reserva_paquete_id, rp.codigo_reserva, pq.titulo, rp.cantidad_personas
    FROM public.pagos p
    LEFT JOIN public.profiles pr ON pr.id = p.pagador_id
    LEFT JOIN public.metodos_pago_cooperativa m ON m.id = p.metodo_pago_id
    LEFT JOIN public.encomiendas e ON e.id = p.encomienda_id
    LEFT JOIN public.reservas_paquetes rp ON rp.id = p.reserva_paquete_id
    LEFT JOIN public.paquetes pq ON pq.id = rp.paquete_id
    LEFT JOIN public.paquete_salidas ps ON ps.id = rp.salida_id
    LEFT JOIN LATERAL (
      SELECT (array_agg(b.compra_id))[1] AS compra_id,
             array_agg(b.id ORDER BY length(b.asiento), b.asiento) AS ids,
             string_agg(b.codigo_boleto, ', ' ORDER BY length(b.asiento), b.asiento) AS codigos,
             string_agg(b.asiento, ', ' ORDER BY length(b.asiento), b.asiento) AS asientos,
             min(v.fecha_hora_salida) AS salida,
             min(r.ciudad_origen || ' → ' || r.ciudad_destino) AS ruta,
             bool_and(b.estado IN ('EXPIRADO', 'CANCELADO')) AS vencidos,
             min(b.pasajero_nombre) AS pasajero, min(b.pasajero_cedula) AS cedula
        FROM public.boletos b
        JOIN public.viajes v ON v.id = b.viaje_id
        JOIN public.rutas r ON r.id = v.ruta_id
       WHERE b.pago_id = p.id OR (b.id = p.boleto_id AND b.pago_id IS NULL)
    ) bol ON p.encomienda_id IS NULL AND p.reserva_paquete_id IS NULL
   WHERE p.cooperativa_id = v_ctx.o_cooperativa_id
     AND p.verificado AND p.rechazado_at IS NULL
     AND coalesce(p.fecha_transaccion, (p.created_at AT TIME ZONE 'America/Caracas')::date) = p_fecha
     AND ((p_tipo = 'boleto' AND p.encomienda_id IS NULL AND p.reserva_paquete_id IS NULL)
       OR (p_tipo = 'encomienda' AND p.encomienda_id IS NOT NULL)
       OR (p_tipo = 'paquete' AND p.reserva_paquete_id IS NOT NULL))
   ORDER BY coalesce(p.fecha_transaccion, (p.created_at AT TIME ZONE 'America/Caracas')::date), p.created_at;
END $$;

REVOKE ALL ON FUNCTION public.fn_pagos_conciliacion(date, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_pagos_conciliacion(date, text) TO authenticated;

-- 6.5 fn_bandeja_cooperativa (base: 20261127000001 + reembolsos de paquetes y proxima_salida_paquete)
CREATE OR REPLACE FUNCTION public.fn_bandeja_cooperativa()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx              record;
  v_ciudad           text;
  v_hoy              date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_pagos            integer;
  v_reemb_bol        integer;
  v_reemb_bol_usd    numeric;
  v_reemb_paq        integer;
  v_reemb_paq_usd    numeric;
  v_reemb            integer;
  v_reemb_usd        numeric;
  v_vencer           integer;
  v_dias_min         integer;
  v_despachar        integer;
  v_en_camino        integer;
  v_prox             record;
  v_prox_enc         integer;
  v_prox_vendidos    integer;
  v_proxima          jsonb;
  v_prox_paq         record;
  v_proxima_paquete  jsonb;
  v_sin_unidad       integer;
  v_fuera            integer;
  v_fin_manana       timestamptz := (((now() AT TIME ZONE 'America/Caracas')::date + 2)::timestamp AT TIME ZONE 'America/Caracas');
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  SELECT s.ciudad INTO v_ciudad FROM public.sucursales s WHERE s.id = v_ctx.o_sucursal_id;

  SELECT count(*) INTO v_pagos
    FROM public.pagos p
   WHERE p.cooperativa_id = v_ctx.o_cooperativa_id AND p.tipo_pago = 'DIGITAL'
     AND NOT p.verificado AND p.rechazado_at IS NULL;

  SELECT count(*), coalesce(sum(b.monto_reembolso), 0) INTO v_reemb_bol, v_reemb_bol_usd
    FROM public.boletos b
   WHERE b.cooperativa_id = v_ctx.o_cooperativa_id AND b.estado = 'CANCELADO'
     AND coalesce(b.monto_reembolso, 0) > 0 AND NOT b.reembolso_procesado;

  SELECT count(*), coalesce(sum(rp.monto_reembolso), 0) INTO v_reemb_paq, v_reemb_paq_usd
    FROM public.reservas_paquetes rp
   WHERE rp.cooperativa_id = v_ctx.o_cooperativa_id AND rp.estado = 'CANCELADA'
     AND coalesce(rp.monto_reembolso, 0) > 0 AND NOT rp.reembolso_procesado;

  v_reemb := coalesce(v_reemb_bol, 0) + coalesce(v_reemb_paq, 0);
  v_reemb_usd := coalesce(v_reemb_bol_usd, 0) + coalesce(v_reemb_paq_usd, 0);

  -- En oficina de destino con 3 o más días hábiles (se devuelven a los 5).
  SELECT count(*), min(5 - public.calcular_dias_habiles(e.updated_at, now())) INTO v_vencer, v_dias_min
    FROM public.encomiendas e
   WHERE e.cooperativa_id = v_ctx.o_cooperativa_id AND e.estado = 'EN_OFICINA_DESTINO'
     AND (v_ctx.o_sucursal_id IS NULL OR e.sucursal_destino_id = v_ctx.o_sucursal_id
          OR (e.sucursal_destino_id IS NULL
              AND public.normalizar_localidad(e.ciudad_destino) = public.normalizar_localidad(v_ciudad)))
     AND public.calcular_dias_habiles(e.updated_at, now()) >= 3;

  -- Listas para salir desde aquí: pagadas, o por cobrar en destino.
  SELECT count(*) INTO v_despachar
    FROM public.encomiendas e
   WHERE e.cooperativa_id = v_ctx.o_cooperativa_id
     AND (e.estado = 'PAGADA' OR (e.estado = 'POR_PAGAR' AND e.modalidad_pago = 'DESTINO'))
     AND (v_ctx.o_sucursal_id IS NULL OR e.sucursal_origen_id = v_ctx.o_sucursal_id
          OR (e.sucursal_origen_id IS NULL
              AND public.normalizar_localidad(e.ciudad_origen) = public.normalizar_localidad(v_ciudad)));

  SELECT count(*) INTO v_en_camino
    FROM public.encomiendas e
   WHERE e.cooperativa_id = v_ctx.o_cooperativa_id AND e.estado = 'EN_TRANSITO'
     AND (v_ctx.o_sucursal_id IS NULL OR e.sucursal_destino_id = v_ctx.o_sucursal_id
          OR (e.sucursal_destino_id IS NULL
              AND public.normalizar_localidad(e.ciudad_destino) = public.normalizar_localidad(v_ciudad)));

  SELECT v.id, v.fecha_hora_salida, v.asientos_disponibles, r.ciudad_origen, r.ciudad_destino INTO v_prox
    FROM public.viajes v JOIN public.rutas r ON r.id = v.ruta_id
   WHERE v.cooperativa_id = v_ctx.o_cooperativa_id AND v.estado = 'PROGRAMADO'
     AND v.fecha_hora_salida > now() - interval '30 minutes'
     AND (v_ciudad IS NULL OR public.normalizar_localidad(r.ciudad_origen) = public.normalizar_localidad(v_ciudad))
   ORDER BY v.fecha_hora_salida
   LIMIT 1;
  IF v_prox.id IS NOT NULL THEN
    SELECT count(*) INTO v_prox_enc
      FROM public.encomiendas e
     WHERE e.cooperativa_id = v_ctx.o_cooperativa_id
       AND (e.estado = 'PAGADA' OR (e.estado = 'POR_PAGAR' AND e.modalidad_pago = 'DESTINO'))
       AND public.normalizar_localidad(e.ciudad_origen) = public.normalizar_localidad(v_prox.ciudad_origen)
       AND public.normalizar_localidad(e.ciudad_destino) = public.normalizar_localidad(v_prox.ciudad_destino);
    SELECT count(*) INTO v_prox_vendidos
      FROM public.boletos b WHERE b.viaje_id = v_prox.id AND b.estado IN ('PAGADO', 'USADO');
    v_proxima := jsonb_build_object(
      'viaje_id', v_prox.id, 'ciudad_origen', v_prox.ciudad_origen, 'ciudad_destino', v_prox.ciudad_destino,
      'salida', v_prox.fecha_hora_salida,
      'minutos_para_salir', floor(extract(epoch FROM (v_prox.fecha_hora_salida - now())) / 60)::integer,
      'boletos_vendidos', v_prox_vendidos, 'asientos_disponibles', v_prox.asientos_disponibles,
      'encomiendas_por_despachar', v_prox_enc);
  END IF;

  -- Próxima salida futura de paquete turístico (DISPONIBLE o LLENA).
  SELECT ps.id AS salida_id, ps.paquete_id, pq.titulo, ps.fecha_inicio, ps.hora_salida,
         ps.cupos_totales, ps.cupos_disponibles
    INTO v_prox_paq
    FROM public.paquete_salidas ps
    JOIN public.paquetes pq ON pq.id = ps.paquete_id
   WHERE ps.cooperativa_id = v_ctx.o_cooperativa_id
     AND ps.estado IN ('DISPONIBLE', 'LLENA')
     AND ps.fecha_inicio >= v_hoy
     AND pq.estado <> 'ARCHIVADO'
   ORDER BY ps.fecha_inicio ASC, ps.hora_salida ASC NULLS LAST, ps.created_at ASC
   LIMIT 1;

  IF v_prox_paq.salida_id IS NOT NULL THEN
    v_proxima_paquete := jsonb_build_object(
      'salida_id', v_prox_paq.salida_id,
      'paquete_id', v_prox_paq.paquete_id,
      'titulo', v_prox_paq.titulo,
      'fecha_inicio', v_prox_paq.fecha_inicio,
      'hora_salida', v_prox_paq.hora_salida,
      'cupos_vendidos', greatest(v_prox_paq.cupos_totales - v_prox_paq.cupos_disponibles, 0),
      'cupos_disponibles', v_prox_paq.cupos_disponibles,
      'cupos_totales', v_prox_paq.cupos_totales
    );
  END IF;

  -- Salidas de hoy y mañana (VE) sin unidad, y salidas fuera de horario con pasajeros.
  SELECT count(*) INTO v_sin_unidad
    FROM public.viajes v JOIN public.rutas r ON r.id = v.ruta_id
   WHERE v.cooperativa_id = v_ctx.o_cooperativa_id AND v.estado = 'PROGRAMADO'
     AND v.bus_id IS NULL AND v.numero_unidad IS NULL
     AND v.fecha_hora_salida > now() AND v.fecha_hora_salida < v_fin_manana
     AND (v_ciudad IS NULL OR public.normalizar_localidad(r.ciudad_origen) = public.normalizar_localidad(v_ciudad));
  SELECT count(*) INTO v_fuera
    FROM public.viajes v JOIN public.rutas r ON r.id = v.ruta_id
   WHERE v.cooperativa_id = v_ctx.o_cooperativa_id AND v.estado = 'PROGRAMADO' AND v.fuera_de_horario
     AND v.fecha_hora_salida > now()
     AND (v_ciudad IS NULL OR public.normalizar_localidad(r.ciudad_origen) = public.normalizar_localidad(v_ciudad));

  RETURN jsonb_build_object(
    'pagos_por_verificar', v_pagos,
    'reembolsos_por_devolver', v_reemb, 'reembolsos_usd', round(v_reemb_usd, 2),
    'encomiendas_por_vencer', v_vencer, 'dias_minimos_para_devolucion', greatest(coalesce(v_dias_min, 0), 0),
    'encomiendas_por_despachar', v_despachar, 'encomiendas_en_camino', v_en_camino,
    'salidas_sin_unidad', v_sin_unidad, 'salidas_fuera_de_horario', v_fuera,
    'proxima_salida', v_proxima,
    'proxima_salida_paquete', v_proxima_paquete,
    'generado_at', now()
  );
END $$;

REVOKE ALL ON FUNCTION public.fn_bandeja_cooperativa() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_bandeja_cooperativa() TO authenticated;

-- ─── 7. RPCs de reembolsos de paquetes ───────────────────────────────────────

-- 7.1 Bandeja de reembolsos de paquetes (p_estado: 'PENDIENTE' | 'PROCESADO' | 'TODOS')
CREATE OR REPLACE FUNCTION public.fn_reembolsos_paquetes(p_estado text DEFAULT 'PENDIENTE')
RETURNS TABLE (
  reserva_id           uuid,
  codigo_reserva       text,
  paquete_id           uuid,
  paquete_titulo       text,
  salida_id            uuid,
  fecha_inicio         date,
  hora_salida          time,
  cantidad_personas    integer,
  titular_nombre       text,
  titular_cedula       text,
  contacto_nombre      text,
  contacto_telefono    text,
  cancelado_at         timestamptz,
  motivo_cancelacion   text,
  cancelado_por        text,
  monto_usd            numeric,
  pago_id              uuid,
  pago_metodo          text,
  pago_banco_emisor    text,
  pago_referencia      text,
  pago_moneda          text,
  pago_estado          text,
  procesado            boolean,
  procesado_at         timestamptz,
  reembolso_metodo     text,
  reembolso_referencia text,
  reembolso_nota       text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_ctx record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  RETURN QUERY
  SELECT rp.id,
         rp.codigo_reserva,
         rp.paquete_id,
         pq.titulo,
         rp.salida_id,
         ps.fecha_inicio,
         ps.hora_salida,
         rp.cantidad_personas,
         rp.titular_nombre,
         rp.titular_cedula,
         coalesce(pr.nombre_completo, rp.titular_nombre),
         coalesce(CASE WHEN public.normalizar_telefono(pr.telefono) IS NOT NULL THEN pr.telefono END, rp.titular_telefono),
         coalesce(rp.cancelada_at, rp.updated_at),
         rp.motivo_cancelacion,
         CASE
           WHEN rp.motivo_cancelacion LIKE 'Salida cancelada por la agencia%'
             OR rp.motivo_cancelacion LIKE 'Cancelada por la agencia%'
             THEN 'AGENCIA'
           ELSE 'CLIENTE'
         END,
         rp.monto_reembolso::numeric,
         p.id,
         coalesce(p.metodo_tipo::text, m.tipo::text, p.tipo_pago::text),
         p.banco_emisor,
         p.numero_referencia,
         p.moneda,
         p.estado_verificacion,
         rp.reembolso_procesado,
         rp.reembolso_procesado_at,
         rp.reembolso_metodo,
         rp.reembolso_referencia,
         rp.reembolso_nota
    FROM public.reservas_paquetes rp
    JOIN public.paquetes pq ON pq.id = rp.paquete_id
    JOIN public.paquete_salidas ps ON ps.id = rp.salida_id
    LEFT JOIN public.profiles pr ON pr.id = rp.comprador_id
    LEFT JOIN public.pagos p ON p.id = rp.pago_id
    LEFT JOIN public.metodos_pago_cooperativa m ON m.id = p.metodo_pago_id
   WHERE rp.cooperativa_id = v_ctx.o_cooperativa_id
     AND rp.estado = 'CANCELADA'
     AND coalesce(rp.monto_reembolso, 0) > 0
     AND (coalesce(p_estado, 'PENDIENTE') = 'TODOS'
          OR (coalesce(p_estado, 'PENDIENTE') = 'PENDIENTE' AND NOT rp.reembolso_procesado)
          OR (p_estado = 'PROCESADO' AND rp.reembolso_procesado))
   ORDER BY rp.reembolso_procesado, coalesce(rp.cancelada_at, rp.updated_at);
END $$;

COMMENT ON FUNCTION public.fn_reembolsos_paquetes(text) IS
  'Devuelve reservas de paquetes canceladas con monto_reembolso > 0 del aliado autenticado (PENDIENTE, PROCESADO o TODOS).';

REVOKE ALL ON FUNCTION public.fn_reembolsos_paquetes(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reembolsos_paquetes(text) TO authenticated;

-- 7.2 Registrar devolución de dinero de una reserva de paquete
CREATE OR REPLACE FUNCTION public.fn_registrar_reembolso_paquete(
  p_reserva_id uuid,
  p_metodo     text,
  p_referencia text,
  p_nota       text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx          record;
  v_rp           public.reservas_paquetes%ROWTYPE;
  v_ref          text := nullif(btrim(coalesce(p_referencia, '')), '');
  v_nota         text := nullif(left(btrim(coalesce(p_nota, '')), 300), '');
  v_procesado_at timestamptz := now();
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();

  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige una reserva para registrar el reembolso.');
  END IF;

  IF p_metodo IS NULL OR p_metodo NOT IN ('PAGO_MOVIL', 'TRANSFERENCIA_BANCARIA', 'ZELLE', 'EFECTIVO') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Elige cómo devolviste el dinero.', '{"campo":"metodo"}');
  END IF;

  IF p_metodo <> 'EFECTIVO' AND (v_ref IS NULL OR length(regexp_replace(v_ref, '[^A-Za-z0-9]', '', 'g')) < 4) THEN
    PERFORM public._fallar(
      'EB_DATOS_PAGO_INVALIDOS',
      'Escribe la referencia de la devolución (mínimo 4 caracteres).',
      '{"campo":"referencia"}'
    );
  END IF;

  SELECT * INTO v_rp
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
   FOR UPDATE;

  IF NOT FOUND
     OR v_rp.cooperativa_id <> v_ctx.o_cooperativa_id
     OR v_rp.estado <> 'CANCELADA'
     OR coalesce(v_rp.monto_reembolso, 0) <= 0 THEN
    PERFORM public._fallar(
      'EB_NO_ENCONTRADO',
      'Esta reserva no tiene un reembolso pendiente en tu agencia. Actualiza la lista.'
    );
  END IF;

  IF v_rp.reembolso_procesado THEN
    RETURN jsonb_build_object(
      'ok', true,
      'reserva_id', p_reserva_id,
      'monto_reembolso', v_rp.monto_reembolso,
      'procesado_at', v_rp.reembolso_procesado_at,
      'ya_procesado', true
    );
  END IF;

  UPDATE public.reservas_paquetes
     SET reembolso_procesado     = true,
         reembolso_procesado_at  = v_procesado_at,
         reembolso_procesado_por = v_ctx.o_uid,
         reembolso_metodo        = p_metodo,
         reembolso_referencia    = v_ref,
         reembolso_nota          = v_nota,
         updated_at              = now()
   WHERE id = p_reserva_id;

  IF v_rp.comprador_id IS NOT NULL THEN
    PERFORM public._notificar_usuario(
      v_rp.comprador_id,
      'REEMBOLSO_ENVIADO',
      'Te devolvimos tu dinero',
      format('La agencia registró la devolución de USD %s por la reserva %s%s. Si no la ves en 24 horas, escríbele a la agencia.',
             replace(to_char(v_rp.monto_reembolso, 'FM999999990.00'), '.', ','),
             v_rp.codigo_reserva,
             CASE WHEN v_ref IS NOT NULL THEN ' (ref. ' || v_ref || ')' ELSE '' END),
      'paquete',
      v_rp.id
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'reserva_id', p_reserva_id,
    'monto_reembolso', v_rp.monto_reembolso,
    'procesado_at', v_procesado_at,
    'ya_procesado', false
  );
END $$;

COMMENT ON FUNCTION public.fn_registrar_reembolso_paquete(uuid, text, text, text) IS
  'Marca como procesado el reembolso de una reserva de paquete cancelada y notifica al comprador si corresponde.';

REVOKE ALL ON FUNCTION public.fn_registrar_reembolso_paquete(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_registrar_reembolso_paquete(uuid, text, text, text) TO authenticated;

-- ─── 8. RPCs de venta y operación del panel ──────────────────────────────────

-- 8.1 Venta directa de paquete desde el panel
CREATE OR REPLACE FUNCTION public.fn_vender_paquete_panel(
  p_salida_id         uuid,
  p_cantidad_personas integer,
  p_titular_nombre    text,
  p_titular_cedula    text,
  p_titular_telefono  text,
  p_acompanantes      jsonb,
  p_notas             text,
  p_metodo_tipo       text,
  p_metodo_pago_id    uuid,
  p_moneda            text,
  p_monto_recibido    numeric,
  p_numero_referencia text,
  p_fecha_transaccion date,
  p_banco_emisor      text,
  p_idempotency_key   text,
  p_comprobante_path  text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx              record;
  v_hoy              date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_salida           record;
  v_prev             record;
  v_prev_esperado    numeric;
  v_prev_recibido    numeric;
  v_titular_nombre   text;
  v_titular_cedula   text;
  v_titular_telefono text;
  v_acompanantes     jsonb;
  v_notas            text;
  v_metodo_tipo      public.tipo_metodo_pago;
  v_ref              text;
  v_capture          text;
  v_moneda           text;
  v_tasa             numeric;
  v_tasa_fecha       date;
  v_precio_unitario  numeric(10,2);
  v_total_usd        numeric(10,2);
  v_total_bs         numeric(16,2);
  v_esperado         numeric;
  v_recibido         numeric;
  v_nuevos_cupos     integer;
  v_codigo           text;
  v_qr               text;
  v_reserva_id       uuid;
  v_pago_id          uuid;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF coalesce(length(p_idempotency_key), 0) < 8 THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Falta la clave de la operación. Recarga la página.');
  END IF;

  -- Lock consistente sobre la salida antes de consultar idempotencia y cupos.
  SELECT ps.id, ps.paquete_id, ps.cooperativa_id, ps.fecha_inicio, ps.fecha_fin, ps.hora_salida,
         ps.cupos_totales, ps.cupos_disponibles, ps.precio_override_usd, ps.estado AS salida_estado,
         pq.titulo AS paquete_titulo, pq.precio_usd AS precio_base_usd, pq.estado AS paquete_estado
    INTO v_salida
    FROM public.paquete_salidas ps
    JOIN public.paquetes pq ON pq.id = ps.paquete_id
   WHERE ps.id = p_salida_id
   FOR UPDATE OF ps;

  IF NOT FOUND OR v_salida.cooperativa_id <> v_ctx.o_cooperativa_id THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esa salida en tu agencia.');
  END IF;

  -- Idempotencia por pagador + idempotency_key
  SELECT p.id AS pago_id, p.moneda, p.monto, p.monto_bs, p.monto_declarado, p.tasa_bcv, p.tasa_bcv_fecha,
         rp.id AS reserva_id, rp.codigo_reserva, rp.qr_voucher_data, rp.paquete_id, rp.salida_id,
         rp.cantidad_personas, rp.titular_nombre, rp.titular_cedula, rp.titular_telefono,
         rp.precio_unitario_usd, rp.total_usd,
         pq.titulo AS paquete_titulo,
         ps.fecha_inicio, ps.fecha_fin, ps.hora_salida
    INTO v_prev
    FROM public.pagos p
    JOIN public.reservas_paquetes rp ON rp.id = p.reserva_paquete_id
    JOIN public.paquetes pq ON pq.id = rp.paquete_id
    JOIN public.paquete_salidas ps ON ps.id = rp.salida_id
   WHERE p.pagador_id = v_ctx.o_uid
     AND p.idempotency_key = p_idempotency_key
     AND p.reserva_paquete_id IS NOT NULL
   LIMIT 1;

  IF FOUND THEN
    v_prev_esperado := CASE WHEN v_prev.moneda = 'USD' THEN v_prev.monto::numeric ELSE v_prev.monto_bs END;
    v_prev_recibido := coalesce(v_prev.monto_declarado, v_prev_esperado);
    RETURN jsonb_build_object(
      'reserva_id', v_prev.reserva_id,
      'codigo_reserva', v_prev.codigo_reserva,
      'qr', v_prev.qr_voucher_data,
      'paquete_id', v_prev.paquete_id,
      'paquete_titulo', v_prev.paquete_titulo,
      'salida_id', v_prev.salida_id,
      'fecha_inicio', v_prev.fecha_inicio,
      'fecha_fin', v_prev.fecha_fin,
      'hora_salida', v_prev.hora_salida,
      'cantidad_personas', v_prev.cantidad_personas,
      'titular_nombre', v_prev.titular_nombre,
      'titular_cedula', v_prev.titular_cedula,
      'titular_telefono', v_prev.titular_telefono,
      'precio_unitario_usd', v_prev.precio_unitario_usd,
      'total_usd', v_prev.total_usd,
      'total_bs', v_prev.monto_bs,
      'tasa_bcv', v_prev.tasa_bcv,
      'tasa_bcv_fecha', v_prev.tasa_bcv_fecha,
      'cobro', jsonb_build_object(
        'moneda', v_prev.moneda,
        'esperado', v_prev_esperado,
        'recibido', v_prev_recibido,
        'vuelto', GREATEST(v_prev_recibido - v_prev_esperado, 0),
        'total_usd', v_prev.total_usd,
        'total_bs', v_prev.monto_bs,
        'tasa', v_prev.tasa_bcv,
        'tasa_fecha', v_prev.tasa_bcv_fecha
      ),
      'pago_id', v_prev.pago_id,
      'repetido', true
    );
  END IF;

  -- Validación de paquete, salida y cupos
  IF v_salida.paquete_estado = 'ARCHIVADO'::public.estado_paquete THEN
    PERFORM public._fallar('EB_PAQUETE_NO_DISPONIBLE', 'Este paquete está archivado y no admite nuevas ventas.');
  END IF;

  IF v_salida.salida_estado <> 'DISPONIBLE'::public.estado_salida_paquete OR v_salida.fecha_inicio < v_hoy THEN
    PERFORM public._fallar('EB_SALIDA_NO_DISPONIBLE', 'Esta salida ya no está disponible para la venta. Elige otra.');
  END IF;

  IF p_cantidad_personas IS NULL OR p_cantidad_personas < 1 OR p_cantidad_personas > 20 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Indica entre 1 y 20 personas para la reserva.',
      '{"campo":"cantidad_personas"}'::jsonb
    );
  END IF;

  IF v_salida.cupos_disponibles < p_cantidad_personas THEN
    PERFORM public._fallar(
      'EB_SIN_CUPOS',
      format('Solo quedan %s cupo(s) disponibles para esta salida.', v_salida.cupos_disponibles),
      jsonb_build_object('disponibles', v_salida.cupos_disponibles, 'campo', 'cantidad_personas')
    );
  END IF;

  -- Validación de titular, acompañantes y notas
  v_titular_nombre := btrim(coalesce(p_titular_nombre, ''));
  IF char_length(v_titular_nombre) < 3 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe el nombre completo del titular (mínimo 3 caracteres).',
      '{"campo":"titular_nombre"}'::jsonb
    );
  END IF;

  IF public.normalizar_cedula(p_titular_cedula) IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe una cédula válida para el titular.',
      '{"campo":"titular_cedula"}'::jsonb
    );
  END IF;
  v_titular_cedula := btrim(p_titular_cedula);
  v_titular_telefono := nullif(btrim(coalesce(p_titular_telefono, '')), '');

  v_acompanantes := coalesce(p_acompanantes, '[]'::jsonb);
  IF jsonb_typeof(v_acompanantes) <> 'array' THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'La lista de acompañantes debe tener un formato válido.',
      '{"campo":"acompanantes"}'::jsonb
    );
  END IF;
  IF jsonb_array_length(v_acompanantes) > p_cantidad_personas - 1 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Hay más acompañantes que cupos adicionales en la reserva.',
      '{"campo":"acompanantes"}'::jsonb
    );
  END IF;
  IF EXISTS (
    SELECT 1
      FROM jsonb_array_elements(v_acompanantes) AS el
     WHERE jsonb_typeof(el) <> 'object'
  ) THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Cada acompañante debe tener un formato válido.',
      '{"campo":"acompanantes"}'::jsonb
    );
  END IF;

  v_notas := nullif(btrim(coalesce(p_notas, '')), '');
  IF v_notas IS NOT NULL AND char_length(v_notas) > 500 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Las notas no pueden superar los 500 caracteres.',
      '{"campo":"notas"}'::jsonb
    );
  END IF;

  -- Validación de pago (mismas reglas que fn_vender_boletos_taquilla 20261128000001)
  IF p_metodo_tipo IS NULL
     OR p_metodo_tipo NOT IN ('TRANSFERENCIA_BANCARIA', 'PAGO_MOVIL', 'ZELLE', 'EFECTIVO', 'PUNTO_DE_VENTA') THEN
    PERFORM public._fallar('EB_METODO_INVALIDO', 'Elige una forma de pago válida.', '{"campo":"metodo"}');
  END IF;
  v_metodo_tipo := p_metodo_tipo::public.tipo_metodo_pago;

  IF p_metodo_pago_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
      FROM public.metodos_pago_cooperativa
     WHERE id = p_metodo_pago_id
       AND cooperativa_id = v_ctx.o_cooperativa_id
       AND tipo = v_metodo_tipo
  ) THEN
    PERFORM public._fallar('EB_METODO_INVALIDO', 'La cuenta elegida no corresponde a esa forma de pago.');
  END IF;

  v_ref := public._validar_comprobante(v_metodo_tipo, p_numero_referencia, p_banco_emisor, p_fecha_transaccion);
  v_capture := public._validar_capture_taquilla(v_metodo_tipo, v_ctx.o_uid, p_comprobante_path);
  v_moneda := CASE v_metodo_tipo
    WHEN 'ZELLE' THEN 'USD'
    WHEN 'EFECTIVO' THEN coalesce(p_moneda, 'VES')
    ELSE 'VES'
  END;
  IF v_moneda NOT IN ('VES', 'USD') THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Moneda no válida.');
  END IF;

  SELECT o_tasa, o_fecha INTO v_tasa, v_tasa_fecha FROM public._tasa_para_cobro();
  v_precio_unitario := round(coalesce(v_salida.precio_override_usd, v_salida.precio_base_usd), 2);
  v_total_usd := round(v_precio_unitario * p_cantidad_personas, 2);
  v_total_bs := round(v_total_usd * v_tasa, 2);
  v_esperado := CASE WHEN v_moneda = 'USD' THEN v_total_usd ELSE v_total_bs END;

  IF v_metodo_tipo = 'EFECTIVO' AND coalesce(p_monto_recibido, 0) < v_esperado THEN
    PERFORM public._fallar(
      'EB_MONTO_INSUFICIENTE',
      'El monto recibido es menor que el total a cobrar.',
      jsonb_build_object('esperado', v_esperado, 'moneda', v_moneda, 'campo', 'monto')
    );
  END IF;
  v_recibido := coalesce(p_monto_recibido, v_esperado);

  -- Descuento atómico de cupos
  v_nuevos_cupos := v_salida.cupos_disponibles - p_cantidad_personas;
  UPDATE public.paquete_salidas
     SET cupos_disponibles = v_nuevos_cupos,
         estado = CASE WHEN v_nuevos_cupos = 0 THEN 'LLENA'::public.estado_salida_paquete ELSE estado END,
         updated_at = now()
   WHERE id = p_salida_id;

  -- Creación de reserva y pago verificado
  v_codigo := public._generar_codigo_reserva_paquete();
  v_qr := v_codigo;

  INSERT INTO public.reservas_paquetes (
    codigo_reserva, cooperativa_id, paquete_id, salida_id, comprador_id,
    cantidad_personas, precio_unitario_usd, total_usd,
    titular_nombre, titular_cedula, titular_telefono,
    acompanantes, notas, estado, canal, qr_voucher_data, creado_por
  )
  VALUES (
    v_codigo, v_ctx.o_cooperativa_id, v_salida.paquete_id, p_salida_id, NULL,
    p_cantidad_personas, v_precio_unitario, v_total_usd,
    v_titular_nombre, v_titular_cedula, v_titular_telefono,
    v_acompanantes, v_notas, 'PAGADA', 'PANEL', v_qr, v_ctx.o_uid
  )
  RETURNING id INTO v_reserva_id;

  INSERT INTO public.pagos (
    reserva_paquete_id, pagador_id, cooperativa_id, metodo_pago_id,
    monto, monto_bs, tasa_bcv, tasa_bcv_fecha, moneda, monto_declarado,
    tipo_pago, numero_referencia, fecha_transaccion, banco_emisor,
    verificado, verificado_por, verificado_at, idempotency_key, metodo_tipo, comprobante_path
  )
  VALUES (
    v_reserva_id, v_ctx.o_uid, v_ctx.o_cooperativa_id, p_metodo_pago_id,
    v_total_usd, v_total_bs, v_tasa, v_tasa_fecha, v_moneda, v_recibido,
    CASE WHEN v_metodo_tipo = 'EFECTIVO' THEN 'EFECTIVO'::public.tipo_pago ELSE 'DIGITAL'::public.tipo_pago END,
    v_ref, coalesce(p_fecha_transaccion, v_hoy),
    CASE v_metodo_tipo
      WHEN 'ZELLE' THEN 'Zelle'
      WHEN 'PUNTO_DE_VENTA' THEN NULL
      ELSE nullif(btrim(p_banco_emisor), '')
    END,
    true, v_ctx.o_uid, now(), p_idempotency_key, v_metodo_tipo, v_capture
  )
  RETURNING id INTO v_pago_id;

  UPDATE public.reservas_paquetes
     SET pago_id = v_pago_id
   WHERE id = v_reserva_id;

  RETURN jsonb_build_object(
    'reserva_id', v_reserva_id,
    'codigo_reserva', v_codigo,
    'qr', v_qr,
    'paquete_id', v_salida.paquete_id,
    'paquete_titulo', v_salida.paquete_titulo,
    'salida_id', p_salida_id,
    'fecha_inicio', v_salida.fecha_inicio,
    'fecha_fin', v_salida.fecha_fin,
    'hora_salida', v_salida.hora_salida,
    'cantidad_personas', p_cantidad_personas,
    'titular_nombre', v_titular_nombre,
    'titular_cedula', v_titular_cedula,
    'titular_telefono', v_titular_telefono,
    'precio_unitario_usd', v_precio_unitario,
    'total_usd', v_total_usd,
    'total_bs', v_total_bs,
    'tasa_bcv', v_tasa,
    'tasa_bcv_fecha', v_tasa_fecha,
    'cobro', jsonb_build_object(
      'moneda', v_moneda,
      'esperado', v_esperado,
      'recibido', v_recibido,
      'vuelto', GREATEST(v_recibido - v_esperado, 0),
      'total_usd', v_total_usd,
      'total_bs', v_total_bs,
      'tasa', v_tasa,
      'tasa_fecha', v_tasa_fecha
    ),
    'pago_id', v_pago_id,
    'repetido', false
  );
END $$;

COMMENT ON FUNCTION public.fn_vender_paquete_panel(
  uuid, integer, text, text, text, jsonb, text, text, uuid, text, numeric, text, date, text, text, text
) IS
  'Registra una venta directa de paquete turístico desde el panel (con cobro verificado, descuento atómico de cupos e idempotencia).';

REVOKE ALL ON FUNCTION public.fn_vender_paquete_panel(
  uuid, integer, text, text, text, jsonb, text, text, uuid, text, numeric, text, date, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_vender_paquete_panel(
  uuid, integer, text, text, text, jsonb, text, text, uuid, text, numeric, text, date, text, text, text
) TO authenticated;

-- 8.2 Cancelar una reserva de paquete desde el panel
CREATE OR REPLACE FUNCTION public.fn_cancelar_reserva_paquete_panel(
  p_reserva_id           uuid,
  p_motivo               text,
  p_porcentaje_reembolso numeric DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx             record;
  v_hoy             date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_motivo          text := left(btrim(coalesce(p_motivo, '')), 300);
  v_salida_id       uuid;
  v_rp              public.reservas_paquetes%ROWTYPE;
  v_monto_reembolso numeric(10,2);
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Debes indicar la reserva que deseas cancelar.');
  END IF;

  IF char_length(v_motivo) < 5 THEN
    PERFORM public._fallar(
      'EB_MOTIVO_REQUERIDO',
      'Escribe el motivo de la cancelación (al menos 5 caracteres).',
      '{"campo":"motivo"}'::jsonb
    );
  END IF;

  IF p_porcentaje_reembolso IS NULL OR p_porcentaje_reembolso < 0 OR p_porcentaje_reembolso > 100 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'El porcentaje de reembolso debe estar entre 0 y 100.',
      '{"campo":"porcentaje_reembolso"}'::jsonb
    );
  END IF;

  SELECT rp.salida_id INTO v_salida_id
    FROM public.reservas_paquetes rp
   WHERE rp.id = p_reserva_id
     AND rp.cooperativa_id = v_ctx.o_cooperativa_id;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu agencia.');
  END IF;

  -- Orden consistente de locks: primero salida, luego reserva.
  PERFORM 1
    FROM public.paquete_salidas ps
   WHERE ps.id = v_salida_id
   FOR UPDATE;

  SELECT * INTO v_rp
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
     AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu agencia.');
  END IF;

  IF v_rp.estado = 'CANCELADA'::public.estado_reserva_paquete THEN
    RETURN jsonb_build_object(
      'ok', true,
      'reserva_id', p_reserva_id,
      'estado', 'CANCELADA',
      'cupos_devueltos', 0,
      'monto_reembolso', coalesce(v_rp.monto_reembolso, 0),
      'ya_procesado', true
    );
  END IF;

  IF v_rp.estado NOT IN ('RESERVADA'::public.estado_reserva_paquete, 'PAGADA'::public.estado_reserva_paquete) THEN
    PERFORM public._fallar(
      'EB_ESTADO_CAMBIO',
      'Solo puedes cancelar reservas pendientes o pagadas.'
    );
  END IF;

  IF v_rp.estado = 'PAGADA'::public.estado_reserva_paquete THEN
    v_monto_reembolso := round(v_rp.total_usd * p_porcentaje_reembolso / 100.0, 2);
  ELSE
    v_monto_reembolso := NULL;
  END IF;

  UPDATE public.reservas_paquetes
     SET estado             = 'CANCELADA',
         reserva_expira_at  = NULL,
         cancelada_at       = now(),
         motivo_cancelacion = CASE
           WHEN v_motivo LIKE 'Cancelada por la agencia:%' THEN v_motivo
           ELSE left('Cancelada por la agencia: ' || v_motivo, 300)
         END,
         monto_reembolso    = v_monto_reembolso,
         updated_at         = now()
   WHERE id = p_reserva_id;

  UPDATE public.paquete_salidas
     SET cupos_disponibles = least(cupos_totales, cupos_disponibles + v_rp.cantidad_personas),
         estado = CASE
           WHEN estado = 'LLENA' AND fecha_inicio >= v_hoy THEN 'DISPONIBLE'::public.estado_salida_paquete
           ELSE estado
         END,
         updated_at = now()
   WHERE id = v_salida_id;

  IF v_rp.comprador_id IS NOT NULL THEN
    PERFORM public._notificar_usuario(
      v_rp.comprador_id,
      'RESERVA_PAQUETE_CANCELADA',
      'Tu reserva fue cancelada',
      CASE WHEN coalesce(v_monto_reembolso, 0) > 0 THEN
        format('La agencia canceló tu reserva %s: %s. Te corresponde un reembolso de USD %s.',
               v_rp.codigo_reserva, v_motivo,
               replace(to_char(v_monto_reembolso, 'FM999999990.00'), '.', ','))
      ELSE
        format('La agencia canceló tu reserva %s: %s.', v_rp.codigo_reserva, v_motivo)
      END,
      'paquete',
      v_rp.id
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'reserva_id', p_reserva_id,
    'estado', 'CANCELADA',
    'cupos_devueltos', v_rp.cantidad_personas,
    'monto_reembolso', coalesce(v_monto_reembolso, 0),
    'ya_procesado', false
  );
END $$;

COMMENT ON FUNCTION public.fn_cancelar_reserva_paquete_panel(uuid, text, numeric) IS
  'Cancela una reserva de paquete (RESERVADA o PAGADA), devuelve cupos a la salida, calcula reembolso si era PAGADA y notifica al comprador.';

REVOKE ALL ON FUNCTION public.fn_cancelar_reserva_paquete_panel(uuid, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cancelar_reserva_paquete_panel(uuid, text, numeric) TO authenticated;

-- 8.3 Marcar reserva de paquete como completada
CREATE OR REPLACE FUNCTION public.fn_marcar_reserva_paquete_completada(p_reserva_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx record;
  v_rp  public.reservas_paquetes%ROWTYPE;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar('EB_DATOS_INVALIDOS', 'Debes indicar la reserva que deseas completar.');
  END IF;

  SELECT * INTO v_rp
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
     AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu agencia.');
  END IF;

  IF v_rp.estado = 'COMPLETADA'::public.estado_reserva_paquete THEN
    RETURN jsonb_build_object(
      'ok', true,
      'reserva_id', p_reserva_id,
      'estado', 'COMPLETADA',
      'ya_procesado', true
    );
  END IF;

  IF v_rp.estado <> 'PAGADA'::public.estado_reserva_paquete THEN
    PERFORM public._fallar(
      'EB_ESTADO_CAMBIO',
      'Solo puedes marcar como completada una reserva que esté pagada.'
    );
  END IF;

  UPDATE public.reservas_paquetes
     SET estado     = 'COMPLETADA',
         updated_at = now()
   WHERE id = p_reserva_id;

  RETURN jsonb_build_object(
    'ok', true,
    'reserva_id', p_reserva_id,
    'estado', 'COMPLETADA',
    'ya_procesado', false
  );
END $$;

COMMENT ON FUNCTION public.fn_marcar_reserva_paquete_completada(uuid) IS
  'Marca una reserva de paquete PAGADA como COMPLETADA (check-in / experiencia realizada).';

REVOKE ALL ON FUNCTION public.fn_marcar_reserva_paquete_completada(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_marcar_reserva_paquete_completada(uuid) TO authenticated;

-- 8.4 Actualizar fn_cancelar_salida_paquete (cancela reservas activas, genera reembolsos 100 % y notifica)
CREATE OR REPLACE FUNCTION public.fn_cancelar_salida_paquete(
  p_salida_id uuid,
  p_motivo    text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctx              record;
  v_actual           public.paquete_salidas%ROWTYPE;
  v_paquete_titulo   text;
  v_motivo           text := left(btrim(coalesce(p_motivo, '')), 300);
  v_motivo_reserva   text;
  v_canceladas       integer := 0;
  v_reembolsos       integer := 0;
  v_total_reembolso  numeric(10,2) := 0;
  v_cupos_devueltos  integer := 0;
  r                  record;
BEGIN
  SELECT * INTO v_ctx FROM public._contexto_staff();
  IF v_ctx.o_rol <> 'admin_cooperativa' THEN
    PERFORM public._fallar(
      'EB_SIN_PERMISO',
      'Solo el administrador de la agencia puede cancelar salidas.'
    );
  END IF;
  PERFORM public._exigir_modulo(v_ctx.o_cooperativa_id, 'paquetes_turisticos');

  IF p_salida_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar la salida que deseas cancelar.',
      '{"campo":"salida_id"}'::jsonb
    );
  END IF;

  SELECT * INTO v_actual
    FROM public.paquete_salidas
   WHERE id = p_salida_id
     AND cooperativa_id = v_ctx.o_cooperativa_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta salida en tu agencia.');
  END IF;

  IF v_actual.estado = 'CANCELADA'::public.estado_salida_paquete THEN
    RETURN jsonb_build_object(
      'ok', true,
      'salida_id', p_salida_id,
      'paquete_id', v_actual.paquete_id,
      'estado', 'CANCELADA',
      'reservas_canceladas', 0,
      'reembolsos_generados', 0,
      'total_reembolso_usd', 0,
      'ya_procesado', true
    );
  END IF;

  IF v_actual.estado = 'COMPLETADA'::public.estado_salida_paquete THEN
    PERFORM public._fallar(
      'EB_ESTADO_CAMBIO',
      'No puedes cancelar una salida que ya fue completada.'
    );
  END IF;

  IF char_length(v_motivo) < 5 THEN
    PERFORM public._fallar(
      'EB_MOTIVO_REQUERIDO',
      'Escribe el motivo de la cancelación (al menos 5 caracteres).',
      '{"campo":"motivo"}'::jsonb
    );
  END IF;

  SELECT pq.titulo INTO v_paquete_titulo
    FROM public.paquetes pq
   WHERE pq.id = v_actual.paquete_id;

  v_motivo_reserva := left('Salida cancelada por la agencia: ' || v_motivo, 300);

  -- Bloqueo en orden consistente (paquete_salidas ya bloqueado -> reservas_paquetes por id).
  FOR r IN
    SELECT rp.id, rp.codigo_reserva, rp.comprador_id, rp.estado, rp.total_usd, rp.cantidad_personas
      FROM public.reservas_paquetes rp
     WHERE rp.salida_id = p_salida_id
       AND rp.estado IN ('RESERVADA'::public.estado_reserva_paquete, 'PAGADA'::public.estado_reserva_paquete)
     ORDER BY rp.id
     FOR UPDATE
  LOOP
    UPDATE public.reservas_paquetes
       SET estado             = 'CANCELADA',
           reserva_expira_at  = NULL,
           cancelada_at       = now(),
           motivo_cancelacion = v_motivo_reserva,
           monto_reembolso    = CASE WHEN r.estado = 'PAGADA'::public.estado_reserva_paquete THEN r.total_usd ELSE NULL END,
           updated_at         = now()
     WHERE id = r.id;

    v_canceladas := v_canceladas + 1;
    v_cupos_devueltos := v_cupos_devueltos + r.cantidad_personas;

    IF r.estado = 'PAGADA'::public.estado_reserva_paquete THEN
      v_reembolsos := v_reembolsos + 1;
      v_total_reembolso := v_total_reembolso + r.total_usd;
    END IF;

    IF r.comprador_id IS NOT NULL THEN
      PERFORM public._notificar_usuario(
        r.comprador_id,
        'SALIDA_PAQUETE_CANCELADA',
        'Tu salida fue cancelada',
        CASE WHEN r.estado = 'PAGADA'::public.estado_reserva_paquete THEN
          format('La agencia canceló la salida de %s del %s (reserva %s): %s. Te corresponde un reembolso del 100 %% (USD %s).',
                 coalesce(v_paquete_titulo, 'tu paquete'),
                 to_char(v_actual.fecha_inicio, 'DD/MM/YYYY'),
                 r.codigo_reserva,
                 v_motivo,
                 replace(to_char(r.total_usd, 'FM999999990.00'), '.', ','))
        ELSE
          format('La agencia canceló la salida de %s del %s (reserva %s): %s. Tu reserva quedó anulada; no tienes que pagar nada.',
                 coalesce(v_paquete_titulo, 'tu paquete'),
                 to_char(v_actual.fecha_inicio, 'DD/MM/YYYY'),
                 r.codigo_reserva,
                 v_motivo)
        END,
        'paquete',
        r.id
      );
    END IF;
  END LOOP;

  UPDATE public.paquete_salidas
     SET estado             = 'CANCELADA',
         motivo_cancelacion = v_motivo,
         cupos_disponibles  = least(cupos_totales, cupos_disponibles + v_cupos_devueltos),
         updated_at         = now()
   WHERE id = p_salida_id;

  RETURN jsonb_build_object(
    'ok', true,
    'salida_id', p_salida_id,
    'paquete_id', v_actual.paquete_id,
    'estado', 'CANCELADA',
    'reservas_canceladas', v_canceladas,
    'reembolsos_generados', v_reembolsos,
    'total_reembolso_usd', v_total_reembolso
  );
END $$;

COMMENT ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) IS
  'Cancela una salida programada, cancela sus reservas RESERVADA/PAGADA, genera reembolso 100 % para las PAGADA y notifica a los compradores.';

REVOKE ALL ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cancelar_salida_paquete(uuid, text) TO authenticated;

-- ─── 9. Comprobaciones de privilegios e integridad ───────────────────────────
DO $$
DECLARE
  v_rol  text;
  v_rpc  text;
  v_rpcs constant text[] := ARRAY[
    'public.registrar_opinion_compra(text, uuid, text, text)',
    'public.fn_aprobar_pago(uuid)',
    'public.fn_rechazar_pago(uuid, text)',
    'public.fn_pagos_por_verificar(text, uuid)',
    'public.fn_pagos_conciliacion(date, text)',
    'public.fn_bandeja_cooperativa()',
    'public.fn_reembolsos_paquetes(text)',
    'public.fn_registrar_reembolso_paquete(uuid, text, text, text)',
    'public.fn_vender_paquete_panel(uuid, integer, text, text, text, jsonb, text, text, uuid, text, numeric, text, date, text, text, text)',
    'public.fn_cancelar_reserva_paquete_panel(uuid, text, numeric)',
    'public.fn_marcar_reserva_paquete_completada(uuid)',
    'public.fn_cancelar_salida_paquete(uuid, text)'
  ];
BEGIN
  -- 1) public.reservas_paquetes: solo SELECT para authenticated; sin acceso para anon; sin escrituras directas.
  IF has_table_privilege('anon', 'public.reservas_paquetes', 'SELECT')
     OR has_table_privilege('anon', 'public.reservas_paquetes', 'INSERT')
     OR has_table_privilege('anon', 'public.reservas_paquetes', 'UPDATE')
     OR has_table_privilege('anon', 'public.reservas_paquetes', 'DELETE') THEN
    RAISE EXCEPTION 'anon conserva privilegios sobre public.reservas_paquetes';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.reservas_paquetes', 'SELECT') THEN
    RAISE EXCEPTION 'authenticated no tiene SELECT sobre public.reservas_paquetes';
  END IF;
  IF has_table_privilege('authenticated', 'public.reservas_paquetes', 'INSERT')
     OR has_table_privilege('authenticated', 'public.reservas_paquetes', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.reservas_paquetes', 'DELETE')
     OR has_table_privilege('authenticated', 'public.reservas_paquetes', 'TRUNCATE') THEN
    RAISE EXCEPTION 'authenticated conserva privilegios de escritura directa sobre public.reservas_paquetes';
  END IF;

  -- 2) Helper interno inaccesible desde PostgREST.
  FOREACH v_rol IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_function_privilege(v_rol::name, 'public._generar_codigo_reserva_paquete()', 'EXECUTE') THEN
      RAISE EXCEPTION '% puede ejecutar helper interno _generar_codigo_reserva_paquete', v_rol;
    END IF;
  END LOOP;

  -- 3) RPCs solo para authenticated (nunca anon).
  FOREACH v_rpc IN ARRAY v_rpcs LOOP
    IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon puede ejecutar %', v_rpc;
    END IF;
    IF NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated no puede ejecutar %', v_rpc;
    END IF;
  END LOOP;

  -- 4) Constraints actualizados presentes.
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'check_pago_referencia'
       AND conrelid = 'public.pagos'::regclass
  ) THEN
    RAISE EXCEPTION 'Falta constraint check_pago_referencia en public.pagos';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'opiniones_compra_tipo_check'
       AND conrelid = 'public.opiniones_compra'::regclass
  ) THEN
    RAISE EXCEPTION 'Falta constraint opiniones_compra_tipo_check en public.opiniones_compra';
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
