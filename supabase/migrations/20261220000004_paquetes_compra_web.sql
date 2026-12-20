-- Compra Pública Web, Liberación/Cancelación por Pasajero, Expiración Automática y Push Panel de Paquetes.
--
--   1. public.fn_reservar_paquete_web: reserva atómica de cupos (30 min) para pasajero autenticado,
--      con validación de disponibilidad, módulo activo, tasa BCV vigente y descuento de cupos.
--   2. public.fn_checkout_paquete_web: reporte idempotente de pago digital (Pago Móvil, Transferencia
--      o Zelle) con validación de comprobante/capture, referencia única y limpieza de reserva_expira_at.
--   3. public.fn_liberar_reserva_paquete: liberación voluntaria de una reserva sin pago pendiente,
--      devolviendo cupos y reabriendo la salida si estaba LLENA.
--   4. public.fn_cancelar_reserva_paquete_pasajero: cancelación de reserva propia (RESERVADA sin pago
--      pendiente, o PAGADA antes del día de la salida con reembolso del 95 %).
--   5. public.fn_expirar_reservas_paquetes + cron 'expirar_reservas_paquetes' cada 5 min: expira
--      reservas vencidas sin pago pendiente devolviendo cupos en orden determinístico de locks.
--   6. Actualización de public.fn_tomar_push_panel: soporte para pagos con reserva_paquete_id.
--   7. Permisos estrictos y comprobaciones finales de integridad.
--
-- Re-ejecutable e idempotente.
BEGIN;

-- ─── 1. Reservar paquete desde la web pública ────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_reservar_paquete_web(
  p_salida_id         uuid,
  p_cantidad_personas integer,
  p_titular_nombre    text,
  p_titular_cedula    text,
  p_titular_telefono  text,
  p_acompanantes      jsonb DEFAULT '[]'::jsonb,
  p_notas             text  DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid              uuid := public._uid_usuario();
  v_now              timestamptz := now();
  v_hoy              date := (v_now AT TIME ZONE 'America/Caracas')::date;
  v_expira           timestamptz := v_now + interval '30 minutes';
  v_titular_nombre   text;
  v_titular_cedula   text;
  v_titular_telefono text;
  v_acompanantes     jsonb;
  v_notas            text;
  v_salida           public.paquete_salidas%ROWTYPE;
  v_info             record;
  v_tasa             numeric;
  v_tasa_fecha       date;
  v_nuevos_cupos     integer;
  v_precio_unitario  numeric(10,2);
  v_total_usd        numeric(10,2);
  v_total_bs         numeric(16,2);
  v_codigo           text;
  v_reserva_id       uuid;
BEGIN
  IF p_salida_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes elegir una fecha de salida para reservar.',
      '{"campo":"salida_id"}'::jsonb
    );
  END IF;

  IF p_cantidad_personas IS NULL OR p_cantidad_personas < 1 OR p_cantidad_personas > 20 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Elige entre 1 y 20 personas para tu reserva.',
      '{"campo":"cantidad_personas"}'::jsonb
    );
  END IF;

  v_titular_nombre := btrim(coalesce(p_titular_nombre, ''));
  IF char_length(v_titular_nombre) < 3 OR char_length(v_titular_nombre) > 120 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe el nombre completo del titular (entre 3 y 120 caracteres).',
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

  IF public.normalizar_telefono(p_titular_telefono) IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Escribe un teléfono válido de Venezuela para el titular.',
      '{"campo":"titular_telefono"}'::jsonb
    );
  END IF;
  v_titular_telefono := btrim(p_titular_telefono);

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
      'Hay más acompañantes que cupos adicionales en tu reserva.',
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

  -- Bloqueo de la salida antes de leer paquete y cooperativa.
  SELECT * INTO v_salida
    FROM public.paquete_salidas
   WHERE id = p_salida_id
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar(
      'EB_SALIDA_NO_DISPONIBLE',
      'Esta fecha ya no está disponible para reservar. Elige otra salida.'
    );
  END IF;

  SELECT pq.id AS paquete_id,
         pq.titulo AS paquete_titulo,
         pq.precio_usd AS precio_base_usd,
         pq.estado AS paquete_estado,
         c.estado AS coop_estado,
         c.modulos AS coop_modulos
    INTO v_info
    FROM public.paquetes pq
    JOIN public.cooperativas c ON c.id = pq.cooperativa_id
   WHERE pq.id = v_salida.paquete_id
     AND pq.cooperativa_id = v_salida.cooperativa_id;

  IF NOT FOUND
     OR v_info.paquete_estado <> 'PUBLICADO'::public.estado_paquete
     OR v_info.coop_estado <> 'ACTIVA'
     OR NOT ('paquetes_turisticos' = ANY(v_info.coop_modulos))
     OR v_salida.estado <> 'DISPONIBLE'::public.estado_salida_paquete
     OR v_salida.fecha_inicio < v_hoy THEN
    PERFORM public._fallar(
      'EB_SALIDA_NO_DISPONIBLE',
      'Esta fecha ya no está disponible para reservar. Elige otra salida.'
    );
  END IF;

  IF v_salida.cupos_disponibles < p_cantidad_personas THEN
    PERFORM public._fallar(
      'EB_SIN_CUPOS',
      format(
        'Solo quedan %s %s disponibles para esta fecha.',
        v_salida.cupos_disponibles,
        CASE WHEN v_salida.cupos_disponibles = 1 THEN 'cupo' ELSE 'cupos' END
      ),
      jsonb_build_object('disponibles', v_salida.cupos_disponibles)
    );
  END IF;

  SELECT o_tasa, o_fecha INTO v_tasa, v_tasa_fecha FROM public._tasa_para_cobro();

  v_nuevos_cupos := v_salida.cupos_disponibles - p_cantidad_personas;
  UPDATE public.paquete_salidas
     SET cupos_disponibles = v_nuevos_cupos,
         estado = CASE
           WHEN v_nuevos_cupos = 0 THEN 'LLENA'::public.estado_salida_paquete
           ELSE estado
         END,
         updated_at = v_now
   WHERE id = p_salida_id;

  v_precio_unitario := round(coalesce(v_salida.precio_override_usd, v_info.precio_base_usd), 2);
  v_total_usd       := round(v_precio_unitario * p_cantidad_personas, 2);
  v_total_bs        := round(v_total_usd * v_tasa, 2);
  v_codigo          := public._generar_codigo_reserva_paquete();

  INSERT INTO public.reservas_paquetes (
    codigo_reserva, cooperativa_id, paquete_id, salida_id, comprador_id,
    cantidad_personas, precio_unitario_usd, total_usd,
    titular_nombre, titular_cedula, titular_telefono,
    acompanantes, notas, estado, canal, reserva_expira_at, creado_por
  )
  VALUES (
    v_codigo, v_salida.cooperativa_id, v_salida.paquete_id, p_salida_id, v_uid,
    p_cantidad_personas, v_precio_unitario, v_total_usd,
    v_titular_nombre, v_titular_cedula, v_titular_telefono,
    v_acompanantes, v_notas, 'RESERVADA', 'WEB', v_expira, v_uid
  )
  RETURNING id INTO v_reserva_id;

  RETURN jsonb_build_object(
    'reserva_id', v_reserva_id,
    'codigo_reserva', v_codigo,
    'paquete_id', v_salida.paquete_id,
    'paquete_titulo', v_info.paquete_titulo,
    'salida_id', p_salida_id,
    'cooperativa_id', v_salida.cooperativa_id,
    'fecha_inicio', v_salida.fecha_inicio,
    'fecha_fin', v_salida.fecha_fin,
    'hora_salida', v_salida.hora_salida,
    'cantidad_personas', p_cantidad_personas,
    'precio_unitario_usd', v_precio_unitario,
    'total_usd', v_total_usd,
    'total_bs', v_total_bs,
    'tasa_bcv', v_tasa,
    'tasa_bcv_fecha', v_tasa_fecha,
    'reserva_expira_at', v_expira,
    'server_now', v_now
  );
END $$;

COMMENT ON FUNCTION public.fn_reservar_paquete_web(uuid, integer, text, text, text, jsonb, text) IS
  'Aparta cupos de una salida de paquete turístico por 30 minutos para el pasajero autenticado desde la web pública.';

-- ─── 2. Reportar pago digital de reserva de paquete desde la web ─────────────
CREATE OR REPLACE FUNCTION public.fn_checkout_paquete_web(
  p_reserva_id        uuid,
  p_metodo_pago_id    uuid,
  p_numero_referencia text,
  p_fecha_transaccion date,
  p_banco_emisor      text,
  p_monto_declarado   numeric,
  p_idempotency_key   text,
  p_comprobante_path  text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid         uuid := public._uid_usuario();
  v_res         public.reservas_paquetes%ROWTYPE;
  v_prev        record;
  v_metodo_tipo public.tipo_metodo_pago;
  v_ref         text;
  v_capture     text;
  v_tasa        numeric;
  v_tasa_fecha  date;
  v_moneda      text;
  v_total_bs    numeric(16,2);
  v_esperado    numeric;
  v_pago_id     uuid;
BEGIN
  IF coalesce(length(p_idempotency_key), 0) < 8 THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Falta la clave de la operación. Recarga la página e intenta de nuevo.'
    );
  END IF;

  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar la reserva que deseas pagar.',
      '{"campo":"reserva_id"}'::jsonb
    );
  END IF;

  -- Lock de la reserva antes de consultar idempotencia para serializar doble toque simultáneo.
  SELECT * INTO v_res
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
   FOR UPDATE;

  IF NOT FOUND OR v_res.comprador_id IS DISTINCT FROM v_uid THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu cuenta.');
  END IF;

  SELECT p.id, p.monto, p.monto_bs, p.tasa_bcv, p.tasa_bcv_fecha, p.moneda
    INTO v_prev
    FROM public.pagos p
   WHERE p.pagador_id = v_uid
     AND p.idempotency_key = p_idempotency_key
     AND p.reserva_paquete_id = p_reserva_id
   LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'reserva_id', v_res.id,
      'codigo_reserva', v_res.codigo_reserva,
      'pago_id', v_prev.id,
      'estado', 'PAGO_EN_VERIFICACION',
      'total_usd', v_prev.monto,
      'total_bs', v_prev.monto_bs,
      'tasa_bcv', v_prev.tasa_bcv,
      'tasa_bcv_fecha', v_prev.tasa_bcv_fecha,
      'moneda', v_prev.moneda,
      'repetido', true
    );
  END IF;

  IF v_res.estado = 'EXPIRADA'::public.estado_reserva_paquete THEN
    PERFORM public._fallar(
      'EB_RESERVA_VENCIDA',
      'Tu reserva venció y los cupos se liberaron. Vuelve a elegir la fecha.'
    );
  END IF;

  IF v_res.estado = 'PAGADA'::public.estado_reserva_paquete THEN
    PERFORM public._fallar('EB_PAGO_YA_REGISTRADO', 'Esta reserva ya está pagada.');
  END IF;

  IF v_res.estado <> 'RESERVADA'::public.estado_reserva_paquete THEN
    PERFORM public._fallar(
      'EB_ESTADO_CAMBIO',
      'Esta reserva ya no está pendiente de pago. Actualiza la pantalla.'
    );
  END IF;

  IF v_res.reserva_expira_at IS NOT NULL AND v_res.reserva_expira_at <= now() THEN
    PERFORM public._fallar(
      'EB_RESERVA_VENCIDA',
      'El tiempo para pagar esta reserva se agotó. Vuelve a reservar tus cupos.'
    );
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pagos p
     WHERE p.reserva_paquete_id = p_reserva_id
       AND p.estado_verificacion IN ('PENDIENTE', 'APROBADO')
  ) THEN
    PERFORM public._fallar(
      'EB_PAGO_YA_REGISTRADO',
      'Ya registraste un pago para esta reserva. Espera a que la agencia lo verifique.'
    );
  END IF;

  SELECT m.tipo INTO v_metodo_tipo
    FROM public.metodos_pago_cooperativa m
   WHERE m.id = p_metodo_pago_id
     AND m.cooperativa_id = v_res.cooperativa_id
     AND m.activo;

  IF v_metodo_tipo IS NULL
     OR v_metodo_tipo NOT IN (
       'PAGO_MOVIL'::public.tipo_metodo_pago,
       'TRANSFERENCIA_BANCARIA'::public.tipo_metodo_pago,
       'ZELLE'::public.tipo_metodo_pago
     ) THEN
    PERFORM public._fallar(
      'EB_METODO_INVALIDO',
      'Elige una forma de pago digital activa de la agencia.',
      '{"campo":"metodo_pago_id"}'::jsonb
    );
  END IF;

  v_ref     := public._validar_comprobante(v_metodo_tipo, p_numero_referencia, p_banco_emisor, p_fecha_transaccion);
  v_capture := public._validar_capture(v_metodo_tipo, v_uid, p_comprobante_path);

  SELECT o_tasa, o_fecha INTO v_tasa, v_tasa_fecha FROM public._tasa_para_cobro();
  v_moneda   := CASE WHEN v_metodo_tipo = 'ZELLE'::public.tipo_metodo_pago THEN 'USD' ELSE 'VES' END;
  v_total_bs := round(v_res.total_usd * v_tasa, 2);
  v_esperado := CASE WHEN v_moneda = 'USD' THEN v_res.total_usd ELSE v_total_bs END;

  IF p_monto_declarado IS NULL OR p_monto_declarado <= 0 OR p_monto_declarado > v_esperado * 10 THEN
    PERFORM public._fallar('EB_DATOS_PAGO_INVALIDOS', 'Revisa el monto que pagaste.', '{"campo":"monto"}'::jsonb);
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pagos p
     WHERE p.cooperativa_id = v_res.cooperativa_id
       AND p.numero_referencia = v_ref
       AND p.tipo_pago = 'DIGITAL'
       AND p.rechazado_at IS NULL
       AND p.metodo_tipo IS DISTINCT FROM 'PUNTO_DE_VENTA'
  ) THEN
    PERFORM public._fallar(
      'EB_REFERENCIA_REPETIDA',
      'Esa referencia ya fue registrada en otro pago. Revisa el número de tu comprobante.',
      '{"campo":"referencia"}'::jsonb
    );
  END IF;

  BEGIN
    INSERT INTO public.pagos (
      reserva_paquete_id, pagador_id, cooperativa_id, metodo_pago_id, metodo_tipo,
      tipo_pago, monto, monto_bs, tasa_bcv, tasa_bcv_fecha, moneda, monto_declarado,
      numero_referencia, fecha_transaccion, banco_emisor, comprobante_path,
      idempotency_key, verificado
    )
    VALUES (
      p_reserva_id, v_uid, v_res.cooperativa_id, p_metodo_pago_id, v_metodo_tipo,
      'DIGITAL', v_res.total_usd, v_total_bs, v_tasa, v_tasa_fecha, v_moneda, round(p_monto_declarado, 2),
      v_ref, p_fecha_transaccion,
      CASE WHEN v_metodo_tipo = 'ZELLE'::public.tipo_metodo_pago THEN 'Zelle' ELSE btrim(p_banco_emisor) END,
      v_capture, p_idempotency_key, false
    )
    RETURNING id INTO v_pago_id;
  EXCEPTION WHEN unique_violation THEN
    PERFORM public._fallar(
      'EB_PAGO_YA_REGISTRADO',
      'Ya hay un pago registrado para esta reserva o con esta misma clave. Actualiza la pantalla.'
    );
  END;

  UPDATE public.reservas_paquetes
     SET pago_id           = v_pago_id,
         reserva_expira_at = NULL,
         updated_at        = now()
   WHERE id = p_reserva_id;

  RETURN jsonb_build_object(
    'reserva_id', v_res.id,
    'codigo_reserva', v_res.codigo_reserva,
    'pago_id', v_pago_id,
    'estado', 'PAGO_EN_VERIFICACION',
    'total_usd', v_res.total_usd,
    'total_bs', v_total_bs,
    'tasa_bcv', v_tasa,
    'tasa_bcv_fecha', v_tasa_fecha,
    'moneda', v_moneda,
    'repetido', false
  );
END $$;

COMMENT ON FUNCTION public.fn_checkout_paquete_web(uuid, uuid, text, date, text, numeric, text, text) IS
  'Registra de forma idempotente el pago digital de una reserva web de paquete turístico y detiene su expiración.';

-- ─── 3. Liberar reserva de paquete antes del pago ────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_liberar_reserva_paquete(p_reserva_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid          uuid := public._uid_usuario();
  v_hoy          date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_salida_id    uuid;
  v_comprador_id uuid;
  v_res          public.reservas_paquetes%ROWTYPE;
BEGIN
  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar la reserva que deseas liberar.',
      '{"campo":"reserva_id"}'::jsonb
    );
  END IF;

  SELECT rp.salida_id, rp.comprador_id
    INTO v_salida_id, v_comprador_id
    FROM public.reservas_paquetes rp
   WHERE rp.id = p_reserva_id;

  IF NOT FOUND OR v_comprador_id IS DISTINCT FROM v_uid THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu cuenta.');
  END IF;

  -- Orden consistente de candados: primero paquete_salidas FOR UPDATE, luego reservas_paquetes FOR UPDATE.
  PERFORM 1
    FROM public.paquete_salidas ps
   WHERE ps.id = v_salida_id
   FOR UPDATE;

  SELECT * INTO v_res
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
     AND comprador_id = v_uid
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu cuenta.');
  END IF;

  IF v_res.estado <> 'RESERVADA'::public.estado_reserva_paquete THEN
    RETURN jsonb_build_object(
      'ok', true,
      'liberada', false,
      'cupos_liberados', 0
    );
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.pagos p
     WHERE p.reserva_paquete_id = p_reserva_id
       AND p.estado_verificacion = 'PENDIENTE'
  ) THEN
    PERFORM public._fallar(
      'EB_PAGO_EN_VERIFICACION',
      'Tu pago está en verificación. Espera la respuesta de la agencia o contáctala para cancelar.'
    );
  END IF;

  UPDATE public.reservas_paquetes
     SET estado             = 'CANCELADA',
         reserva_expira_at  = NULL,
         cancelada_at       = now(),
         motivo_cancelacion = 'Liberada por el pasajero antes del pago.',
         updated_at         = now()
   WHERE id = p_reserva_id;

  UPDATE public.paquete_salidas
     SET cupos_disponibles = least(cupos_totales, cupos_disponibles + v_res.cantidad_personas),
         estado = CASE
           WHEN estado = 'LLENA'::public.estado_salida_paquete AND fecha_inicio >= v_hoy
             THEN 'DISPONIBLE'::public.estado_salida_paquete
           ELSE estado
         END,
         updated_at = now()
   WHERE id = v_salida_id;

  RETURN jsonb_build_object(
    'ok', true,
    'liberada', true,
    'cupos_liberados', v_res.cantidad_personas
  );
END $$;

COMMENT ON FUNCTION public.fn_liberar_reserva_paquete(uuid) IS
  'Libera una reserva web de paquete turístico en estado RESERVADA (sin pago pendiente) y devuelve los cupos a la salida.';

-- ─── 4. Cancelar reserva de paquete por el pasajero ──────────────────────────
CREATE OR REPLACE FUNCTION public.fn_cancelar_reserva_paquete_pasajero(
  p_reserva_id uuid,
  p_motivo     text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid          uuid := public._uid_usuario();
  v_hoy          date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_salida_id    uuid;
  v_comprador_id uuid;
  v_salida       public.paquete_salidas%ROWTYPE;
  v_res          public.reservas_paquetes%ROWTYPE;
  v_motivo       text;
  v_reembolso    numeric(10,2);
BEGIN
  IF p_reserva_id IS NULL THEN
    PERFORM public._fallar(
      'EB_DATOS_INVALIDOS',
      'Debes indicar la reserva que deseas cancelar.',
      '{"campo":"reserva_id"}'::jsonb
    );
  END IF;

  SELECT rp.salida_id, rp.comprador_id
    INTO v_salida_id, v_comprador_id
    FROM public.reservas_paquetes rp
   WHERE rp.id = p_reserva_id;

  IF NOT FOUND OR v_comprador_id IS DISTINCT FROM v_uid THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu cuenta.');
  END IF;

  -- Orden consistente de candados: primero paquete_salidas FOR UPDATE, luego reservas_paquetes FOR UPDATE.
  SELECT * INTO v_salida
    FROM public.paquete_salidas ps
   WHERE ps.id = v_salida_id
   FOR UPDATE;

  SELECT * INTO v_res
    FROM public.reservas_paquetes
   WHERE id = p_reserva_id
     AND comprador_id = v_uid
   FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public._fallar('EB_NO_ENCONTRADO', 'No encontramos esta reserva en tu cuenta.');
  END IF;

  IF v_res.estado = 'RESERVADA'::public.estado_reserva_paquete THEN
    IF EXISTS (
      SELECT 1
        FROM public.pagos p
       WHERE p.reserva_paquete_id = p_reserva_id
         AND p.estado_verificacion = 'PENDIENTE'
    ) THEN
      PERFORM public._fallar(
        'EB_PAGO_EN_VERIFICACION',
        'Tu pago está en verificación. Espera la respuesta de la agencia o contáctala para cancelar.'
      );
    END IF;

    v_reembolso := NULL;
    v_motivo    := coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 300), ''), 'Reserva cancelada por el pasajero.');
  ELSIF v_res.estado = 'PAGADA'::public.estado_reserva_paquete THEN
    IF v_salida.fecha_inicio <= v_hoy THEN
      PERFORM public._fallar(
        'EB_RESERVA_NO_CANCELABLE',
        'Solo puedes cancelar antes del día de la salida. Contacta a la agencia.'
      );
    END IF;

    v_reembolso := round(v_res.total_usd * 0.95, 2);
    v_motivo    := coalesce(nullif(left(btrim(coalesce(p_motivo, '')), 300), ''), 'Cancelada por el pasajero.');
  ELSE
    PERFORM public._fallar(
      'EB_RESERVA_NO_CANCELABLE',
      'Esta reserva ya no se puede cancelar. Actualiza la pantalla.'
    );
  END IF;

  UPDATE public.reservas_paquetes
     SET estado             = 'CANCELADA',
         reserva_expira_at  = NULL,
         cancelada_at       = now(),
         motivo_cancelacion = v_motivo,
         monto_reembolso    = v_reembolso,
         updated_at         = now()
   WHERE id = p_reserva_id;

  UPDATE public.paquete_salidas
     SET cupos_disponibles = least(cupos_totales, cupos_disponibles + v_res.cantidad_personas),
         estado = CASE
           WHEN estado = 'LLENA'::public.estado_salida_paquete AND fecha_inicio >= v_hoy
             THEN 'DISPONIBLE'::public.estado_salida_paquete
           ELSE estado
         END,
         updated_at = now()
   WHERE id = v_salida_id;

  RETURN jsonb_build_object(
    'ok', true,
    'reserva_id', p_reserva_id,
    'monto_reembolso', v_reembolso,
    'cupos_liberados', v_res.cantidad_personas
  );
END $$;

COMMENT ON FUNCTION public.fn_cancelar_reserva_paquete_pasajero(uuid, text) IS
  'Cancela una reserva propia del pasajero (RESERVADA sin pago pendiente, o PAGADA antes del día de salida con reembolso del 95 %) y devuelve cupos.';

-- ─── 5. Expiración automática de reservas vencidas + pg_cron ─────────────────
CREATE OR REPLACE FUNCTION public.fn_expirar_reservas_paquetes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hoy       date := (now() AT TIME ZONE 'America/Caracas')::date;
  v_ids       uuid[];
  v_salidas   uuid[];
  v_expiradas integer := 0;
BEGIN
  SELECT array_agg(x.id), array_agg(DISTINCT x.salida_id)
    INTO v_ids, v_salidas
    FROM (
      SELECT rp.id, rp.salida_id
        FROM public.reservas_paquetes rp
       WHERE rp.estado = 'RESERVADA'::public.estado_reserva_paquete
         AND rp.reserva_expira_at IS NOT NULL
         AND rp.reserva_expira_at < now()
         AND NOT EXISTS (
           SELECT 1
             FROM public.pagos p
            WHERE p.reserva_paquete_id = rp.id
              AND NOT p.verificado
              AND p.rechazado_at IS NULL
         )
       ORDER BY rp.reserva_expira_at ASC
       LIMIT 5000
    ) x;

  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;

  -- Orden determinístico de candados sobre paquete_salidas (por id) para evitar deadlocks.
  PERFORM 1
    FROM public.paquete_salidas ps
   WHERE ps.id = ANY (v_salidas)
   ORDER BY ps.id
   FOR UPDATE;

  -- Re-evaluamos condiciones tras tomar los candados: entre la lectura y el lock el pasajero pudo pagar o liberar.
  WITH expiradas AS (
    UPDATE public.reservas_paquetes rp
       SET estado            = 'EXPIRADA',
           reserva_expira_at = NULL,
           updated_at        = now()
     WHERE rp.id = ANY (v_ids)
       AND rp.estado = 'RESERVADA'::public.estado_reserva_paquete
       AND rp.reserva_expira_at IS NOT NULL
       AND rp.reserva_expira_at < now()
       AND NOT EXISTS (
         SELECT 1
           FROM public.pagos p
          WHERE p.reserva_paquete_id = rp.id
            AND NOT p.verificado
            AND p.rechazado_at IS NULL
       )
    RETURNING rp.salida_id, rp.cantidad_personas
  ),
  por_salida AS (
    SELECT e.salida_id,
           sum(e.cantidad_personas)::integer AS cupos,
           count(*)::integer AS n_reservas
      FROM expiradas e
     GROUP BY e.salida_id
  ),
  actualizadas AS (
    UPDATE public.paquete_salidas ps
       SET cupos_disponibles = least(ps.cupos_totales, ps.cupos_disponibles + ps_dev.cupos),
           estado = CASE
             WHEN ps.estado = 'LLENA'::public.estado_salida_paquete AND ps.fecha_inicio >= v_hoy
               THEN 'DISPONIBLE'::public.estado_salida_paquete
             ELSE ps.estado
           END,
           updated_at = now()
      FROM por_salida ps_dev
     WHERE ps.id = ps_dev.salida_id
    RETURNING ps_dev.n_reservas
  )
  SELECT coalesce(sum(a.n_reservas), 0)::integer
    INTO v_expiradas
    FROM actualizadas a;

  RETURN v_expiradas;
END $$;

COMMENT ON FUNCTION public.fn_expirar_reservas_paquetes() IS
  'Expira reservas de paquetes vencidas sin pago pendiente (lotes de hasta 5.000), devuelve cupos a las salidas y reabre LLENA a DISPONIBLE si son futuras. Solo service_role / pg_cron.';

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expirar_reservas_paquetes') THEN
      PERFORM cron.unschedule('expirar_reservas_paquetes');
    END IF;
    PERFORM cron.schedule(
      'expirar_reservas_paquetes',
      '*/5 * * * *',
      'SELECT public.fn_expirar_reservas_paquetes();'
    );
  END IF;
END $do$;

-- ─── 6. Actualizar fn_tomar_push_panel (soporte para reserva_paquete_id) ─────
-- Conserva exactamente la firma y columnas de retorno de 20261109000004_push_panel.sql.
CREATE OR REPLACE FUNCTION public.fn_tomar_push_panel(
  p_limite   integer DEFAULT 50,
  p_segundos integer DEFAULT 120
)
RETURNS TABLE (
  cola_id uuid, pago_id uuid, cooperativa_id uuid, intentos integer, creado_at timestamptz,
  pendiente boolean, tipo_recurso text, n_boletos integer, moneda text, monto numeric, cliente text,
  suscripciones jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH tomadas AS (
    UPDATE public.panel_push_cola c
       SET tomada_hasta = now() + make_interval(secs => greatest(coalesce(p_segundos, 120), 10)),
           intentos = c.intentos + 1
     WHERE c.id IN (SELECT q.id FROM public.panel_push_cola q
                     WHERE NOT q.procesado AND (q.tomada_hasta IS NULL OR q.tomada_hasta < now())
                     ORDER BY q.created_at
                     LIMIT greatest(1, least(coalesce(p_limite, 50), 200))
                       FOR UPDATE SKIP LOCKED)
    RETURNING c.*
  )
  SELECT t.id, t.pago_id, t.cooperativa_id, t.intentos, t.created_at,
         (NOT p.verificado AND p.rechazado_at IS NULL),
         CASE
           WHEN p.encomienda_id IS NOT NULL THEN 'encomienda'
           WHEN p.reserva_paquete_id IS NOT NULL THEN 'paquete'
           ELSE 'boleto'
         END,
         CASE
           WHEN p.encomienda_id IS NOT NULL THEN 0
           WHEN p.reserva_paquete_id IS NOT NULL THEN greatest(1, coalesce(rp.cantidad_personas, 1))
           ELSE greatest(1, (SELECT count(*)::integer FROM public.boletos b WHERE b.pago_id = p.id))
         END,
         p.moneda,
         CASE WHEN p.moneda = 'USD' THEN p.monto::numeric ELSE coalesce(p.monto_bs, p.monto::numeric) END,
         nullif(btrim(
           split_part(btrim(coalesce(nullif(btrim(pr.nombre_completo), ''), rp.titular_nombre, '')), ' ', 1)
           || coalesce(
                ' ' || nullif(upper(left(split_part(btrim(coalesce(nullif(btrim(pr.nombre_completo), ''), rp.titular_nombre, '')), ' ', 2), 1)), '') || '.',
                ''
              )
         ), ''),
         coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint,
                                                       'p256dh', s.p256dh, 'auth', s.auth))
                     FROM public.panel_push_suscripciones s
                     JOIN public.profiles e ON e.id = s.user_id
                    WHERE s.cooperativa_id = t.cooperativa_id
                      AND e.cooperativa_id = t.cooperativa_id
                      AND e.role IN ('taquillero', 'admin_cooperativa')
                      AND e.eliminada_at IS NULL
                      AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = e.id AND u.banned_until > now())),
                  '[]'::jsonb)
    FROM tomadas t
    JOIN public.pagos p ON p.id = t.pago_id
    LEFT JOIN public.profiles pr ON pr.id = p.pagador_id
    LEFT JOIN public.reservas_paquetes rp ON rp.id = p.reserva_paquete_id;
END $$;

COMMENT ON FUNCTION public.fn_tomar_push_panel(integer, integer) IS
  'Reclama avisos pendientes de panel_push_cola para la edge function push-panel, soportando pagos de boletos, encomiendas y paquetes turísticos.';

-- ─── 7. Permisos estrictos y comprobaciones finales ──────────────────────────
REVOKE ALL ON FUNCTION public.fn_reservar_paquete_web(uuid, integer, text, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_reservar_paquete_web(uuid, integer, text, text, text, jsonb, text) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_checkout_paquete_web(uuid, uuid, text, date, text, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_checkout_paquete_web(uuid, uuid, text, date, text, numeric, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_liberar_reserva_paquete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_liberar_reserva_paquete(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_cancelar_reserva_paquete_pasajero(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_cancelar_reserva_paquete_pasajero(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.fn_expirar_reservas_paquetes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_expirar_reservas_paquetes() TO service_role;

REVOKE ALL ON FUNCTION public.fn_tomar_push_panel(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_tomar_push_panel(integer, integer) TO service_role;

DO $$
DECLARE
  v_rpc          text;
  v_rpcs_cliente constant text[] := ARRAY[
    'public.fn_reservar_paquete_web(uuid, integer, text, text, text, jsonb, text)',
    'public.fn_checkout_paquete_web(uuid, uuid, text, date, text, numeric, text, text)',
    'public.fn_liberar_reserva_paquete(uuid)',
    'public.fn_cancelar_reserva_paquete_pasajero(uuid, text)'
  ];
  v_rpcs_backend constant text[] := ARRAY[
    'public.fn_expirar_reservas_paquetes()',
    'public.fn_tomar_push_panel(integer, integer)'
  ];
BEGIN
  -- 1) RPCs de pasajero: solo authenticated (nunca anon).
  FOREACH v_rpc IN ARRAY v_rpcs_cliente LOOP
    IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon puede ejecutar %', v_rpc;
    END IF;
    IF NOT has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated no puede ejecutar %', v_rpc;
    END IF;
  END LOOP;

  -- 2) RPCs de backend / cron: solo service_role (nunca anon ni authenticated).
  FOREACH v_rpc IN ARRAY v_rpcs_backend LOOP
    IF has_function_privilege('anon', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon puede ejecutar %', v_rpc;
    END IF;
    IF has_function_privilege('authenticated', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated puede ejecutar %', v_rpc;
    END IF;
    IF NOT has_function_privilege('service_role', v_rpc, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role no puede ejecutar %', v_rpc;
    END IF;
  END LOOP;

  -- 3) Cron programado si pg_cron está disponible.
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expirar_reservas_paquetes') THEN
      RAISE EXCEPTION 'Falta el job pg_cron expirar_reservas_paquetes';
    END IF;
  END IF;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';
